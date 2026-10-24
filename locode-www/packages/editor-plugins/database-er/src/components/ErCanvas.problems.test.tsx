import React, { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { ERCanvasRenderer } from '../test/ErCanvasWithDesignPanel';
import { DatabaseProblems } from '../database-problems';
import { DatabaseEditSessions } from '../edit-sessions';
import { ALL_DATABASE_GROUP_ID } from '../document';
import { useDatabaseErStore } from '../store';
import type { DatabaseERDocument, DisplayTableNode } from '../types';

const canvas = vi.hoisted(() => ({
  props: undefined as Record<string, unknown> | undefined,
  leave: vi.fn(async () => true),
  instance: {
    setViewport: vi.fn(),
    fitView: vi.fn(),
    getNode: vi.fn(),
    getNodesBounds: vi.fn(),
    toObject: vi.fn(() => ({ viewport: { x: 0, y: 0, zoom: 1 } })),
  },
}));

vi.mock('@xyflow/react', async () => ({
  ...(await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react')),
  ReactFlow: (props: Record<string, unknown>) => {
    canvas.props = props;
    return <div data-testid="flow" />;
  },
}));
vi.mock('@shenbi/editor-ui', () => ({
  CanvasToolRail: () => null,
  CanvasZoomHud: () => null,
  TooltipButton: ({
    label,
    tooltipLabel: _tooltipLabel,
    ...props
  }: {
    label: string;
    tooltipLabel?: string;
  }) => <button {...props} aria-label={label} />,
  exportElementAsPng: vi.fn(),
  useBackgroundTaskStore: (select: (state: { tasks: Record<string, unknown> }) => unknown) =>
    select({ tasks: {} }),
}));
vi.mock('../panels/TableManager', () => ({
  TableManager: ({
    displayNode,
    onDataLeaveGuardChange,
  }: {
    displayNode: DisplayTableNode;
    onDataLeaveGuardChange?: (guard: (() => Promise<boolean>) | null) => void;
  }) => {
    useEffect(() => {
      onDataLeaveGuardChange?.(() => canvas.leave());
      return () => onDataLeaveGuardChange?.(null);
    }, [onDataLeaveGuardChange]);
    return <div data-testid="selected-table">{displayNode.id}</div>;
  },
}));

function design(id = 'file'): DatabaseERDocument {
  return {
    id,
    name: id,
    resources: [
      { resourceId: 'a', resourceName: '数据库 A' },
      { resourceId: 'b', resourceName: '数据库 B' },
    ],
    nodes: [
      ['first', 'a', 'USERS', 'one'],
      ['hidden', 'b', 'USERS', 'two'],
      ['last', 'b', 'OTHER', 'two'],
    ].map(([nodeId, resourceId, tableName, groupId], index) => ({
      id: nodeId!,
      type: 'table',
      position: { x: 100 + index * 400, y: 200 },
      data: {
        resourceId: resourceId!,
        tableName: tableName!,
        draftTableId: `draft-${nodeId}`,
        groupIds: [groupId!],
        columns: [{ name: 'ID', type: 'long', isPrimaryKey: true }],
      },
    })),
    groups: [
      { id: 'one', name: '分组一', order: 1 },
      { id: 'two', name: '分组二', order: 2 },
    ],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

function context(document: DatabaseERDocument) {
  const execute = vi.fn();
  const value = {
    file: { id: document.id, name: document.name, type: 'db' },
    content: document,
    surface: {},
    environment: { pluginContext: { commands: { execute } } },
    canvasHost: { selection: {}, editing: {}, overlay: {}, interaction: {} },
    document: {
      replaceDocument: vi.fn(),
      markDirty: vi.fn(),
      onSaveRequest: () => () => {},
      onUndoRequest: () => () => {},
      onRedoRequest: () => () => {},
      reportUndoRedoState: vi.fn(),
    },
  } as unknown as CanvasRendererRenderContext;
  return { value, execute };
}

function nodes() {
  return canvas.props?.nodes as Array<DisplayTableNode & { selected?: boolean }>;
}

async function mount(document = design(), editSessions?: DatabaseEditSessions) {
  const problems = new DatabaseProblems();
  const host = context(document);
  useDatabaseErStore.getState().setDocument(document.id, document);
  const view = render(
    <ERCanvasRenderer context={host.value} problems={problems} editSessions={editSessions} />,
  );
  const wrapper = view.container.querySelector<HTMLElement>('.er-canvas')!;
  wrapper.getBoundingClientRect = vi.fn(() => ({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 1200,
    bottom: 900,
    width: 1200,
    height: 900,
    toJSON: () => ({}),
  }));
  await waitFor(() => {
    expect(nodes()).toHaveLength(3);
    expect(useDatabaseErStore.getState().compareResultsByFileId[document.id]).toBeDefined();
  });
  act(() => {
    (canvas.props?.onInit as (instance: unknown) => void)(canvas.instance);
    const comparison = { ...useDatabaseErStore.getState().compareResultsByFileId[document.id]! };
    delete comparison.byResource;
    useDatabaseErStore.getState().setCompareResult(document.id, {
      ...comparison,
      draftSnapshot: {
        ...comparison.draftSnapshot,
        source: 'shared',
        readStatus: 'complete',
        tables: document.nodes.map((node) => ({
          id: node.data.draftTableId!,
          resourceId: node.data.resourceId,
          tableName: node.data.tableName,
          position: node.position,
          columns: node.data.columns,
          readStatus: 'complete',
        })),
      },
      tables: comparison.tables.map((table) => ({ ...table, structureStatus: 'db_missing' })),
    });
  });
  await waitFor(() => expect(problems.getReport(document.id).tables).toHaveLength(3));
  host.execute.mockClear();
  return { ...view, host, problems, document };
}

function expectNoStructureReads(execute: ReturnType<typeof vi.fn>) {
  expect(
    execute.mock.calls.filter(([command]) =>
      ['locode.database.openResourceDraft', 'locode.database.enqueueDiffScan'].includes(command),
    ),
  ).toEqual([]);
}

beforeEach(() => {
  canvas.props = undefined;
  canvas.leave.mockReset().mockResolvedValue(true);
  canvas.instance.setViewport.mockReset();
  canvas.instance.fitView.mockReset();
  canvas.instance.getNode.mockReset().mockImplementation((id: string) => {
    const node = nodes()?.find((item) => item.id === id);
    return node ? { ...node, measured: { width: 380, height: 160 } } : undefined;
  });
  canvas.instance.getNodesBounds.mockReset().mockImplementation((items: DisplayTableNode[]) => ({
    ...items[0]!.position,
    width: 380,
    height: 160,
  }));
  useDatabaseErStore.setState({
    documentsByFileId: {},
    compareResultsByFileId: {},
    selectedGroupByFileId: {},
  });
});
afterEach(cleanup);

describe('ER local problems integration', () => {
  it('updates the whole-document report from dirty buffers and excludes deleted edit rows', async () => {
    const sessions = new DatabaseEditSessions(() => new Set(['file']), vi.fn());
    const disconnect = sessions.connect(() => () => {});
    const { problems, host } = await mount(design(), sessions);
    const session = sessions.acquire('file', 'b', 'USERS');
    act(() => {
      session.set('structureRows', [
        { name: '', type: '', __editStatus: 'added' },
        { name: 'ID', type: 'long', isPrimaryKey: true, __editStatus: 'deleted' },
      ]);
      session.report('structure', { dirty: true, saving: false });
    });
    await waitFor(() => {
      const table = problems.getReport('file').tables.find((row) => row.nodeId === 'hidden')!;
      expect(table.unsaved).toBe(true);
      expect(table.problems.map((problem) => problem.code).sort()).toEqual([
        'db_missing',
        'missing_column_name',
        'missing_column_type',
        'missing_primary_key',
      ]);
    });
    expect(problems.getReport('file').tables.find((row) => row.nodeId === 'first')?.unsaved).toBe(
      false,
    );
    act(() => session.report('structure', { dirty: false, saving: false }));
    await waitFor(() =>
      expect(
        problems.getReport('file').tables.find((row) => row.nodeId === 'hidden')?.problems,
      ).toEqual([{ code: 'db_missing' }]),
    );
    expectNoStructureReads(host.execute);
    act(disconnect);
  });

  it('locates a hidden same-name member locally and opens design after changing its filters', async () => {
    const { problems, host, document } = await mount();
    act(() => useDatabaseErStore.getState().setSelectedGroup('file', 'one'));
    fireEvent.change(screen.getByRole('textbox', { name: '搜索表' }), {
      target: { value: 'USERS' },
    });
    await waitFor(() => expect(nodes().map((node) => node.id)).toEqual(['first']));
    const original = useDatabaseErStore.getState().documentsByFileId.file;
    let locating!: Promise<unknown>;
    act(() => {
      locating = problems.locate('file', 'hidden');
    });
    await act(async () => expect(await locating).toBe('located'));
    expect(screen.getByRole('textbox', { name: '搜索表' })).toHaveValue('');
    expect(useDatabaseErStore.getState().selectedGroupByFileId.file).toBe(ALL_DATABASE_GROUP_ID);
    expect(nodes().map((node) => node.id)).toEqual(['hidden', 'last']);
    expect(nodes().find((node) => node.id === 'hidden')?.selected).toBe(true);
    expect(screen.getByRole('tab', { name: '设计' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('selected-table')).toHaveTextContent('hidden');
    expect(canvas.instance.getNodesBounds.mock.calls.at(-1)?.[0][0].id).toBe('hidden');
    expect(useDatabaseErStore.getState().documentsByFileId.file?.nodes).toEqual(original?.nodes);
    expect(document.nodes.map((node) => node.position)).toEqual(
      original?.nodes.map((node) => node.position),
    );
    expectNoStructureReads(host.execute);
  });

  it('keeps filters and selection when leaving is cancelled and invokes the guard once', async () => {
    const { problems, host } = await mount();
    let first!: Promise<unknown>;
    act(() => {
      first = problems.locate('file', 'first');
    });
    await act(async () => expect(await first).toBe('located'));
    act(() => useDatabaseErStore.getState().setSelectedGroup('file', 'one'));
    fireEvent.change(screen.getByRole('textbox', { name: '搜索表' }), {
      target: { value: 'USERS' },
    });
    canvas.leave.mockClear().mockResolvedValue(false);
    let result: unknown;
    await act(async () => {
      result = await problems.locate('file', 'hidden');
    });
    expect(result).toBe('cancelled');
    expect(canvas.leave).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('textbox', { name: '搜索表' })).toHaveValue('USERS');
    expect(useDatabaseErStore.getState().selectedGroupByFileId.file).toBe('one');
    expect(nodes().find((node) => node.id === 'first')?.selected).toBe(true);
    canvas.leave.mockClear().mockResolvedValue(true);
    let accepted!: Promise<unknown>;
    act(() => {
      accepted = problems.locate('file', 'hidden');
    });
    await waitFor(() => expect(nodes().find((node) => node.id === 'hidden')?.selected).toBe(true));
    await act(async () => expect(await accepted).toBe('located'));
    expect(canvas.leave).toHaveBeenCalledTimes(1);
    expectNoStructureReads(host.execute);
  });

  it('cancels an older location and a pending old-file request without changing the new file', async () => {
    const { problems, rerender, host } = await mount();
    let first!: Promise<unknown>;
    let latest!: Promise<unknown>;
    act(() => {
      first = problems.locate('file', 'first');
      latest = problems.locate('file', 'last');
    });
    await act(async () =>
      expect(await Promise.all([first, latest])).toEqual(['cancelled', 'located']),
    );
    expect(nodes().find((node) => node.id === 'last')?.selected).toBe(true);
    let allowLeave!: (value: boolean) => void;
    canvas.leave.mockImplementation(
      () =>
        new Promise((resolve) => {
          allowLeave = resolve;
        }),
    );
    let obsolete!: Promise<unknown>;
    act(() => {
      obsolete = problems.locate('file', 'first');
    });
    const nextDocument = design('next');
    useDatabaseErStore.getState().setDocument('next', nextDocument);
    const nextHost = context(nextDocument);
    rerender(<ERCanvasRenderer context={nextHost.value} problems={problems} />);
    await act(async () => {
      allowLeave(true);
      expect(await obsolete).toBe('cancelled');
    });
    expect(problems.getReport('file').tables).toEqual([]);
    expect(nodes().some((node) => node.selected)).toBe(false);
    expect(await problems.locate('file', 'first')).toBe('not-found');
    expectNoStructureReads(host.execute);
  });

  it('does not change filters when a problem target disappears during the leave confirmation', async () => {
    const { problems, host } = await mount();
    let first!: Promise<unknown>;
    act(() => {
      first = problems.locate('file', 'first');
    });
    await act(async () => expect(await first).toBe('located'));
    act(() => useDatabaseErStore.getState().setSelectedGroup('file', 'one'));
    fireEvent.change(screen.getByRole('textbox', { name: '搜索表' }), {
      target: { value: 'USERS' },
    });
    let allowLeave!: (value: boolean) => void;
    canvas.leave.mockImplementation(
      () =>
        new Promise((resolve) => {
          allowLeave = resolve;
        }),
    );
    let obsolete!: Promise<unknown>;
    act(() => {
      obsolete = problems.locate('file', 'hidden');
    });
    act(() => {
      const current = useDatabaseErStore.getState().documentsByFileId.file!;
      useDatabaseErStore.getState().setDocument('file', {
        ...current,
        nodes: current.nodes.filter((node) => node.id !== 'hidden'),
      });
    });
    await act(async () => {
      allowLeave(true);
      expect(await obsolete).toBe('not-found');
    });
    expect(screen.getByRole('textbox', { name: '搜索表' })).toHaveValue('USERS');
    expect(useDatabaseErStore.getState().selectedGroupByFileId.file).toBe('one');
    expect(nodes().find((node) => node.id === 'first')?.selected).toBe(true);
    expect(problems.getReport('file').tables.some((row) => row.nodeId === 'hidden')).toBe(false);
    expectNoStructureReads(host.execute);
  });
});
