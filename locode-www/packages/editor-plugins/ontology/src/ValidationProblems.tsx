import React, { useSyncExternalStore } from 'react';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyErrorText, ontologyText } from './i18n';
import {
  diagnosticOwners,
  fileDiagnostics,
  type OntologyValidationController,
} from './validation-report';

export function ValidationSummary({
  validation,
  fileId,
}: {
  validation: OntologyValidationController;
  fileId: string;
}) {
  useCurrentLocale();
  const state = useSyncExternalStore(validation.subscribe, validation.getSnapshot);
  return (
    <div className="ontology-validation-summary">
      <span role="status">{ontologyText(`validation.status.${state.status}`)}</span>
      <span>{ontologyText('validation.inputScope')}</span>
      {state.report && (
        <span>
          {ontologyText('validation.counts', {
            file: fileDiagnostics(state.report, fileId).length,
            module: state.report.diagnostics.length,
          })}
        </span>
      )}
      <label>
        {ontologyText('validation.filter')}{' '}
        <select
          aria-label={ontologyText('validation.filter')}
          value={state.filter}
          onChange={(event) => validation.setFilter(event.target.value as 'file' | 'module')}
        >
          <option value="file">{ontologyText('validation.currentFile')}</option>
          <option value="module">{ontologyText('validation.module')}</option>
        </select>
      </label>
    </div>
  );
}

/** Domain-owned Problems view shares the technical check report, filter and failure state. */
export function ValidationProblems({
  validation,
  fileId,
}: {
  validation: OntologyValidationController;
  fileId: string;
}) {
  useCurrentLocale();
  const state = useSyncExternalStore(validation.subscribe, validation.getSnapshot);
  const diagnostics =
    state.filter === 'module'
      ? (state.report?.diagnostics ?? [])
      : fileDiagnostics(state.report, fileId);
  return (
    <section
      className="ontology-review ontology-ui ontology-problems"
      aria-label={ontologyText('validation.problems')}
    >
      <ValidationSummary validation={validation} fileId={fileId} />
      {state.error && <p role="alert">{ontologyErrorText(state.error)}</p>}
      {state.report && diagnostics.length > 0 && (
        <ul>
          {diagnostics.map((item, index) => (
            <li key={`${item.code}:${item.path}:${index}`}>
              <strong>
                {item.severity} · {item.code}
              </strong>{' '}
              <code>{item.localPath ?? item.path}</code>：{item.message}
              <span className="ontology-muted">
                {' '}
                · {diagnosticOwners(item, state.report!.sources)}
              </span>
              {item.fileId && (
                <button
                  type="button"
                  disabled={state.status !== 'complete'}
                  onClick={() => validation.reveal(item)}
                >
                  {ontologyText('modelReview.view.locate')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {state.status === 'complete' && diagnostics.length === 0 && (
        <p>{ontologyText('validation.noProblems')}</p>
      )}
    </section>
  );
}
