import React from 'react';
import { label, record, rows, type ModelEntry } from './model-graph';

const names: Record<string, string> = {
  inferred: '待确认推断',
  verified: '已核验',
  stale: '依据已过期',
  broken: '依据失效',
  // Legacy invalid value written before the enum was enforced; kept only so
  // unfixed drafts still render a readable label (ONT-SCH-101).
  'user-confirmed': '用户确认',
  'rule-import': '规则导入',
  'llm-inferred': 'Agent 推断',
  manual: '手工录入',
  discover: '发现定义',
  read: '读取数据',
  preview: '预检动作',
  execute: '执行动作',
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
  const provenance = record(model.provenance) ? model.provenance[collection] : undefined;
  const evidence = record(provenance) && record(provenance[id]) ? provenance[id] : undefined;
  return (
    <section aria-label={`来源与确认 ${id}`} className="border rounded p-2 my-2">
      <h4>来源与确认</h4>
      {!evidence ? (
        <p>未记录来源与核验状态</p>
      ) : (
        <>
          <p>
            {terms(evidence.source)} · {terms(evidence.status) || '状态未记录'}
          </p>
          {record(evidence.requirementRef) && (
            <p>
              需求：{label(evidence.requirementRef.docId)} /{' '}
              {label(evidence.requirementRef.sectionId)}
              <br />
              章节版本：{label(evidence.requirementRef.hash) || '未记录'}
            </p>
          )}
          {!!evidence.verifiedBy && <p>核验人：{label(evidence.verifiedBy)}</p>}
          {!!evidence.verifiedAt && <p>核验时间：{label(evidence.verifiedAt)}</p>}
          {Array.isArray(evidence.assumptions) &&
            evidence.assumptions.map((assumption, index) => (
              <p key={index}>假设：{label(assumption)}</p>
            ))}
        </>
      )}
    </section>
  );
}

export function ActionDetails({ model, action }: { model: ModelEntry; action: ModelEntry }) {
  const security = record(action.security) ? action.security : {};
  const unbound = !record(action.implementation);
  const implementation = record(action.implementation) ? action.implementation : {};
  return (
    <article className="border rounded p-2 my-2" aria-label={`动作 ${label(action.id)}`}>
      <strong>{label(action.displayName) || label(action.id)}</strong>
      <p>{label(action.description)}</p>
      <p>前置条件：</p>
      {!rows(action.preconditions).length && <p>未声明前置条件，仍须核对平台实现</p>}
      {rows(action.preconditions).map((condition, index) => (
        <p key={index}>
          {label(condition.message) || label(condition.description)}{' '}
          <code>{label(condition.expression)}</code>
        </p>
      ))}
      <p>执行效果：</p>
      {!rows(action.effects).length && <p>未声明效果</p>}
      {rows(action.effects).map((effect, index) => (
        <p key={index}>
          {label(effect.kind)} · {label(effect.property) || label(effect.event)}
          {effect.to !== undefined ? ` → ${String(effect.to)}` : ''}
        </p>
      ))}
      <p>
        权限策略：{label(security.policy) || '未配置'}；确认要求：
        {label(security.confirmation) || '未声明'}
      </p>
      <p className={unbound ? 'text-red-600' : undefined}>
        实现：{label(implementation.kind) || '未绑定'}{' '}
        {label(implementation.optApiId) || label(implementation.flowCode)}
        {unbound && '（模型发布不表示业务可执行）'}
      </p>
      <ModelEvidence model={model} collection="actions" id={label(action.id)} />
    </article>
  );
}

export function PolicyDetails({ policy }: { policy: ModelEntry }) {
  const filter = record(policy.rowFilter) ? policy.rowFilter : undefined;
  return (
    <article className="border rounded p-2 my-2" aria-label={`权限 ${label(policy.id)}`}>
      <strong>{label(policy.id)}</strong>
      <p>角色：{terms(policy.roles) || '未指定角色，不代表任何角色均可访问'}</p>
      <p>操作：{terms(policy.operations) || '未声明'}</p>
      <p>
        条件：<code>{label(policy.condition) || '未声明'}</code>
      </p>
      <p>
        数据范围：
        {filter
          ? `${label(filter.kind)} · ${label(filter.formulaCode) || label(filter.scopeCode) || label(filter.expression)}`
          : '未声明，须核对平台授权'}
      </p>
      {rows(policy.propertyRules).map((rule, index) => (
        <p key={index}>
          属性 {label(rule.property)}：{terms(rule.roles) || '未指定角色'}
        </p>
      ))}
    </article>
  );
}
