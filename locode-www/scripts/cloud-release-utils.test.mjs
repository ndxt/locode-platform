import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { getWorktreeChanges, rollbackRelease } from './cloud-release-utils.mjs';

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
}

function createTestRepo() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-cloud-release-'));
  git(cwd, ['init']);
  git(cwd, ['config', 'user.name', 'Cloud Release Test']);
  git(cwd, ['config', 'user.email', 'cloud-release@example.invalid']);
  git(cwd, ['config', 'core.autocrlf', 'false']);
  fs.writeFileSync(path.join(cwd, 'release.txt'), 'original\r\n');
  fs.writeFileSync(path.join(cwd, '.gitignore'), 'ignored/\n.cloud-release/\n');
  git(cwd, ['add', 'release.txt', '.gitignore']);
  git(cwd, ['commit', '-m', 'initial']);
  return cwd;
}

test('worktree checks use content diffs and include untracked files', () => {
  const cwd = createTestRepo();
  try {
    const trackedPath = path.join(cwd, 'release.txt');
    const currentTime = new Date();
    fs.utimesSync(trackedPath, currentTime, new Date(currentTime.getTime() + 1000));
    assert.deepEqual(getWorktreeChanges({ cwd }).paths, []);

    fs.writeFileSync(trackedPath, 'changed\n');
    fs.writeFileSync(path.join(cwd, 'untracked.txt'), 'new\n');
    const changes = getWorktreeChanges({ cwd });
    assert.deepEqual(changes.unstaged, ['release.txt']);
    assert.deepEqual(changes.untracked, ['untracked.txt']);
    assert.deepEqual(changes.paths, ['release.txt', 'untracked.txt']);
  } finally {
    fs.rmSync(cwd, { force: true, recursive: true });
  }
});

test('rollback resets once to the initial commit without rewriting release files', () => {
  const cwd = createTestRepo();
  try {
    const originalBytes = fs.readFileSync(path.join(cwd, 'release.txt'));
    const initialHead = git(cwd, ['rev-parse', 'HEAD']);
    fs.writeFileSync(path.join(cwd, 'release.txt'), 'release metadata\n');
    git(cwd, ['add', 'release.txt']);
    git(cwd, ['commit', '-m', 'release']);
    git(cwd, ['tag', '-a', 'cloud-v1.2.4', '-m', 'cloud-v1.2.4']);
    fs.writeFileSync(path.join(cwd, 'generated.txt'), 'generated\n');
    fs.mkdirSync(path.join(cwd, 'generated', 'nested'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'generated', 'nested', 'artifact.txt'), 'artifact\n');
    fs.mkdirSync(path.join(cwd, 'ignored'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'ignored', 'keep.txt'), 'keep\n');
    fs.writeFileSync(path.join(cwd, 'user-notes.txt'), 'notes created during build\n');
    const untrackedPaths = getWorktreeChanges({ cwd }).untracked;
    assert.equal(untrackedPaths.includes('user-notes.txt'), true);

    const rollbackResult = rollbackRelease({
      context: { initialHead, tagName: 'cloud-v1.2.4' },
      tagCreated: true,
      cwd,
      untrackedPaths,
    });

    assert.equal(git(cwd, ['rev-parse', 'HEAD']), initialHead);
    assert.equal(git(cwd, ['status', '--porcelain']), '');
    assert.equal(rollbackResult.recoveredPaths.length, 3);
    assert.deepEqual(fs.readFileSync(path.join(cwd, 'release.txt')), originalBytes);
    assert.equal(fs.existsSync(path.join(cwd, 'generated.txt')), false);
    assert.equal(fs.existsSync(path.join(cwd, 'generated', 'nested', 'artifact.txt')), false);
    assert.equal(fs.existsSync(path.join(cwd, 'user-notes.txt')), false);
    assert.equal(fs.readFileSync(path.join(cwd, 'ignored', 'keep.txt'), 'utf8'), 'keep\n');
    assert.equal(
      fs.readFileSync(path.join(rollbackResult.recoveryDirectory, 'generated.txt'), 'utf8'),
      'generated\n',
    );
    assert.equal(
      fs.readFileSync(
        path.join(rollbackResult.recoveryDirectory, 'generated', 'nested', 'artifact.txt'),
        'utf8',
      ),
      'artifact\n',
    );
    assert.equal(
      fs.readFileSync(path.join(rollbackResult.recoveryDirectory, 'user-notes.txt'), 'utf8'),
      'notes created during build\n',
    );
    assert.equal(
      spawnSync('git', ['rev-parse', '-q', '--verify', 'refs/tags/cloud-v1.2.4'], {
        cwd,
        windowsHide: true,
      }).status,
      1,
    );
  } finally {
    fs.rmSync(cwd, { force: true, recursive: true });
  }
});

