import React, { useSyncExternalStore } from 'react';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText } from './i18n';
import { fileDiagnostics, type OntologyValidationController } from './validation-report';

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
