import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText } from './i18n';
import React from 'react';
import { label, record, rows, type ModelEntry } from './model-graph';

const names: Record<string, string> = {
  get inferred() {
    return ontologyText('semanticDetails.names.inferred.inferredAwaitingConfirmation');
  },
  get verified() {
    return ontologyText('semanticDetails.names.verified.verified');
  },
  get stale() {
    return ontologyText('semanticDetails.names.stale.evidenceOutdated');
  },
  get broken() {
    return ontologyText('semanticDetails.names.broken.evidenceInvalid');
  },
  // Legacy invalid value written before the enum was enforced; kept only so
  // unfixed drafts still render a readable label (ONT-SCH-101).
  get 'user-confirmed'() {
    return ontologyText('semanticDetails.names.user-confirmed.userConfirmation');
  },
  get 'rule-import'() {
    return ontologyText('semanticDetails.names.rule-import.ruleImport');
  },
  get 'llm-inferred'() {
    return ontologyText('semanticDetails.names.llm-inferred.agentInference');
  },
  get manual() {
    return ontologyText('semanticDetails.names.manual.manualEntry');
  },
  get discover() {
    return ontologyText('semanticDetails.names.discover.discoverDefinition');
  },
  get read() {
    return ontologyText('semanticDetails.names.read.readData');
  },
  get preview() {
    return ontologyText('semanticDetails.names.preview.previewAction');
  },
  get execute() {
    return ontologyText('semanticDetails.names.execute.executeAction');
  },
};
export const terms = (value: unknown): string =>
  Array.isArray(value) ? value.map(terms).join('、') : (names[label(value)] ?? label(value));

/** Render recorded evidence; displaying a status never approves a model. */
export function ModelEvidence({
  model,
  collection,
  id,
}: {
  model: ModelEntry;
  collection: string;
  id: string;
}) {
  useCurrentLocale();
  const provenance = record(model.provenance) ? model.provenance[collection] : undefined;
  const evidence = record(provenance) && record(provenance[id]) ? provenance[id] : undefined;
  return (
    <section
      aria-label={ontologyText('details.evidenceAria', { id: id })}
      className="border rounded p-2 my-2"
    >
      <h4>{ontologyText('semanticDetails.ModelEvidence.originAndVerification')}</h4>
      {!evidence ? (
        <p>
          {ontologyText('semanticDetails.ModelEvidence.originAndVerificationStatusNotRecorded')}
        </p>
      ) : (
        <>
          <p>
            {terms(evidence.source)} ·{' '}
            {terms(evidence.status) ||
              ontologyText('semanticDetails.ModelEvidence.statusNotRecorded')}
          </p>
          {record(evidence.requirementRef) && (
            <p>
              {ontologyText('semanticDetails.ModelEvidence.requirement')}
              {label(evidence.requirementRef.docId)} / {label(evidence.requirementRef.sectionId)}
              <br />
              {ontologyText('semanticDetails.ModelEvidence.sectionRevision')}
              {label(evidence.requirementRef.hash) ||
                ontologyText('semanticDetails.ModelEvidence.notRecorded')}
            </p>
          )}
          {!!evidence.verifiedBy && (
            <p>
              {ontologyText('semanticDetails.ModelEvidence.verifiedBy')}
              {label(evidence.verifiedBy)}
            </p>
          )}
          {!!evidence.verifiedAt && (
            <p>
              {ontologyText('semanticDetails.ModelEvidence.verifiedAt')}
              {label(evidence.verifiedAt)}
            </p>
          )}
          {Array.isArray(evidence.assumptions) &&
            evidence.assumptions.map((assumption, index) => (
              <p key={index}>
                {ontologyText('semanticDetails.ModelEvidence.assumptions')}
                {label(assumption)}
              </p>
            ))}
        </>
      )}
    </section>
  );
}

