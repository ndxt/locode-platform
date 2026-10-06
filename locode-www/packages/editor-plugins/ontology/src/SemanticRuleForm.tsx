import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText, OntologyUiError, ontologyErrorText } from './i18n';
import { Alert, Button, Checkbox, Collapse, Select } from 'antd';
import { Plus, Trash2 } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { label, record, rows, type ModelEntry } from './model-graph';
import { patchEntry, propertyTypes } from './model-edit';
import { missingDefinitionFields, uniqueDraftId } from './model-creation';
import { FreeInput, FreeTextArea } from './free-text';

const getRisks = () => [
  ['read', ontologyText('semanticRuleForm.risks.readOnly')],
  ['proposal', ontologyText('semanticRuleForm.risks.proposal')],
  ['reversible-write', ontologyText('semanticRuleForm.risks.reversibleWrite')],
  ['approval', ontologyText('semanticRuleForm.risks.approval')],
  ['irreversible-write', ontologyText('semanticRuleForm.risks.irreversibleWrite')],
];
const getOperations = () => [
  ['discover', ontologyText('semanticRuleForm.operations.discoverModel')],
  ['read', ontologyText('semanticRuleForm.operations.readInstance')],
  ['preview', ontologyText('semanticRuleForm.operations.previewAction')],
  ['execute', ontologyText('semanticRuleForm.operations.executeAction')],
];
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
const options = (entries: ModelEntry[]) =>
  entries.map((item) => ({
    value: label(item.id),
    label: `${label(item.displayName) || label(item.id)} (${label(item.id)})`,
  }));

