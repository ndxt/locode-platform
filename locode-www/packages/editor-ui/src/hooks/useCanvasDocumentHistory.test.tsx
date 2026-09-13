import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useCanvasDocumentContext } from './useCanvasDocumentContext';
import { JsonDocumentEditor } from '../ui/JsonDocumentEditor';
import { TabManager, type HistorySnapshot } from '@shenbi/editor-core';

const noop = () => {};
function Harness({
  id,
  content,
  open = ['a', 'b'],
  workspace = 'w',
  changed,
}: {
  id: string;
  content: object;
  open?: string[];
  workspace?: string;
  changed: (value: object | string) => void;
}) {
  const manager = React.useMemo(() => new TabManager(), [workspace]);
  const previous = React.useRef<string[]>([]);
  for (const fileId of previous.current) if (!open.includes(fileId)) manager.closeTab(fileId);
  for (const fileId of open)
    manager.openTab(
      fileId,
      { fileName: fileId, filePath: fileId, fileType: 'ontology', isDirty: false },
      { preview: false },
    );
  previous.current = open;
  const { context, dispatch } = useCanvasDocumentContext({
    fileId: id,
    fileType: 'ontology',
    getHistorySnapshot: () => manager.getHistorySnapshot(id) as HistorySnapshot<string> | undefined,
    setHistorySnapshot: (snapshot) => manager.saveHistorySnapshot(id, snapshot),
    onDirtyChange: noop,
    onUndoRedoStateChange: noop,
    onSchemaChange: changed,
  });
  return (
    <>
      <button onClick={dispatch.undo}>撤销</button>
      <button onClick={dispatch.redo}>重做</button>
      <JsonDocumentEditor key={`${workspace}/${id}`} content={content} document={context} />
    </>
  );
}
describe('open file history in the host', () => {
  it('restores history when returning to an open file, without mixing files', () => {
    const changed = vi.fn();
    const app = render(<Harness id="a" content={{ name: 'A' }} changed={changed} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '{"name":"A2"}' } });
    app.rerender(<Harness id="b" content={{ name: 'B' }} changed={changed} />);
    fireEvent.click(screen.getByText('撤销'));
    expect(changed).toHaveBeenLastCalledWith({ name: 'A2' });
    app.rerender(<Harness id="a" content={{ name: 'A2' }} changed={changed} />);
    fireEvent.click(screen.getByText('撤销'));
    expect(changed).toHaveBeenLastCalledWith({ name: 'A' });
    fireEvent.click(screen.getByText('重做'));
    expect(changed).toHaveBeenLastCalledWith({ name: 'A2' });
  });
  it('discards history after a file is closed', () => {
    const changed = vi.fn();
    const app = render(<Harness id="a" content={{ name: 'A' }} changed={changed} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '{"name":"A2"}' } });
    app.rerender(<Harness id="b" content={{ name: 'B' }} open={['b']} changed={changed} />);
    app.rerender(<Harness id="a" content={{ name: 'A2' }} changed={changed} />);
    changed.mockClear();
    fireEvent.click(screen.getByText('撤销'));
    expect(changed).not.toHaveBeenCalled();
  });
  it('does not restore snapshots against remote changes or another workspace', () => {
    const changed = vi.fn();
    const app = render(<Harness id="a" content={{ name: 'A' }} changed={changed} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '{"name":"A2"}' } });
    app.rerender(<Harness id="b" content={{ name: 'B' }} changed={changed} />);
    app.rerender(<Harness id="a" content={{ name: 'remote' }} changed={changed} />);
    changed.mockClear();
    fireEvent.click(screen.getByText('撤销'));
    expect(changed).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '{"name":"A3"}' } });
    app.rerender(<Harness id="a" workspace="other" content={{ name: 'A3' }} changed={changed} />);
    changed.mockClear();
    fireEvent.click(screen.getByText('撤销'));
    expect(changed).not.toHaveBeenCalled();
  });
});
