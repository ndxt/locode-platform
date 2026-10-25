import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import {
  hydrateLocodeLocalArtifactFiles,
  LOCODE_LOCAL_ARTIFACT_MAX_BYTES,
  LOCODE_LOCAL_FILES_DISABLED_CODE,
  LOCODE_LOCAL_FILE_INVALID_CODE,
  LocodeLocalArtifactFileError,
} from '../src/localArtifactFiles.js';
import { LOCODE_ARTIFACT_STAGE_TOOL_NAME } from '../src/toolDefinitions.js';

test('localFiles hydrates a project-root page and snapshots its content', async (t) => {
  const root = await createTempRoot(t);
  await mkdir(join(root, '账号管理'));
  const file = join(root, '账号管理', '账号列表.page.json');
  const original = validPage('page-local', '账号列表');
  await writeFile(file, JSON.stringify(original), 'utf8');

  const hydrated = await hydrateLocodeLocalArtifactFiles(
    LOCODE_ARTIFACT_STAGE_TOOL_NAME,
    {
      applicationId: 'app-local',
      localFiles: [{ path: '账号管理/账号列表.page.json' }],
    },
    { LOCODE_MCP_LOCAL_ARTIFACT_ROOT: root },
  );
  await writeFile(file, JSON.stringify(validPage('page-new', '已修改')), 'utf8');

  assert.equal('localFiles' in hydrated, false);
  assert.deepEqual(hydrated.artifacts, [
    {
      fileType: 'page',
      content: original,
      path: '账号管理/账号列表.page.json',
      fileId: 'page-local',
      name: '账号列表',
    },
  ]);
});

test('localFiles requires an explicitly configured absolute project root', async () => {
  await assert.rejects(
    () =>
      hydrateLocodeLocalArtifactFiles(
        LOCODE_ARTIFACT_STAGE_TOOL_NAME,
        { localFiles: [{ path: '页面.page.json' }] },
        {},
      ),
    (error: unknown) => assertLocalFileError(error, LOCODE_LOCAL_FILES_DISABLED_CODE),
  );
  await assert.rejects(
    () =>
      hydrateLocodeLocalArtifactFiles(
        LOCODE_ARTIFACT_STAGE_TOOL_NAME,
        { localFiles: [{ path: '页面.page.json' }] },
        { LOCODE_MCP_LOCAL_ARTIFACT_ROOT: 'relative/project' },
      ),
    (error: unknown) => assertLocalFileError(error, LOCODE_LOCAL_FILES_DISABLED_CODE),
  );
});

test('localFiles rejects traversal, unsupported extensions, and oversized files', async (t) => {
  const root = await createTempRoot(t);
  const outside = await createTempRoot(t);
  const outsideFile = join(outside, '越界.page.json');
  await writeFile(outsideFile, JSON.stringify(validPage('outside', '越界')), 'utf8');
  const unsupported = join(root, '页面.json');
  await writeFile(unsupported, JSON.stringify(validPage('bad-extension', '错误扩展名')), 'utf8');
  const oversized = join(root, '超大.page.json');
  await writeFile(oversized, 'x'.repeat(LOCODE_LOCAL_ARTIFACT_MAX_BYTES + 1), 'utf8');

  const nested = join(root, 'nested');
  await mkdir(nested);

  for (const path of [outsideFile, 'nested/../页面.json', unsupported, oversized]) {
    await assert.rejects(
      () =>
        hydrateLocodeLocalArtifactFiles(
          LOCODE_ARTIFACT_STAGE_TOOL_NAME,
          { localFiles: [{ path }] },
          { LOCODE_MCP_LOCAL_ARTIFACT_ROOT: root },
        ),
      (error: unknown) => assertLocalFileError(error, LOCODE_LOCAL_FILE_INVALID_CODE),
    );
  }
});

test('localFiles rejects symbolic links even when their target is readable', async (t) => {
  const root = await createTempRoot(t);
  const target = join(root, '真实.page.json');
  const link = join(root, '链接.page.json');
  await writeFile(target, JSON.stringify(validPage('target', '真实')), 'utf8');
  try {
    await symlink(target, link, 'file');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EPERM') {
      t.skip('Windows symbolic-link permission is unavailable.');
      return;
    }
    throw error;
  }
  await assert.rejects(
    () =>
      hydrateLocodeLocalArtifactFiles(
        LOCODE_ARTIFACT_STAGE_TOOL_NAME,
        { localFiles: [{ path: '链接.page.json' }] },
        { LOCODE_MCP_LOCAL_ARTIFACT_ROOT: root },
      ),
    (error: unknown) => assertLocalFileError(error, LOCODE_LOCAL_FILE_INVALID_CODE),
  );
});

test('localFiles accepts React source without a reason token', async (t) => {
  const root = await createTempRoot(t);
  await writeFile(
    join(root, '演示.page.tsx'),
    'export default function Demo() { return null; }',
    'utf8',
  );
  const hydrated = await hydrateLocodeLocalArtifactFiles(
    LOCODE_ARTIFACT_STAGE_TOOL_NAME,
    { localFiles: [{ path: '演示.page.tsx' }] },
    { LOCODE_MCP_LOCAL_ARTIFACT_ROOT: root },
  );
  assert.equal(hydrated.artifacts[0]?.fileType, 'react-page');
  assert.equal(hydrated.artifacts[0]?.source, 'export default function Demo() { return null; }');
});

async function createTempRoot(t: TestContext): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'locode-local-files-'));
  t.after(async () => {
    await rm(root, { recursive: true, force: true });
  });
  return root;
}

function validPage(id: string, name: string): Record<string, unknown> {
  return {
    id,
    name,
    body: { id: 'root', component: 'Container', children: [] },
  };
}

function assertLocalFileError(error: unknown, code: string): boolean {
  assert.equal(error instanceof LocodeLocalArtifactFileError, true);
  assert.equal((error as LocodeLocalArtifactFileError).code, code);
  assert.match((error as Error).message, new RegExp(code));
  return true;
}