export function ActionDetails({ model, action }: { model: ModelEntry; action: ModelEntry }) {
  useCurrentLocale();
  const security = record(action.security) ? action.security : {};
  const unbound = action.implementation === undefined;
  const implementation = record(action.implementation) ? action.implementation : {};
  return (
    <article
      className="border rounded p-2 my-2"
      aria-label={ontologyText('details.actionAria', { id: label(action.id) })}
    >
      <strong>{label(action.displayName) || label(action.id)}</strong>
      <p>{label(action.description)}</p>
      <p>{ontologyText('semanticDetails.ActionDetails.preconditions')}</p>
      {!rows(action.preconditions).length && (
        <p>
          {ontologyText(
            'semanticDetails.ActionDetails.preconditionsNotDeclaredReviewThePlatformImplementation',
          )}
        </p>
      )}
      {rows(action.preconditions).map((condition, index) => (
        <p key={index}>
          {label(condition.message) || label(condition.description)}{' '}
          <code>{label(condition.expression)}</code>
        </p>
      ))}
      <p>{ontologyText('semanticDetails.ActionDetails.effects')}</p>
      {!rows(action.effects).length && (
        <p>{ontologyText('semanticDetails.ActionDetails.effectsNotDeclared')}</p>
      )}
      {rows(action.effects).map((effect, index) => (
        <p key={index}>
          {label(effect.kind)} · {label(effect.property) || label(effect.event)}
          {effect.to !== undefined ? ` → ${String(effect.to)}` : ''}
        </p>
      ))}
      <p>
        {ontologyText('semanticDetails.ActionDetails.permissionPolicy')}
        {label(security.policy) || ontologyText('semanticDetails.ActionDetails.notConfigured')}
        {ontologyText('semanticDetails.ActionDetails.confirmationRequired')}
        {label(security.confirmation) || ontologyText('semanticDetails.ActionDetails.notDeclared')}
      </p>
      <p>
        {ontologyText('semanticDetails.ActionDetails.implementation')}
        {label(implementation.kind) ||
          ontologyText(
            unbound
              ? 'semanticDetails.ActionDetails.unbound'
              : 'semanticDetails.ActionDetails.notConfigured',
          )}{' '}
        {label(implementation.optApiId) || label(implementation.flowCode)}
        {unbound &&
          ontologyText('semanticDetails.ActionDetails.publishingAModelDoesNotMakeBusinessActions')}
      </p>
      <ModelEvidence model={model} collection="actions" id={label(action.id)} />
    </article>
  );
}

export function PolicyDetails({ policy }: { policy: ModelEntry }) {
  useCurrentLocale();
  const filter = record(policy.rowFilter) ? policy.rowFilter : undefined;
  return (
    <article
      className="border rounded p-2 my-2"
      aria-label={ontologyText('details.policyAria', { id: label(policy.id) })}
    >
      <strong>{label(policy.id)}</strong>
      <p>
        {ontologyText('semanticDetails.PolicyDetails.roles')}
        {terms(policy.roles) ||
          ontologyText('semanticDetails.PolicyDetails.noRolesSpecifiedThisDoesNotMeanAll')}
      </p>
      <p>
        {ontologyText('semanticDetails.PolicyDetails.operations')}
        {terms(policy.operations) || ontologyText('semanticDetails.PolicyDetails.notDeclared')}
      </p>
      <p>
        {ontologyText('semanticDetails.PolicyDetails.condition')}
        <code>
          {label(policy.condition) || ontologyText('semanticDetails.PolicyDetails.notDeclared')}
        </code>
      </p>
      <p>
        {ontologyText('semanticDetails.PolicyDetails.dataScope')}
        {filter
          ? `${label(filter.kind)} · ${label(filter.formulaCode) || label(filter.scopeCode) || label(filter.expression)}`
          : ontologyText('semanticDetails.PolicyDetails.notDeclaredReviewPlatformAuthorization')}
      </p>
      {rows(policy.propertyRules).map((rule, index) => (
        <p key={index}>
          {ontologyText('semanticDetails.PolicyDetails.property')}
          {label(rule.property)}：
          {terms(rule.roles) || ontologyText('semanticDetails.PolicyDetails.noRolesSpecified')}
        </p>
      ))}
    </article>
  );
}
