import { describe, expect, it } from 'vitest';
import type { FSNodeMetadata } from '@shenbi/editor-core';
import {
  buildReactPageRecoveryPlan,
  collectReactPageRecoveryProject,
  getReactPageRecoveryNodes,
} from './workspace-react-recovery';

const owner: FSNodeMetadata = {
  id: 'page-1',
  type: 'file',
  fileType: 'react-page',
  name: 'Page',
  path: '/business/Page.page.tsx',
  parentId: 'business',
  createdAt: 1,
  updatedAt: 1,
};
const root: FSNodeMetadata = {
  id: 'react-page-module-dir:page-1:root',
  type: 'directory',
  name: 'Page.modules',
  path: '/business/Page.modules',
  parentId: 'business',
  createdAt: 1,
  updatedAt: 1,
};
const moduleNode = (key: string, overrides: Partial<FSNodeMetadata> = {}): FSNodeMetadata => ({
  id: 'react-page-module:page-1:' + encodeURIComponent(key),
  type: 'file',
  fileType: 'react-page-module',
  name: key.slice(2).replace(/\.tsx?$/, ''),
  path: root.path + '/' + key.slice(2).replace(/\.ts$/, '.tsx'),
  parentId: root.id,
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});

describe('React workspace recovery bundle', () => {
  it('atomically plans entry, changed modules, added modules and removed modules with stable identities', () => {
    const previous = moduleNode('./View.tsx');
    const removed = moduleNode('./Obsolete.tsx');
    const nodes = [owner, root, previous, removed];
    const snapshot = structuredClone(nodes);
    const plan = buildReactPageRecoveryPlan({
      nodes,
      owner,
      now: 100,
      project: {
        source: 'new entry',
        entry: 'Page.page.tsx',
        modules: { './View.tsx': 'new view', './parts/Added.tsx': 'added' },
      },
    });
    expect(plan.upserts.find((item) => item.node.id === previous.id)).toMatchObject({
      content: 'new view',
      node: { createdAt: 1, updatedAt: 100 },
    });
    expect(plan.upserts.map((item) => item.node.path)).toEqual([
      '/business/Page.page.tsx',
      '/business/Page.modules',
      '/business/Page.modules/parts',
      '/business/Page.modules/parts/Added.tsx',
      '/business/Page.modules/View.tsx',
    ]);
    expect(plan.removeFileIds).toEqual([removed.id]);
    expect(plan.affectedFileIds).toEqual(
      expect.arrayContaining([
        owner.id,
        root.id,
        previous.id,
        removed.id,
        'react-page-module:page-1:' + encodeURIComponent('./parts/Added.tsx'),
      ]),
    );
    expect(nodes).toEqual(snapshot);
  });

  it('uses supplied unsaved module buffers and keeps encoded .ts module keys', () => {
    const view = moduleNode('./util.ts');
    expect(
      collectReactPageRecoveryProject({
        nodes: [owner, root, view],
        owner,
        contents: { [owner.id]: 'unsaved entry', [view.id]: 'unsaved util' },
      }),
    ).toEqual({
      source: 'unsaved entry',
      entry: 'Page.page.tsx',
      modules: { './util.ts': 'unsaved util' },
    });
    expect(() =>
      collectReactPageRecoveryProject({
        nodes: [owner, view],
        owner,
        contents: { [owner.id]: 'entry' },
      }),
    ).toThrow('源码缺失');
  });

  it('never claims neighboring page modules or an explicit foreign identity at the same path', () => {
    const foreign = moduleNode('./View.tsx', {
      id: 'react-page-module:other:' + encodeURIComponent('./View.tsx'),
    });
    const neighbor = moduleNode('./View.tsx', {
      id: 'legacy-neighbor',
      path: '/business/Other.modules/View.tsx',
    });
    expect(
      getReactPageRecoveryNodes([owner, root, foreign, neighbor], owner).map((node) => node.id),
    ).toEqual([owner.id, root.id]);
    expect(() =>
      buildReactPageRecoveryPlan({
        nodes: [owner, root, foreign],
        owner,
        project: { source: '', entry: '', modules: { './View.tsx': 'remote' } },
      }),
    ).toThrow('路径冲突');
  });

  it('removes an empty bundle but preserves sidecar directories containing unrelated content', () => {
    const child = moduleNode('./Old.tsx');
    const foreign: FSNodeMetadata = {
      ...child,
      id: 'notes',
      fileType: 'md',
      name: 'notes',
      path: root.path + '/notes.md',
    };
    const empty = { source: 'entry', entry: 'Page.page.tsx', modules: {} };
    expect(
      buildReactPageRecoveryPlan({ nodes: [owner, root, child], owner, project: empty })
        .removeFileIds,
    ).toEqual([root.id, child.id]);
    expect(
      buildReactPageRecoveryPlan({ nodes: [owner, root, child, foreign], owner, project: empty })
        .removeFileIds,
    ).toEqual([child.id]);
  });

  it('preserves module and directory IDs while moving and renaming the owner', () => {
    const view = moduleNode('./View.tsx');
    const moved = { ...owner, name: 'Moved', path: '/new/Moved.page.tsx', parentId: 'new' };
    const plan = buildReactPageRecoveryPlan({
      nodes: [owner, root, view],
      previousOwner: owner,
      owner: moved,
      project: { source: 'entry', entry: 'Moved.page.tsx', modules: { './View.tsx': 'remote' } },
    });
    expect(plan.upserts.find((item) => item.node.id === root.id)?.node).toMatchObject({
      path: '/new/Moved.modules',
      parentId: 'new',
    });
    expect(plan.upserts.find((item) => item.node.id === view.id)?.node).toMatchObject({
      path: '/new/Moved.modules/View.tsx',
      parentId: root.id,
    });
    expect(plan.removeFileIds).toEqual([]);
  });

  it('rejects traversal, duplicate normalized keys and display path collisions before applying anything', () => {
    for (const modules of [
      { '../escape.tsx': 'a' },
      { './View.ts': 'a', './View.tsx': 'b' },
      { './View.tsx': 'a', 'View.tsx': 'b' },
    ]) {
      expect(() =>
        buildReactPageRecoveryPlan({
          nodes: [owner],
          owner,
          project: { source: '', entry: '', modules },
        }),
      ).toThrow();
    }
  });

  it('creates a new bundle identity when keeping a remotely deleted page as a new copy', () => {
    const view = moduleNode('./View.tsx');
    const copy = { ...owner, id: 'new-page', name: 'Copy', path: '/business/Copy.page.tsx' };
    const plan = buildReactPageRecoveryPlan({
      nodes: [owner, root, view],
      owner: copy,
      previousOwner: owner,
      project: { source: 'local', entry: 'Copy.page.tsx', modules: { './View.tsx': 'local view' } },
    });
    expect(plan.removeFileIds).toEqual([owner.id, root.id, view.id]);
    expect(plan.upserts.map((item) => item.node.id)).toEqual([
      'new-page',
      'react-page-module-dir:new-page:root',
      'react-page-module:new-page:' + encodeURIComponent('./View.tsx'),
    ]);
    expect(
      collectReactPageRecoveryProject({
        nodes: plan.upserts.map((item) => item.node),
        owner: copy,
        contents: Object.fromEntries(
          plan.upserts
            .filter((item) => item.content !== undefined)
            .map((item) => [item.node.id, item.content!]),
        ),
      }),
    ).toMatchObject({ modules: { './View.tsx': 'local view' } });
  });

  it('uses the ID factory only for new nodes and rejects duplicate generated IDs', () => {
    const previous = moduleNode('./View.tsx');
    const generated: string[] = [];
    const plan = buildReactPageRecoveryPlan({
      nodes: [owner, root, previous],
      owner,
      project: { source: '', entry: '', modules: { './View.tsx': 'v', './Added.tsx': 'a' } },
      generateId: (_kind, _path, suggested) => {
        generated.push(suggested);
        return suggested;
      },
    });
    expect(generated).toEqual(['react-page-module:page-1:' + encodeURIComponent('./Added.tsx')]);
    expect(plan.upserts.find((item) => item.node.id === previous.id)).toBeDefined();
    expect(() =>
      buildReactPageRecoveryPlan({
        nodes: [owner],
        owner,
        project: { source: '', entry: '', modules: { './A.tsx': 'a' } },
        generateId: () => 'duplicate',
      }),
    ).toThrow('身份冲突');
  });

  it('supports a nested directory literally named root without colliding with the bundle root', () => {
    const plan = buildReactPageRecoveryPlan({
      nodes: [owner],
      owner,
      project: { source: '', entry: '', modules: { './root/View.tsx': 'v' } },
    });
    expect(new Set(plan.upserts.map((item) => item.node.id)).size).toBe(plan.upserts.length);
    expect(plan.upserts.at(-1)?.node.path).toBe('/business/Page.modules/root/View.tsx');
  });

  it('does not move unrelated sidecar content or create a duplicate owner path', () => {
    const note: FSNodeMetadata = {
      ...moduleNode('./Notes.tsx'),
      id: 'note',
      fileType: 'md',
      path: root.path + '/notes.md',
    };
    const moved = { ...owner, name: 'Moved', path: '/business/Moved.page.tsx' };
    const project = { source: '', entry: '', modules: { './View.tsx': 'view' } };
    expect(() =>
      buildReactPageRecoveryPlan({
        nodes: [owner, root, note],
        owner: moved,
        previousOwner: owner,
        project,
      }),
    ).toThrow('包含其他文件');
    const occupied = { ...moved, id: 'other-page' };
    expect(() =>
      buildReactPageRecoveryPlan({
        nodes: [owner, occupied],
        owner: moved,
        previousOwner: owner,
        project,
      }),
    ).toThrow('页面路径冲突');
  });
});