/** Patches preserve unknown extensions and untouched nested fields. No risk or authorization is inferred. */
export function SemanticRuleForm({
  model,
  collection,
  index,
  readOnly,
  onChange,
  commands,
}: {
  model: ModelEntry;
  collection: 'actions' | 'policies';
  index: number;
  readOnly: boolean;
  onChange: (value: object) => void;
  commands?: PluginContext['commands'] | undefined;
}) {
  useCurrentLocale();
  const [roleOptions, setRoleOptions] = useState<{ value: string; label: string }[]>([]);
  const [roleError, setRoleError] = useState<Error | string>('');
  const [roleLoading, setRoleLoading] = useState(false);
  const [roleRetry, setRoleRetry] = useState(0);
  const [choosingRoles, setChoosingRoles] = useState(false);
  const [bindingAction, setBindingAction] = useState<string>();
  const request = useRef(0);
  useEffect(() => {
    if (collection !== 'policies') return;
    const version = ++request.current;
    setRoleLoading(true);
    setRoleError('');
    Promise.resolve()
      .then(async () => {
        if (!commands)
          throw new OntologyUiError(
            'semanticRuleForm.SemanticRuleForm.theCurrentHostDoesNotProvideRoleLookup',
          );
        const result = await commands.execute('locode.admin.authorization.list', {
          pageSize: -1,
          pageNo: 1,
        });
        const payload = record(result) && result.data !== undefined ? result.data : result;
        const list = Array.isArray(payload)
          ? payload
          : record(payload)
            ? (payload.objList ?? payload.rows ?? payload.list)
            : undefined;
        if (!Array.isArray(list))
          throw new OntologyUiError('semanticRuleForm.SemanticRuleForm.invalidRoleResponseFormat');
        if (version === request.current)
          setRoleOptions(
            rows(list)
              .filter((role) => label(role.roleCode))
              .map((role) => ({
                value: label(role.roleCode),
                label: label(role.roleName) || label(role.roleCode),
              })),
          );
      })
      .catch((cause) => {
        if (version === request.current)
          setRoleError(
            cause instanceof Error
              ? cause
              : new OntologyUiError('semanticRuleForm.SemanticRuleForm.failedToLoadRoles'),
          );
      })
      .finally(() => {
        if (version === request.current) setRoleLoading(false);
      });
    return () => {
      request.current++;
    };
  }, [collection, commands, roleRetry]);
  useEffect(() => {
    setChoosingRoles(false);
    setBindingAction(undefined);
  }, [collection, index]);
  const entries = model[collection];
  if (!Array.isArray(entries) || !entries.every(record) || !record(entries[index]))
    return (
      <p role="alert">
        {ontologyText(
          'semanticRuleForm.SemanticRuleForm.invalidRuleCollectionFormatTheOriginalContentIs',
        )}
      </p>
    );
  const entry = entries[index];
  const update = (patch: ModelEntry) => {
    if (!readOnly) onChange(patchEntry(model, `${collection}:${index}`, patch));
  };
  const nested = (key: string, patch: ModelEntry) =>
    update({ [key]: { ...(record(entry[key]) ? entry[key] : {}), ...patch } });
  const nestedInvalid = (key: string) => entry[key] !== undefined && !record(entry[key]);
  const control = (name: string, child: React.ReactNode) => (
    <label className="ontology-control">
      <span>{name}</span>
      {child}
    </label>
  );
  // Uncontrolled inputs (free-text.tsx): this form lives inside the host-tree
  // inspector panel, so controlled values would abort Chinese IME.
  const text = (name: string, key: string, multiline = false) =>
    control(
      name,
      multiline ? (
        <FreeTextArea
          aria-label={name}
          disabled={readOnly}
          value={label(entry[key])}
          autoSize={{ minRows: 2, maxRows: 5 }}
          onChange={(value) => update({ [key]: value })}
        />
      ) : (
        <FreeInput
          aria-label={name}
          data-primary-input={key === 'displayName' ? true : undefined}
          disabled={readOnly}
          value={label(entry[key])}
          onChange={(value) => update({ [key]: value })}
        />
      ),
    );
  const select = (
    name: string,
    value: unknown,
    choices: { value: string; label: string }[],
    change: (value: string | undefined) => void,
    clear = false,
  ) =>
    control(
      name,
      <Select
        size="small"
        aria-label={name}
        placeholder={ontologyText('semanticRuleForm.select.placeholder.select')}
        disabled={readOnly}
        allowClear={clear}
        showSearch
        optionFilterProp="label"
        value={label(value) || undefined}
        options={choices}
        onChange={change}
      />,
    );
  const list = (
    key: string,
    title: string,
    newEntry: () => ModelEntry,
    render: (item: ModelEntry, i: number, change: (patch: ModelEntry) => void) => React.ReactNode,
  ) => {
    const valid =
      entry[key] === undefined || (Array.isArray(entry[key]) && entry[key].every(record));
    return (
      <section className="ontology-rule-list" aria-label={title}>
        <div className="ontology-section-heading">
          <strong>
            {title} · {rows(entry[key]).length}
          </strong>
          <Button
            size="small"
            icon={<Plus size={13} />}
            disabled={readOnly || !valid}
            onClick={() => update({ [key]: [...rows(entry[key]), newEntry()] })}
          >
            {ontologyText('semanticRuleForm.list.add')}
            {title}
          </Button>
        </div>
        {!valid ? (
          <Alert type="error" title={ontologyText('rules.invalidCollection', { title: title })} />
        ) : (
          rows(entry[key]).map((item, i) => (
            <div className="ontology-rule-item" key={i}>
              {render(item, i, (patch) =>
                update({
                  [key]: rows(entry[key]).map((old, n) => (n === i ? { ...old, ...patch } : old)),
                }),
              )}
              <Button
                type="text"
                size="small"
                danger
                disabled={readOnly}
                aria-label={ontologyText('rules.deleteItemAria', { title: title, number: i + 1 })}
                icon={<Trash2 size={13} />}
                onClick={() => update({ [key]: rows(entry[key]).filter((_, n) => n !== i) })}
              >
                {ontologyText('delete')}
              </Button>
            </div>
          ))
        )}
      </section>
    );
  };
  const security = record(entry.security) ? entry.security : {};
  const missing = missingDefinitionFields(collection, entry, model);
  const object = rows(model.objects).find((item) => item.id === entry.object);
  const roles = strings(entry.roles);
  const roleSelector = (value: string[], change: (value: string[]) => void, name: string) => (
    <Select
      size="small"
      mode="tags"
      aria-label={name}
      disabled={readOnly}
      loading={roleLoading}
      value={value}
      options={roleOptions}
      onChange={change}
      placeholder={ontologyText(
        'semanticRuleForm.roleSelector.placeholder.selectRolesOrEnterExistingRoleCodes',
      )}
    />
  );
  return (
    <div className="ontology-semantic-form">
      {!!missing.length && (
        <Alert
          type="warning"
          showIcon
          title={ontologyText('rules.incomplete', { fields: missing.join('、') })}
        />
      )}
      {collection === 'actions' ? (
        <>
          {text(ontologyText('semanticRuleForm.SemanticRuleForm.actionName'), 'displayName')}
          {text(
            ontologyText('semanticRuleForm.SemanticRuleForm.actionDescription'),
            'description',
            true,
          )}
          {select(
            ontologyText('semanticRuleForm.SemanticRuleForm.actionType'),
            entry.kind,
            [
              ['query', ontologyText('semanticRuleForm.SemanticRuleForm.query')],
              ['command', ontologyText('semanticRuleForm.SemanticRuleForm.businessCommand')],
              [
                'function-backed',
                ontologyText('semanticRuleForm.SemanticRuleForm.functionImplementation'),
              ],
            ].map(([value, name]) => ({ value: value!, label: name! })),
            (kind) => update({ kind }),
          )}
          {select(
            ontologyText('semanticRuleForm.SemanticRuleForm.targetObject'),
            entry.target,
            options(rows(model.objects)),
            (target) => update({ target }),
          )}
          {nestedInvalid('security') ? (
            <Alert
              type="error"
              title={ontologyText(
                'semanticRuleForm.SemanticRuleForm.title.invalidSecurityConfigurationFormatCorrectItInJson',
              )}
            />
          ) : (
            <>
              {select(
                ontologyText('semanticRuleForm.SemanticRuleForm.riskLevel'),
                security.risk,
                getRisks().map(([value, name]) => ({ value: value!, label: name! })),
                (risk) => nested('security', { risk }),
              )}
              {select(
                ontologyText('semanticRuleForm.SemanticRuleForm.bindPermissionPolicy'),
                security.policy,
                options(rows(model.policies).filter((policy) => policy.object === entry.target)),
                (policy) => nested('security', { policy }),
                true,
              )}
              {select(
                ontologyText('semanticRuleForm.SemanticRuleForm.confirmationMode'),
                security.confirmation,
                [
                  ['none', ontologyText('semanticRuleForm.SemanticRuleForm.noConfirmation')],
                  [
                    'required',
                    ontologyText('semanticRuleForm.SemanticRuleForm.confirmationRequired'),
                  ],
                  [
                    'human-approval',
                    ontologyText('semanticRuleForm.SemanticRuleForm.manualApproval'),
                  ],
                  [
                    'explicit-authorization',
                    ontologyText('semanticRuleForm.SemanticRuleForm.explicitAuthorization'),
                  ],
                ].map(([value, name]) => ({ value: value!, label: name! })),
                (confirmation) => nested('security', { confirmation }),
              )}
            </>
          )}
          {['reversible-write', 'approval', 'irreversible-write'].includes(
            label(security.risk),
          ) && (
            <Alert
              type="info"
              title={ontologyText(
                'semanticRuleForm.SemanticRuleForm.title.writeOperationsRequireAConfirmationModePermissionPolicy',
              )}
              description={ontologyText(
                'semanticRuleForm.SemanticRuleForm.description.theBackendReportsAWarningWhenReversibleWrites',
              )}
            />
          )}
          <Collapse
            ghost
            items={[
              {
                key: 'parameters',
                label: ontologyText('rules.parametersCount', {
                  count: rows(entry.parameters).length,
                }),
                children: list(
                  'parameters',
                  ontologyText('semanticRuleForm.SemanticRuleForm.items.children.parameters'),
                  () => ({ id: uniqueDraftId('param', rows(entry.parameters)), type: 'string' }),
                  (item, i, change) => (
                    <>
                      {control(
                        ontologyText('rules.parameterId', { number: i + 1 }),
                        <FreeInput
                          size="small"
                          disabled={readOnly}
                          value={label(item.id)}
                          onChange={(value) => change({ id: value })}
                        />,
                      )}
                      {select(
                        ontologyText('rules.parameterType', { number: i + 1 }),
                        item.type,
                        propertyTypes.map((value) => ({ value, label: value })),
                        (type) => change({ type }),
                      )}
                      {control(
                        ontologyText('rules.parameterDescription', { number: i + 1 }),
                        <FreeInput
                          disabled={readOnly}
                          value={label(item.description)}
                          onChange={(value) => change({ description: value })}
                        />,
                      )}
                      <Checkbox
                        disabled={readOnly}
                        checked={item.required === true}
                        onChange={(e) => change({ required: e.target.checked })}
                      >
                        {ontologyText('semanticRuleForm.SemanticRuleForm.items.children.required')}
                      </Checkbox>
                    </>
                  ),
                ),
              },
              {
                key: 'conditions',
                label: ontologyText('rules.preconditionsCount', {
                  count: rows(entry.preconditions).length,
                }),
                children: list(
                  'preconditions',
                  ontologyText('semanticRuleForm.SemanticRuleForm.items.children.preconditions'),
                  () => ({ expression: '' }),
                  (item, i, change) =>
                    control(
                      ontologyText('rules.precondition', { number: i + 1 }),
                      <FreeTextArea
                        disabled={readOnly}
                        value={label(item.expression)}
                        onChange={(value) => change({ expression: value })}
                      />,
                    ),
                ),
              },
              {
                key: 'audit',
                get label() {
                  return ontologyText(
                    'semanticRuleForm.SemanticRuleForm.items.label.auditingAndIdempotency',
                  );
                },
                children: (
                  <>
                    {nestedInvalid('audit') ? (
                      <Alert
                        type="error"
                        title={ontologyText(
                          'semanticRuleForm.SemanticRuleForm.items.children.title.invalidAuditFormatCorrectItInJson',
                        )}
                      />
                    ) : (
                      <>
                        <Checkbox
                          disabled={readOnly}
                          checked={record(entry.audit) && entry.audit.required === true}
                          onChange={(e) => nested('audit', { required: e.target.checked })}
                        >
                          {ontologyText(
                            'semanticRuleForm.SemanticRuleForm.items.children.auditRequired',
                          )}
                        </Checkbox>
                        {control(
                          ontologyText(
                            'semanticRuleForm.SemanticRuleForm.items.children.auditEventType',
                          ),
                          <FreeInput
                            disabled={readOnly}
                            value={record(entry.audit) ? label(entry.audit.eventType) : ''}
                            onChange={(value) => nested('audit', { eventType: value })}
                          />,
                        )}
                      </>
                    )}
                    {nestedInvalid('idempotency') ? (
                      <Alert
                        type="error"
                        title={ontologyText(
                          'semanticRuleForm.SemanticRuleForm.items.children.title.invalidIdempotencyConfigurationFormatCorrectItInJson',
                        )}
                      />
                    ) : (
                      <>
                        {control(
                          ontologyText(
                            'semanticRuleForm.SemanticRuleForm.items.children.idempotencyKeyExpression',
                          ),
                          <FreeInput
                            disabled={readOnly}
                            value={record(entry.idempotency) ? label(entry.idempotency.key) : ''}
                            onChange={(value) => nested('idempotency', { key: value })}
                          />,
                        )}
                        {select(
                          ontologyText(
                            'semanticRuleForm.SemanticRuleForm.items.children.duplicateRequestHandling',
                          ),
                          record(entry.idempotency) ? entry.idempotency.duplicate : undefined,
                          [
                            {
                              value: 'reject',
                              get label() {
                                return ontologyText(
                                  'semanticRuleForm.SemanticRuleForm.items.children.label.reject',
                                );
                              },
                            },
                            {
                              value: 'return-existing-result',
                              get label() {
                                return ontologyText(
                                  'semanticRuleForm.SemanticRuleForm.items.children.label.returnExistingResult',
                                );
                              },
                            },
                          ],
                          (duplicate) => nested('idempotency', { duplicate }),
                        )}
                      </>
                    )}
                  </>
                ),
              },
            ]}
          />
          {!entry.implementation && (
            <p className="ontology-muted">
              {ontologyText(
                'semanticRuleForm.SemanticRuleForm.theImplementationIsPendingGenerationOrBindingDesign',
              )}
            </p>
          )}
        </>
      ) : (
        <>
          {select(
            ontologyText('semanticRuleForm.SemanticRuleForm.scopeObject'),
            entry.object,
            options(rows(model.objects)),
            (value) => update({ object: value }),
          )}
          <fieldset className="ontology-control">
            <legend>{ontologyText('semanticRuleForm.SemanticRuleForm.operationScope')}</legend>
            <Checkbox.Group
              disabled={readOnly}
              value={strings(entry.operations)}
              options={getOperations().map(([value, name]) => ({ value: value!, label: name! }))}
              onChange={(value) => update({ operations: value })}
            />
          </fieldset>
          {select(
            ontologyText('semanticRuleForm.SemanticRuleForm.roleScope'),
            roles.length || choosingRoles ? 'specified' : 'unrestricted',
            [
              {
                value: 'specified',
                get label() {
                  return ontologyText('semanticRuleForm.SemanticRuleForm.label.specifiedRoles');
                },
              },
              {
                value: 'unrestricted',
                get label() {
                  return ontologyText('semanticRuleForm.SemanticRuleForm.label.allRoles');
                },
              },
            ],
            (value) => {
              setChoosingRoles(value === 'specified');
              if (value === 'unrestricted') update({ roles: undefined });
            },
          )}
          {(roles.length > 0 || choosingRoles) &&
            control(
              ontologyText('semanticRuleForm.SemanticRuleForm.roles'),
              roleSelector(
                roles,
                (value) => update({ roles: value }),
                ontologyText('semanticRuleForm.SemanticRuleForm.permissionRoles'),
              ),
            )}
          <p className="ontology-muted">
            {ontologyText(
              'semanticRuleForm.SemanticRuleForm.missingOrEmptyRolesAllowAllRolesConditions',
            )}
          </p>
          {roleError && (
            <Alert
              type="warning"
              title={ontologyErrorText(roleError)}
              action={
                <Button size="small" onClick={() => setRoleRetry((n) => n + 1)}>
                  {ontologyText('semanticRuleForm.SemanticRuleForm.action.retryRoleLookup')}
                </Button>
              }
            />
          )}
          {text(
            ontologyText('semanticRuleForm.SemanticRuleForm.permissionConditionExpression'),
            'condition',
            true,
          )}
          <div className="ontology-rule-list">
            <strong>{ontologyText('semanticRuleForm.SemanticRuleForm.policyApplication')}</strong>
            <Button
              size="small"
              block
              disabled={
                readOnly ||
                !object ||
                (Array.isArray(object.policyRefs) && object.policyRefs.includes(entry.id))
              }
              onClick={() => {
                if (object)
                  onChange(
                    patchEntry(model, `objects:${rows(model.objects).indexOf(object)}`, {
                      policyRefs: [...strings(object.policyRefs), entry.id],
                    }),
                  );
              }}
            >
              {object && strings(object.policyRefs).includes(label(entry.id))
                ? ontologyText('semanticRuleForm.SemanticRuleForm.appliedToThisObject')
                : ontologyText('semanticRuleForm.SemanticRuleForm.applyToThisObject')}
            </Button>
            {select(
              ontologyText('semanticRuleForm.SemanticRuleForm.bindToAction'),
              bindingAction,
              options(rows(model.actions).filter((action) => action.target === entry.object)),
              setBindingAction,
              true,
            )}
            <Button
              size="small"
              disabled={readOnly || !bindingAction}
              onClick={() => {
                const actionIndex = rows(model.actions).findIndex(
                  (action) => action.id === bindingAction,
                );
                const action = rows(model.actions)[actionIndex];
                if (action)
                  onChange(
                    patchEntry(model, `actions:${actionIndex}`, {
                      security: {
                        ...(record(action.security) ? action.security : {}),
                        policy: entry.id,
                      },
                    }),
                  );
              }}
            >
              {ontologyText('semanticRuleForm.SemanticRuleForm.confirmPolicyBinding')}
            </Button>
          </div>
          <Collapse
            ghost
            items={[
              {
                key: 'rowFilter',
                get label() {
                  return ontologyText('semanticRuleForm.SemanticRuleForm.items.label.rowFiltering');
                },
                children: nestedInvalid('rowFilter') ? (
                  <Alert
                    type="error"
                    title={ontologyText(
                      'semanticRuleForm.SemanticRuleForm.items.children.title.invalidRowFilterFormatCorrectItInJson',
                    )}
                  />
                ) : (
                  <>
                    {select(
                      ontologyText(
                        'semanticRuleForm.SemanticRuleForm.items.children.rowFilterType',
                      ),
                      record(entry.rowFilter) ? entry.rowFilter.kind : undefined,
                      [
                        [
                          'role-formula',
                          ontologyText(
                            'semanticRuleForm.SemanticRuleForm.items.children.roleFormula',
                          ),
                        ],
                        [
                          'data-scope',
                          ontologyText(
                            'semanticRuleForm.SemanticRuleForm.items.children.dataScope',
                          ),
                        ],
                        [
                          'expression',
                          ontologyText(
                            'semanticRuleForm.SemanticRuleForm.items.children.restrictedExpression',
                          ),
                        ],
                      ].map(([value, name]) => ({ value: value!, label: name! })),
                      (kind) => nested('rowFilter', { kind }),
                      true,
                    )}
                    {['formulaCode', 'scopeCode', 'expression'].map((key, i) =>
                      control(
                        [
                          ontologyText(
                            'semanticRuleForm.SemanticRuleForm.items.children.roleFormulaCode',
                          ),
                          ontologyText(
                            'semanticRuleForm.SemanticRuleForm.items.children.dataScopeCode',
                          ),
                          ontologyText(
                            'semanticRuleForm.SemanticRuleForm.items.children.rowFilterExpression',
                          ),
                        ][i]!,
                        <FreeTextArea
                          disabled={readOnly}
                          value={record(entry.rowFilter) ? label(entry.rowFilter[key]) : ''}
                          onChange={(value) => nested('rowFilter', { [key]: value })}
                        />,
                      ),
                    )}
                  </>
                ),
              },
              {
                key: 'propertyRules',
                label: ontologyText('rules.fieldRulesCount', {
                  count: rows(entry.propertyRules).length,
                }),
                children: list(
                  'propertyRules',
                  ontologyText('semanticRuleForm.SemanticRuleForm.items.children.fieldRules'),
                  () => ({ property: '' }),
                  (item, i, change) => (
                    <>
                      {select(
                        ontologyText('rules.fieldRuleField', { number: i + 1 }),
                        item.property,
                        options(rows(object?.properties)),
                        (property) => change({ property }),
                      )}
                      {control(
                        ontologyText('rules.fieldRuleRoles', { number: i + 1 }),
                        roleSelector(
                          strings(item.roles),
                          (roles) => change({ roles }),
                          ontologyText('rules.fieldRuleRoles', { number: i + 1 }),
                        ),
                      )}
                    </>
                  ),
                ),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
