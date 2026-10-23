import React from 'react';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText } from './i18n';
import { record } from './model-graph';

/** Backend diagnostic text is evidence: show only string reasons, without translating or HTML. */
export function DiagnosticDetails({ source }: { source: unknown }) {
  useCurrentLocale();
  const details =
    record(source) && Array.isArray(source.details)
      ? [
          ...new Set(
            source.details.filter(
              (item): item is string => typeof item === 'string' && Boolean(item.trim()),
            ),
          ),
        ]
      : [];
  if (!details.length) return null;
  return (
    <details className="ontology-diagnostic-details">
      <summary>{ontologyText('diagnosticDetails.title')}</summary>
      <ul>
        {details.map((detail) => (
          <li key={detail}>{detail}</li>
        ))}
      </ul>
    </details>
  );
}
