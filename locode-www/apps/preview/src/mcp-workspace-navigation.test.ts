import { describe, expect, it } from 'vitest';
import type { FSNodeMetadata, FileType } from '@shenbi/editor-core';
import type { McpWorkspaceNodeActivityTarget } from '@shenbi/locode-mcp-activity';
import {
  isMcpWorkspaceNodeSynchronized,
  normalizeMcpWorkspacePath,
  planMcpWorkspaceNodeNavigation,
  resolveMcpWorkspaceParentNode,
  resolveMcpWorkspaceTargetNode,
} from './mcp-workspace-navigation';

function node(
  id: string,
  path: string,
  options: {
    type?: 'file' | 'directory';
    fileType?: FileType;
    parentId?: string | null;
  } = {},
): FSNodeMetadata {
  return {
    id,
    name: path.split('/').at(-1) || id,
    type: options.type ?? 'file',
    ...(options.fileType ? { fileType: options.fileType } : {}),
    parentId: options.parentId ?? null,
    path,
    createdAt: 1,
    updatedAt: 1,
  };
}

function target(
  input: Partial<McpWorkspaceNodeActivityTarget> & Pick<McpWorkspaceNodeActivityTarget, 'action'>,
): McpWorkspaceNodeActivityTarget {
  return {
    targetId: 'workspace-target',
    kind: 'workspace-node',
    ...input,
  };
}

describe('MCP workspace-node navigation', () => {
  const folder = node('folder', '/workspace/business', { type: 'directory' });
  const page = node('page-new', '/workspace/business/renamed.page.json', {
    fileType: 'page',
    parentId: folder.id,
  });
  const text = node('module', '/workspace/business/helper.ts', {
    fileType: 'react-page-module',
    parentId: folder.id,
  });
  const generatedFolder = node('generated-folder', '/workspace/business/generated', {
    type: 'directory',
    parentId: folder.id,
  });
  const nodes = [folder, page, text, generatedFolder];

  it('normalizes shell and VFS workspace path variants', () => {
    expect(normalizeMcpWorkspacePath('workspace\\business\\page.page.json/')).toBe(
      '/business/page.page.json',
    );
    expect(normalizeMcpWorkspacePath('/workspace')).toBe('');
  });

  it('resolves a rename/move result from the synchronized node id or new path', () => {
    expect(
      resolveMcpWorkspaceTargetNode(
        nodes,
        target({ action: 'renamed', nodeId: page.id, path: '/stale.page.json' }),
      ),
    ).toBe(page);
    expect(
      resolveMcpWorkspaceTargetNode(
        nodes,
        target({ action: 'moved', path: '/business/renamed.page.json' }),
      ),
    ).toBe(page);
  });

  it('opens synchronized design files for rename, move, and copy', () => {
    for (const action of ['renamed', 'moved', 'copied'] as const) {
      expect(planMcpWorkspaceNodeNavigation(nodes, target({ action, fileId: page.id }))).toEqual({
        kind: 'open-resource',
        node: page,
      });
    }
  });

  it('reveals non-designable files instead of creating an unsupported tab', () => {
    expect(
      planMcpWorkspaceNodeNavigation(nodes, target({ action: 'copied', fileId: text.id })),
    ).toEqual({ kind: 'reveal-node', node: text });
  });

  it('waits for and reveals a newly created directory when mkdir identifies it', () => {
    const changed = target({
      action: 'mkdir',
      nodeId: generatedFolder.id,
      parentPath: folder.path,
    });
    expect(isMcpWorkspaceNodeSynchronized(nodes, changed)).toBe(true);
    expect(isMcpWorkspaceNodeSynchronized([folder], changed)).toBe(false);
    expect(planMcpWorkspaceNodeNavigation(nodes, changed)).toEqual({
      kind: 'reveal-node',
      node: generatedFolder,
    });
  });

  it('keeps legacy mkdir and destructive rmdir activities on the parent folder', () => {
    for (const action of ['mkdir', 'rmdir'] as const) {
      const changed = target({ action, parentPath: folder.path });
      expect(isMcpWorkspaceNodeSynchronized(nodes, changed)).toBe(true);
      expect(planMcpWorkspaceNodeNavigation(nodes, changed)).toEqual({
        kind: 'files-only',
        parentNode: folder,
      });
    }
  });

  it('deleted nodes fall back to the parent without reporting not-found', () => {
    const deleted = target({
      action: 'deleted',
      nodeId: 'already-gone',
      path: '/workspace/business/gone.page.json',
    });
    expect(resolveMcpWorkspaceParentNode(nodes, deleted)).toBe(folder);
    expect(planMcpWorkspaceNodeNavigation(nodes, deleted)).toEqual({
      kind: 'files-only',
      parentNode: folder,
    });
  });

  it('keeps unresolved move/copy targets as a safe not-found result', () => {
    for (const action of ['moved', 'copied'] as const) {
      const missing = target({ action, path: '/business/missing.page.json' });
      expect(isMcpWorkspaceNodeSynchronized(nodes, missing)).toBe(false);
      expect(planMcpWorkspaceNodeNavigation(nodes, missing)).toEqual({ kind: 'not-found' });
    }
  });
});
