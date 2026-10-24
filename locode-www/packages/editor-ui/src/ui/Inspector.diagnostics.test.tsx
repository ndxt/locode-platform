import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { defineContractProps, type ValidationIssue } from '@shenbi/schema';
import { createBuiltinInspectorTabs } from '@shenbi/editor-plugin-setter';
import { Inspector } from './Inspector';
import { Console } from './Console';
import { useDiagnosticStore } from '../store/diagnosticStore';

afterEach(() => {
  cleanup();
  useDiagnosticStore.getState().clearAllDiagnostics();
});

it('shows each field hint below its input and keeps the full report only in the console', () => {
  const problem = (text: string, path: string, nodeId?: string): ValidationIssue => ({
    code: `test.${text}`,
    level: 'error',
    messageKey: 'validation.reportText',
    params: { text },
    target: { path, ...(nodeId ? { nodeId } : {}) },
  });
  const issues = [
    problem('Field configuration missing', '/body/children/0/props/placeholder', 'selected'),
    problem('Component condition problem', '/body/children/0/if', 'selected'),
    problem('Another component problem', '/body/children/1/props/placeholder', 'other'),
    problem('Page method problem', '/methods/submit/body/0/name'),
  ];
  useDiagnosticStore.getState().replaceFileDiagnostics('page', { document: issues });
  const patch = vi.fn();
  render(
    <>
      <section aria-label="Property inspector">
        <Inspector
          activeFile={{ id: 'page', type: 'page' }}
          selectedNode={{ id: 'selected', component: 'Input', props: { placeholder: '' } }}
          contract={{
            componentType: 'Input',
            version: '1.0.0',
            props: defineContractProps({ placeholder: { type: 'string', required: true } }),
          }}
          onPatchProps={patch}
          tabs={createBuiltinInspectorTabs()}
        />
      </section>
      <section aria-label="File console">
        <Console activeFile={{ fileId: 'page', fileType: 'page' }} selectedTab="problems" />
      </section>
    </>,
  );

  const inspector = within(screen.getByRole('region', { name: 'Property inspector' }));
  const input = inspector.getByRole('textbox', { name: 'placeholder' });
  const fieldHint = inspector.getByText('Field configuration missing');
  expect(inspector.getAllByText('Field configuration missing')).toHaveLength(1);
  expect(input.compareDocumentPosition(fieldHint) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(inspector.queryByText('Component condition problem')).not.toBeInTheDocument();
  expect(inspector.queryByText('Another component problem')).not.toBeInTheDocument();
  expect(inspector.queryByText('Page method problem')).not.toBeInTheDocument();
  expect(inspector.queryByRole('alert')).not.toBeInTheDocument();

  const consolePanel = within(screen.getByRole('region', { name: 'File console' }));
  for (const issue of issues) {
    expect(consolePanel.getByText(issue.params!.text as string)).toBeInTheDocument();
  }
  expect(useDiagnosticStore.getState().getFileDiagnostics('page')).toHaveLength(4);
  expect(useDiagnosticStore.getState().getFileIssueCountMap()).toEqual({ page: 4 });
  expect(patch).not.toHaveBeenCalled();
});
