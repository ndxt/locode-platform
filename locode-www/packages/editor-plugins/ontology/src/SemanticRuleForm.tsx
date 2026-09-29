import { Alert, Button, Checkbox, Collapse, Select } from 'antd';
import { Plus, Trash2 } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { label, record, rows, type ModelEntry } from './model-graph';
import { patchEntry, propertyTypes } from './model-edit';
import { missingDefinitionFields, uniqueDraftId } from './model-creation';
import { FreeInput, FreeTextArea } from './free-text';

const risks = [
  ['read', '只读'],
  ['proposal', '建议'],
  ['reversible-write', '可回退写入'],
  ['approval', '审批'],
  ['irreversible-write', '不可回退写入'],
];
const operations = [
  ['discover', '模型可见'],
  ['read', '实例可读'],
  ['preview', '动作可预览'],
  ['execute', '动作可执行'],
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
  const [roleOptions, setRoleOptions] = useState<{ value: string; label: string }[]>([]);
  const [roleError, setRoleError] = useState('');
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
        if (!commands) throw new Error('当前宿主不提供角色查询');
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
        if (!Array.isArray(list)) throw new Error('角色响应格式不正确');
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
          setRoleError(cause instanceof Error ? cause.message : '角色读取失败');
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
    return <p role="alert">规则集合格式不正确，保留原文，请通过 JSON 修正。</p>;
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
        placeholder="请选择"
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
            新增{title}
          </Button>
        </div>
        {!valid ? (
          <Alert type="error" title={`${title}格式不正确，请通过 JSON 修正；原文保留`} />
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
                aria-label={`删除${title} ${i + 1}`}
                icon={<Trash2 size={13} />}
                onClick={() => update({ [key]: rows(entry[key]).filter((_, n) => n !== i) })}
              >
                删除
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
      placeholder="选择角色或输入已有角色编码"
    />
  );
  return (
    <div className="ontology-semantic-form">
      {!!missing.length && (
        <Alert type="warning" showIcon title={`待完善：${missing.join('、')}`} />
      )}
      {collection === 'actions' ? (
        <>
          {text('动作名称', 'displayName')}
          {text('动作说明', 'description', true)}
          {select(
            '动作类型',
            entry.kind,
            [
              ['query', '查询'],
              ['command', '业务命令'],
              ['function-backed', '函数实现'],
            ].map(([value, name]) => ({ value: value!, label: name! })),
            (kind) => update({ kind }),
          )}
          {select('目标对象', entry.target, options(rows(model.objects)), (target) =>
            update({ target }),
          )}
          {nestedInvalid('security') ? (
            <Alert type="error" title="安全配置格式不正确，请通过 JSON 修正" />
          ) : (
            <>
              {select(
                '风险等级',
                security.risk,
                risks.map(([value, name]) => ({ value: value!, label: name! })),
                (risk) => nested('security', { risk }),
              )}
              {select(
                '绑定权限策略',
                security.policy,
                options(rows(model.policies).filter((policy) => policy.object === entry.target)),
                (policy) => nested('security', { policy }),
                true,
              )}
              {select(
                '确认方式',
                security.confirmation,
                [
                  ['none', '无需确认'],
                  ['required', '需要确认'],
                  ['human-approval', '人工审批'],
                  ['explicit-authorization', '明确授权'],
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
              title="写操作须配置确认方式、权限策略和审计"
              description="可回退写入和审批未设置幂等键时，后台提示警告。"
            />
          )}
          <Collapse
            ghost
            items={[
              {
                key: 'parameters',
                label: `参数 · ${rows(entry.parameters).length}`,
                children: list(
                  'parameters',
                  '参数',
                  () => ({ id: uniqueDraftId('param', rows(entry.parameters)), type: 'string' }),
                  (item, i, change) => (
                    <>
                      {control(
                        `参数 ${i + 1} ID`,
                        <FreeInput
                          size="small"
                          disabled={readOnly}
                          value={label(item.id)}
                          onChange={(value) => change({ id: value })}
                        />,
                      )}
                      {select(
                        `参数 ${i + 1} 类型`,
                        item.type,
                        propertyTypes.map((value) => ({ value, label: value })),
                        (type) => change({ type }),
                      )}
                      {control(
                        `参数 ${i + 1} 说明`,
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
                        必填
                      </Checkbox>
                    </>
                  ),
                ),
              },
              {
                key: 'conditions',
                label: `前置条件 · ${rows(entry.preconditions).length}`,
                children: list(
                  'preconditions',
                  '前置条件',
                  () => ({ expression: '' }),
                  (item, i, change) =>
                    control(
                      `前置条件 ${i + 1}`,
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
                label: '审计与幂等',
                children: (
                  <>
                    {nestedInvalid('audit') ? (
                      <Alert type="error" title="审计格式不正确，请通过 JSON 修正" />
                    ) : (
                      <>
                        <Checkbox
                          disabled={readOnly}
                          checked={record(entry.audit) && entry.audit.required === true}
                          onChange={(e) => nested('audit', { required: e.target.checked })}
                        >
                          要求审计
                        </Checkbox>
                        {control(
                          '审计事件类型',
                          <FreeInput
                            disabled={readOnly}
                            value={record(entry.audit) ? label(entry.audit.eventType) : ''}
                            onChange={(value) => nested('audit', { eventType: value })}
                          />,
                        )}
                      </>
                    )}
                    {nestedInvalid('idempotency') ? (
                      <Alert type="error" title="幂等配置格式不正确，请通过 JSON 修正" />
                    ) : (
                      <>
                        {control(
                          '幂等键表达式',
                          <FreeInput
                            disabled={readOnly}
                            value={record(entry.idempotency) ? label(entry.idempotency.key) : ''}
                            onChange={(value) => nested('idempotency', { key: value })}
                          />,
                        )}
                        {select(
                          '重复请求处理',
                          record(entry.idempotency) ? entry.idempotency.duplicate : undefined,
                          [
                            { value: 'reject', label: '拒绝' },
                            { value: 'return-existing-result', label: '返回已有结果' },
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
              实现待生成或绑定；不影响继续设计。effects、实现绑定请使用下方高级 JSON。
            </p>
          )}
        </>
      ) : (
        <>
          {select('作用对象', entry.object, options(rows(model.objects)), (value) =>
            update({ object: value }),
          )}
          <fieldset className="ontology-control">
            <legend>操作范围</legend>
            <Checkbox.Group
              disabled={readOnly}
              value={strings(entry.operations)}
              options={operations.map(([value, name]) => ({ value: value!, label: name! }))}
              onChange={(value) => update({ operations: value })}
            />
          </fieldset>
          {select(
            '角色范围',
            roles.length || choosingRoles ? 'specified' : 'unrestricted',
            [
              { value: 'specified', label: '指定角色' },
              { value: 'unrestricted', label: '不限角色' },
            ],
            (value) => {
              setChoosingRoles(value === 'specified');
              if (value === 'unrestricted') update({ roles: undefined });
            },
          )}
          {(roles.length > 0 || choosingRoles) &&
            control(
              '角色',
              roleSelector(roles, (value) => update({ roles: value }), '权限角色'),
            )}
          <p className="ontology-muted">
            未设置或清空 roles 表示不限角色。条件按现有后台规则评估，保存不代表授权生效。
          </p>
          {roleError && (
            <Alert
              type="warning"
              title={roleError}
              action={
                <Button size="small" onClick={() => setRoleRetry((n) => n + 1)}>
                  重试角色查询
                </Button>
              }
            />
          )}
          {text('权限条件表达式', 'condition', true)}
          <div className="ontology-rule-list">
            <strong>策略应用</strong>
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
                ? '已应用到此对象'
                : '应用到此对象'}
            </Button>
            {select(
              '绑定到动作',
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
              确认绑定策略
            </Button>
          </div>
          <Collapse
            ghost
            items={[
              {
                key: 'rowFilter',
                label: '行过滤',
                children: nestedInvalid('rowFilter') ? (
                  <Alert type="error" title="行过滤格式不正确，请通过 JSON 修正" />
                ) : (
                  <>
                    {select(
                      '行过滤类型',
                      record(entry.rowFilter) ? entry.rowFilter.kind : undefined,
                      [
                        ['role-formula', '角色公式'],
                        ['data-scope', '数据范围'],
                        ['expression', '受限表达式'],
                      ].map(([value, name]) => ({ value: value!, label: name! })),
                      (kind) => nested('rowFilter', { kind }),
                      true,
                    )}
                    {['formulaCode', 'scopeCode', 'expression'].map((key, i) =>
                      control(
                        ['角色公式编码', '数据范围编码', '行过滤表达式'][i]!,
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
                label: `字段规则 · ${rows(entry.propertyRules).length}`,
                children: list(
                  'propertyRules',
                  '字段规则',
                  () => ({ property: '' }),
                  (item, i, change) => (
                    <>
                      {select(
                        `字段规则 ${i + 1} 字段`,
                        item.property,
                        options(rows(object?.properties)),
                        (property) => change({ property }),
                      )}
                      {control(
                        `字段规则 ${i + 1} 角色`,
                        roleSelector(
                          strings(item.roles),
                          (roles) => change({ roles }),
                          `字段规则 ${i + 1} 角色`,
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