test('rollback only moves the exact captured untracked paths to recovery', () => {
  const cwd = createTestRepo();
  try {
    const initialHead = git(cwd, ['rev-parse', 'HEAD']);
    fs.writeFileSync(path.join(cwd, 'generated.txt'), 'generated\n');
    fs.writeFileSync(path.join(cwd, 'concurrent-user-file.txt'), 'user\n');

    const rollbackResult = rollbackRelease({
      context: { initialHead, tagName: 'cloud-v1.2.4' },
      tagCreated: false,
      cwd,
      untrackedPaths: ['generated.txt'],
    });

    assert.equal(fs.existsSync(path.join(cwd, 'generated.txt')), false);
    assert.equal(
      fs.readFileSync(path.join(rollbackResult.recoveryDirectory, 'generated.txt'), 'utf8'),
      'generated\n',
    );
    assert.equal(fs.readFileSync(path.join(cwd, 'concurrent-user-file.txt'), 'utf8'), 'user\n');
    assert.equal(git(cwd, ['status', '--porcelain']), '?? concurrent-user-file.txt');
  } finally {
    fs.rmSync(cwd, { force: true, recursive: true });
  }
});

test('rollback refuses paths outside the Git root but still resets tracked state', () => {
  const cwd = createTestRepo();
  const outsideName = `${path.basename(cwd)}-outside.txt`;
  const outsidePath = path.join(cwd, '..', outsideName);
  try {
    const initialHead = git(cwd, ['rev-parse', 'HEAD']);
    fs.writeFileSync(path.join(cwd, 'release.txt'), 'release metadata\n');
    fs.writeFileSync(outsidePath, 'outside\n');

    assert.throws(
      () =>
        rollbackRelease({
          context: { initialHead, tagName: 'cloud-v1.2.4' },
          tagCreated: false,
          cwd,
          untrackedPaths: [`../${outsideName}`],
        }),
      /outside Git root/,
    );

    assert.equal(git(cwd, ['status', '--porcelain']), '');
    assert.equal(fs.readFileSync(outsidePath, 'utf8'), 'outside\n');
  } finally {
    fs.rmSync(outsidePath, { force: true });
    fs.rmSync(cwd, { force: true, recursive: true });
  }
});

test('rollback refuses a recovery directory junction that resolves outside the Git root', (t) => {
  const cwd = createTestRepo();
  const outsideRecovery = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-cloud-recovery-outside-'));
  const recoveryLink = path.join(cwd, '.cloud-release');
  try {
    try {
      fs.symlinkSync(
        outsideRecovery,
        recoveryLink,
        process.platform === 'win32' ? 'junction' : 'dir',
      );
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) {
        t.skip(`Directory links are unavailable: ${error.code}`);
        return;
      }
      throw error;
    }
    const initialHead = git(cwd, ['rev-parse', 'HEAD']);
    fs.writeFileSync(path.join(cwd, 'generated.txt'), 'generated\n');

    assert.throws(
      () =>
        rollbackRelease({
          context: { initialHead, tagName: 'cloud-v1.2.4' },
          tagCreated: false,
          cwd,
          untrackedPaths: ['generated.txt'],
        }),
      /symbolic link or junction/,
    );

    assert.equal(fs.readFileSync(path.join(cwd, 'generated.txt'), 'utf8'), 'generated\n');
    assert.deepEqual(fs.readdirSync(outsideRecovery), []);
  } finally {
    try {
      fs.unlinkSync(recoveryLink);
    } catch (error) {
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }
    fs.rmSync(outsideRecovery, { force: true, recursive: true });
    fs.rmSync(cwd, { force: true, recursive: true });
  }
});
