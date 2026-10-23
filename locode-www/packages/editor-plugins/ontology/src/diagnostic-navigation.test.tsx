import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { createOntologyStudioPlugin } from './plugin';
import { inspectorDiagnosticFocus } from './DiagnosticFocus';
import { OntologySessionStore } from './session-store';

const shared = vi.hoisted(() => ({ result: undefined as unknown }));
vi.mock('@shenbi/schema/ontology', async (original) => ({
  ...(await original<object>()),
  validateOntologySources: vi.fn(() => shared.result),
}));

describe('diagnostic navigation into the inspector', () => {
  const content = {
    $schema: 'locode.business-ontology/v1',
    objects: [{ id: 'record', displayName: 'Record', properties: [] }],
    actions: [
      {
        id: 'save',
        displayName: 'Save record',
        kind: 'command',
        target: 'record',
        security: { risk: 'incorrect' },
        implementation: { kind: 'incorrect' },
      },
    ],
    scope: { applicationId: 'app', moduleId: 'module', topUnit: 'unit' },
  };

  it('carries the selected diagnostic from review to a red property and clears it after editing', async () => {
    const diagnostics = ['security.risk', 'implementation.kind'].map((field) => ({
      severity: 'error',
      code: 'ONT-SCH-101',
      path: `$.actions[0].${field}`,
      localPath: `$.actions[0].${field}`,
      fileId: 'model',
      message: `Invalid ${field}`,
      source: { details: ['后台原始详细原因，不重写原值'] },
    }));
    const plugin = createOntologyStudioPlugin();
    shared.result = {
      rulesVersion: 'test',
      inputHash: 'input',
      generation: '7',
      draftRevisions: { '': 1 },
      definition: content,
      diagnostics,
      sources: [{ fileId: 'model', name: 'Model', group: '', definition: content }],
    };
    const request = vi.fn();
    const { container } = render(
      <>
        {plugin.contributes!.bottomPanelTabs![1]!.render({
          file: { id: 'model', type: 'ontology' },
        })}
        {plugin.contributes!.inspectorTabs![0]!.render({
          file: { id: 'model', type: 'ontology' },
        } as never)}
        {plugin.contributes!.canvasRenderers![0]!.render({
          file: { id: 'model' },
          content,
          surface: {},
          environment: {
            pluginContext: {
              filesystem: { listTree: async () => [], readFile: async () => ({}) },
              backend: {
                applicationId: 'app',
                topUnit: 'unit',
                request,
                captureProjectGeneration: () => '7',
              },
            },
          },
        } as unknown as CanvasRendererRenderContext)}
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: '技术检查' }));
    await screen.findByText('Invalid security.risk', { exact: false });
    fireEvent.click(screen.getAllByRole('button', { name: '定位' })[0]!);
    await waitFor(() =>
      expect(
        container.querySelector('.ontology-diagnostic-target')?.getAttribute('data-ontology-field'),
      ).toBe('security.risk'),
    );
    expect(container.querySelectorAll('.ontology-diagnostic-target')).toHaveLength(1);
    expect(container.querySelector('.ontology-diagnostic-message')?.textContent).toContain(
      'Invalid security.risk',
    );
    expect(container.querySelector('.ontology-diagnostic-message')?.textContent).toContain(
      '后台原始详细原因，不重写原值',
    );
    fireEvent.click(screen.getAllByRole('button', { name: '定位' })[1]!);
    await waitFor(() =>
      expect(
        container.querySelector('.ontology-diagnostic-target')?.getAttribute('data-ontology-field'),
      ).toBe('implementation'),
    );
    expect(
      (screen.getByRole('textbox', { name: 'implementation 属性 JSON' }) as HTMLTextAreaElement)
        .value,
    ).toContain('incorrect');
    fireEvent.click(screen.getByRole('button', { name: '技术检查' }));
    await waitFor(() => expect(container.querySelector('.ontology-diagnostic-target')).toBeNull());
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: '定位' })[1]!.matches(':disabled')).toBe(false),
    );
    fireEvent.click(screen.getAllByRole('button', { name: '定位' })[1]!);
    await waitFor(() =>
      expect(container.querySelector('.ontology-diagnostic-target')).not.toBeNull(),
    );
    fireEvent.change(screen.getByLabelText('动作名称'), { target: { value: 'Updated record' } });
    await waitFor(() => expect(container.querySelector('.ontology-diagnostic-target')).toBeNull());
  }, 15_000);

  it('resolves local indexes without guessing by duplicate semantic IDs or marking a different selection', () => {
    const model = { objects: [{ id: 'same' }, { id: 'same' }] };
    const diagnostic = {
      target: 'objects:1',
      path: '$.objects[1].id',
      code: 'duplicate',
      message: 'Duplicate',
      sequence: 1,
    };
    expect(inspectorDiagnosticFocus(diagnostic, 'objects:1', model)?.field).toBe('id');
    expect(inspectorDiagnosticFocus(diagnostic, 'objects:0', model)).toBeUndefined();
    const policy = { policies: [{ id: 'policy', operations: ['invalid'] }] };
    expect(
      inspectorDiagnosticFocus(
        { ...diagnostic, target: 'policies:0', path: '$.policies[0].operations[0]' },
        'policies:0',
        policy,
      )?.field,
    ).toBe('operations');
  });

  it('refuses an old cross-file index when the target already has unsaved changes', async () => {
    const store = new OntologySessionStore();
    const origin = store.validation('origin');
    shared.result = {
      rulesVersion: 'test',
      definition: content,
      diagnostics: [],
      sources: [{ fileId: 'model', name: 'Model', group: '', definition: content }],
    };
    origin.configure({
      file: { id: 'origin' },
      content,
      filesystem: { listTree: async () => [], readFile: async () => ({}) },
      backend: {
        applicationId: 'app',
        topUnit: 'unit',
        captureProjectGeneration: () => '7',
        request: vi.fn(async () => ({
          rulesVersion: 'test',
          inputHash: 'input',
          generation: '7',
          draftRevisions: { '': 1 },
          definition: content,
          diagnostics: [],
          sources: [{ fileId: 'model', name: 'Model', group: '', definition: content }],
        })),
      },
    });
    await origin.check();
    store.acquire('model').update({
      selected: ['actions:0'],
      diagnostic: {
        target: 'actions:0',
        path: 'actions[0].security.risk',
        code: 'error',
        message: 'Old issue',
        sequence: 1,
        validationFileId: 'origin',
      },
    });
    const plugin = createOntologyStudioPlugin(store);
    const { container } = render(
      <>
        {plugin.contributes!.inspectorTabs![0]!.render({
          file: { id: 'model', type: 'ontology' },
        } as never)}
        {plugin.contributes!.canvasRenderers![0]!.render({
          file: { id: 'model', isDirty: true },
          content: { ...content, actions: [{ ...content.actions[0], id: 'different-action' }] },
          surface: {},
          environment: {},
        } as unknown as CanvasRendererRenderContext)}
      </>,
    );
    expect(container.querySelector('.ontology-diagnostic-target')).toBeNull();
    expect(await screen.findByText(/此文件的编辑内容与检查版本不同/)).toBeDefined();
  });

  it('clears cross-file highlights when their originating report expires', () => {
    const store = new OntologySessionStore();
    const validation = store.validation('checking-file');
    const target = store.acquire('other-file');
    const unrelated = store.acquire('unrelated-file');
    const diagnostic = {
      target: 'objects:0',
      path: 'objects[0].id',
      code: 'error',
      message: 'Invalid',
      sequence: 1,
    };
    target.update({ diagnostic: { ...diagnostic, validationFileId: 'checking-file' } });
    unrelated.update({ diagnostic: { ...diagnostic, validationFileId: 'unrelated-file' } });
    validation.invalidate();
    expect(target.get().diagnostic).toBeUndefined();
    expect(unrelated.get().diagnostic).toBeDefined();
  });
});
