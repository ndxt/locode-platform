import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { SKILL_NAMES } from '../src/manifest.mjs';
import {
  LOCODE_SKILLS_MANIFEST_VIRTUAL_ID,
  locodeSkillsManifestPlugin,
} from '../src/vite-plugin.mjs';

test('watches the canonical root and existing bundle files without embedding guidance', async (t) => {
  const f = await fixture(t);
  const roots = [];
  f.plugin.configureServer({ watcher: { add: (path) => roots.push(path) } });
  const snapshot = await f.load();
  assert.deepEqual(roots, [f.root]);
  assert.ok(f.watched.includes(f.entry));
  assert.ok(f.watched.includes(f.reference));
  assert.equal(snapshot.source.includes('Initial reference guidance'), false);
  assert.equal(f.plugin.resolveId('other-module'), undefined);
  assert.equal(f.plugin.load('other-module'), undefined);
});

for (const target of ['entry', 'reference']) {
  test(`invalidates an updated ${target} without updating the loaded manifest snapshot`, async (t) => {
    const f = await fixture(t);
    const before = await f.load();
    const beforeDigest = ontology(before.manifest).digest;
    await writeFile(
      f[target],
      target === 'entry'
        ? '---\nname: locode-ontology\ndescription: Revised ontology guidance\n---\n'
        : 'Revised reference guidance\n',
    );
    assert.deepEqual(f.hot('update', f[target]), []);
    assert.deepEqual(f.invalidated, [f.module]);
    assert.deepEqual(f.sent, []);
    const after = await f.load();
    assert.notEqual(ontology(after.manifest).digest, beforeDigest);
    assert.equal(ontology(before.manifest).digest, beforeDigest);
    if (target === 'entry')
      assert.equal(ontology(after.manifest).description, 'Revised ontology guidance');
  });
}

test('handles a new reference beneath the watched root and includes it on the next load', async (t) => {
  const f = await fixture(t);
  const before = await f.load();
  const added = join(f.root, 'locode-ontology', 'references', 'added.md');
  assert.equal(f.watched.includes(added), false);
  await writeFile(added, 'New reference guidance\n');
  assert.deepEqual(f.hot('create', added), []);
  assert.deepEqual(f.invalidated, [f.module]);
  assert.deepEqual(f.sent, []);
  const after = await f.load();
  assert.ok(f.watched.includes(added));
  assert.notEqual(ontology(after.manifest).digest, ontology(before.manifest).digest);
});

test('invalidates a deleted reference without reading it and excludes it on the next load', async (t) => {
  const f = await fixture(t);
  const before = await f.load();
  await rm(f.reference);
  assert.deepEqual(f.hot('delete', f.reference), []);
  assert.deepEqual(f.invalidated, [f.module]);
  assert.deepEqual(f.sent, []);
  const after = await f.load();
  assert.notEqual(ontology(after.manifest).digest, ontology(before.manifest).digest);
});

test('suppresses deletion HMR but reports a missing required entry on a later load', async (t) => {
  const f = await fixture(t);
  await f.load();
  await rm(f.entry);
  assert.deepEqual(f.hot('delete', f.entry), []);
  assert.deepEqual(f.sent, []);
  await assert.rejects(f.load(), /missing SKILL\.md/);
});

for (const environmentName of ['client', 'ssr']) {
  test(`invalidates only the ${environmentName} environment's existing module`, async (t) => {
    const f = await fixture(t, environmentName);
    assert.deepEqual(f.hot('update', f.reference), []);
    assert.deepEqual(f.invalidated, [f.module]);
    f.moduleExists = false;
    for (const type of ['create', 'update', 'delete']) {
      assert.deepEqual(f.hot(type, f.reference), []);
    }
    assert.deepEqual(f.invalidated, [f.module]);
    assert.deepEqual(f.sent, []);
  });
}

test('leaves non-Skill and excluded-file events to the original Vite behavior', async (t) => {
  const f = await fixture(t);
  const unrelated = [
    join(dirname(f.root), 'App.tsx'),
    join(f.root, 'unknown-skill', 'SKILL.md'),
    join(f.root, 'locode-ontology', 'AGENTS.md'),
    join(f.root, 'locode-ontology', '.cache', 'draft.md'),
    join(f.root, 'locode-ontology', 'references', 'draft.md.tmp'),
  ];
  for (const file of unrelated) {
    for (const type of ['create', 'update', 'delete']) {
      assert.equal(f.hot(type, file), undefined);
    }
  }
  assert.deepEqual(f.invalidated, []);
  assert.deepEqual(f.sent, []);
});

function ontology(manifest) {
  return manifest.skills.find((skill) => skill.name === 'locode-ontology');
}

async function fixture(t, environmentName = 'client') {
  const prefix = resolve(tmpdir(), 'locode-skills-vite-hmr-');
  const root = await mkdtemp(prefix);
  t.after(async () => {
    assert.ok(resolve(root).startsWith(prefix));
    await rm(root, { recursive: true, force: true });
  });
  for (const name of SKILL_NAMES) {
    await mkdir(join(root, name));
    await writeFile(
      join(root, name, 'SKILL.md'),
      `---\nname: ${name}\ndescription: Initial ${name} guidance\n---\n`,
    );
  }
  const entry = join(root, 'locode-ontology', 'SKILL.md');
  const reference = join(root, 'locode-ontology', 'references', 'design.md');
  await mkdir(dirname(reference));
  await writeFile(reference, 'Initial reference guidance\n');
  const plugin = locodeSkillsManifestPlugin({ sourceRoot: root });
  const id = plugin.resolveId(LOCODE_SKILLS_MANIFEST_VIRTUAL_ID);
  const module = { id };
  const watched = [];
  const invalidated = [];
  const sent = [];
  const f = {
    root,
    entry,
    reference,
    plugin,
    module,
    watched,
    invalidated,
    sent,
    moduleExists: true,
    async load() {
      const source = plugin.load.call({ addWatchFile: (file) => watched.push(file) }, id);
      const loaded = await import(
        `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
      );
      return { source, manifest: loaded.default };
    },
    hot(type, file) {
      return plugin.hotUpdate.call(
        {
          environment: {
            name: environmentName,
            moduleGraph: {
              getModuleById: (target) => (f.moduleExists && target === id ? module : undefined),
              invalidateModule: (target) => invalidated.push(target),
            },
            hot: { send: (event) => sent.push(event) },
          },
        },
        { type, file },
      );
    },
  };
  return f;
}
