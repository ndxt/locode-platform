import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

const packageRoot = path.resolve(import.meta.dirname, '..');

test('Pi browser source does not import Node-only modules', async () => {
  const sourceFiles = await collectTypeScriptFiles(path.join(packageRoot, 'src'));
  const forbiddenImport =
    /(?:from\s*|import\s*\()\s*['"](?:node:|fs(?:\/|['"])|path(?:\/|['"])|child_process(?:\/|['"]))/;
  for (const file of sourceFiles) {
    const source = await readFile(file, 'utf8');
    assert.doesNotMatch(source, forbiddenImport, `${file} imports a Node-only module`);
  }
});

test('Locode host loads Pi through a dynamic import', async () => {
  const runtimeHost = await readFile(
    path.resolve(packageRoot, '../../vendor/claude-lib/packages/locode-bridge/src/runtimeHost.ts'),
    'utf8',
  );
  assert.match(runtimeHost, /await import\('@shenbi\/agent-pi'\)/);
  assert.doesNotMatch(runtimeHost, /import\s*\{\s*createPiAgentRuntime/);
});

async function collectTypeScriptFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return collectTypeScriptFiles(fullPath);
      return entry.isFile() && entry.name.endsWith('.ts') ? [fullPath] : [];
    }),
  );
  return files.flat();
}
