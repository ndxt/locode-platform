import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { AppShell } from './AppShell';
import { LocalWorkspacePersistenceAdapter } from '../persistence/workspace-persistence';

const WORKSPACE_ID = 'auxiliary-width-boundary';
const PANEL_ID = 'boundary-assistant';

function createAssistantPlugin() {
  return defineEditorPlugin({
    id: 'plugin.auxiliary-width-boundary',
    name: 'Auxiliary width boundary',
    contributes: {
      auxiliaryPanels: [
        {
          id: PANEL_ID,
          label: 'Boundary assistant',
          defaultOpen: true,
          defaultWidth: 300,
          render: () => <textarea aria-label="Unsent assistant message" />,
        },
      ],
    },
  });
}

describe('AppShell docked auxiliary width', () => {
  let containerWidth: number;

  beforeEach(() => {
    window.localStorage.clear();
    // AppShell's existing file-context panel occupies 256px in this fixture.
    containerWidth = 1256;
    const original = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
      if (this.hasAttribute('data-shenbi-main-container')) {
        return { width: containerWidth, height: 800 } as DOMRect;
      }
      return original.call(this);
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  async function mountAssistant() {
    const persistence = new LocalWorkspacePersistenceAdapter(window.localStorage);
    render(
      <AppShell
        workspaceId={WORKSPACE_ID}
        persistenceAdapter={persistence}
        plugins={[createAssistantPlugin()]}
      >
        <div />
      </AppShell>,
    );
    const composer = await screen.findByLabelText('Unsent assistant message');
    const frame = composer.closest('[data-auxiliary-panel-mode]') as HTMLElement;
    const handle = frame.querySelector('.cursor-col-resize') as HTMLElement;
    return { composer, frame, handle, persistence };
  }

  it('stops resizing at the visible boundary and persists the actual clamped width', async () => {
    const { composer, frame, handle, persistence } = await mountAssistant();
    fireEvent.change(composer, { target: { value: 'Keep this unsent message' } });
    fireEvent.mouseDown(handle, { clientX: 1000 });
    fireEvent.mouseMove(document, { clientX: 500 });
    expect(frame).toHaveStyle({ width: '680px' });

    fireEvent.mouseMove(document, { clientX: 100 });
    expect(frame).toHaveStyle({ width: '680px' });
    fireEvent.mouseUp(document);
    expect(composer).toHaveValue('Keep this unsent message');

    await waitFor(async () => {
      const stored = await persistence.getJSON<{
        assistantPanelSize: number;
        auxiliaryPanelLayouts: Record<string, { dockedWidth: number }>;
      }>(WORKSPACE_ID, 'layout', 'workbench');
      expect(stored?.assistantPanelSize).toBe(680);
      expect(stored?.auxiliaryPanelLayouts[PANEL_ID]?.dockedWidth).toBe(680);
    });
  });

  it('adapts to container resizing without overwriting the preferred width or remounting the draft', async () => {
    const { composer, frame, handle, persistence } = await mountAssistant();
    fireEvent.change(composer, { target: { value: 'Preserve across viewport changes' } });
    fireEvent.mouseDown(handle, { clientX: 1000 });
    fireEvent.mouseMove(document, { clientX: 500 });
    fireEvent.mouseUp(document);
    await waitFor(async () => {
      const stored = await persistence.getJSON<{ assistantPanelSize: number }>(
        WORKSPACE_ID,
        'layout',
        'workbench',
      );
      expect(stored?.assistantPanelSize).toBe(680);
    });

    act(() => {
      containerWidth = 1076;
      window.dispatchEvent(new Event('resize'));
    });
    expect(frame).toHaveStyle({ width: '500px' });
    expect(composer).toHaveValue('Preserve across viewport changes');
    expect(
      (
        await persistence.getJSON<{ assistantPanelSize: number }>(
          WORKSPACE_ID,
          'layout',
          'workbench',
        )
      )?.assistantPanelSize,
    ).toBe(680);

    act(() => {
      containerWidth = 1256;
      window.dispatchEvent(new Event('resize'));
    });
    expect(frame).toHaveStyle({ width: '680px' });
    expect(composer).toBe(screen.getByLabelText('Unsent assistant message'));
  });

  it('starts a new drag from the visible constrained width, rather than the stored width', async () => {
    const { frame, handle } = await mountAssistant();
    fireEvent.mouseDown(handle, { clientX: 1000 });
    fireEvent.mouseMove(document, { clientX: 500 });
    fireEvent.mouseUp(document);
    act(() => {
      containerWidth = 1076;
      window.dispatchEvent(new Event('resize'));
    });
    expect(frame).toHaveStyle({ width: '500px' });

    fireEvent.mouseDown(handle, { clientX: 320 });
    fireEvent.mouseMove(document, { clientX: 370 });
    expect(frame).toHaveStyle({ width: '450px' });
    fireEvent.mouseUp(document);
  });
});
