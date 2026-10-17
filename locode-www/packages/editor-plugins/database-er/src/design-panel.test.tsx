import { useEffect, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DatabaseDesignPanel, DatabaseDesignPanels, DatabaseDesignPortal } from './design-panel';

describe('database design presentation lifecycle', () => {
  it('retains the same editor and pending work while the console slot is hidden', async () => {
    const panels = new DatabaseDesignPanels();
    const mounted = vi.fn();
    const disposed = vi.fn();
    const committed = vi.fn();
    let complete!: () => void;
    const pending = new Promise<void>((resolve) => {
      complete = resolve;
    });
    function Editor() {
      const [name, setName] = useState('original');
      const [status, setStatus] = useState('pending');
      useEffect(() => {
        mounted();
        void pending.then(() => setStatus('completed'));
        return disposed;
      }, []);
      return (
        <>
          <input
            aria-label="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={committed}
          />
          <span>{status}</span>
        </>
      );
    }
    function Owner({ visible }: { visible: boolean }) {
      return (
        <>
          <DatabaseDesignPortal panels={panels} fileId="file-a">
            <Editor />
          </DatabaseDesignPortal>
          {visible && <DatabaseDesignPanel panels={panels} fileId="file-a" />}
        </>
      );
    }
    const view = render(<Owner visible />);
    const input = screen.getByLabelText('name');
    fireEvent.change(input, { target: { value: 'unsaved edit' } });
    act(() => {
      input.focus();
      panels.commitActiveInput('file-a');
    });
    expect(committed).toHaveBeenCalledTimes(1);
    view.rerender(<Owner visible={false} />);
    expect(screen.queryByLabelText('name')).toBeNull();
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(disposed).not.toHaveBeenCalled();
    await act(async () => {
      complete();
      await pending;
    });
    view.rerender(<Owner visible />);
    expect(screen.getByLabelText('name')).toBe(input);
    expect(input).toHaveValue('unsaved edit');
    expect(screen.getByText('completed')).toBeTruthy();
    view.unmount();
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(panels.get('file-a')).toBeUndefined();
  });

  it('keeps file and plugin slots isolated and releases an obsolete renderer safely', () => {
    const panels = new DatabaseDesignPanels();
    const otherPanels = new DatabaseDesignPanels();
    const first = document.createElement('div');
    const replacement = document.createElement('div');
    const otherFile = document.createElement('div');
    const releaseFirst = panels.register('a', first);
    const releaseReplacement = panels.register('a', replacement);
    const releaseOtherFile = panels.register('b', otherFile);
    releaseFirst();
    expect(panels.get('a')).toBe(replacement);
    expect(panels.get('b')).toBe(otherFile);
    expect(otherPanels.get('a')).toBeUndefined();
    releaseReplacement();
    releaseOtherFile();
    expect(panels.get('a')).toBeUndefined();
    expect(panels.get('b')).toBeUndefined();
  });
});
