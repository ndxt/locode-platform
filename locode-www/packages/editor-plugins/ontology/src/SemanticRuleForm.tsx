import { Input } from 'antd';
import React from 'react';
import { label, record, type ModelEntry } from './model-graph';

/** Edit existing rules by source index; preserve every other field, including unknown extensions. */
export function SemanticRuleForm({
  model,
  collection,
  index,
  readOnly,
  onChange,
}: {
  model: ModelEntry;
  collection: 'actions' | 'policies';
  index: number;
  readOnly: boolean;
  onChange: (value: object) => void;
}) {
  const entries = model[collection];
  if (!Array.isArray(entries) || !entries.every(record) || !record(entries[index]))
    return <p role="alert">规则集合格式不正确，保留原文，请通过 JSON 修正。</p>;
  const entry = entries[index];
  const update = (next: ModelEntry) => {
    if (readOnly) return;
    onChange({ ...model, [collection]: entries.map((item, i) => (i === index ? next : item)) });
  };
  const patch = (field: string, value: string) => {
    update({ ...entry, [field]: value });
  };
  return (
    <fieldset disabled={readOnly} className="border rounded p-2 my-2">
      <legend>维护现有{collection === 'actions' ? '动作' : '权限条件'}</legend>
      <p>保存仍需通过原有模型校验和评审；此处不授予执行权限。</p>
      {collection === 'actions' ? (
        <>
          <label className="block">
            动作名称
            <Input
              disabled={readOnly}
              className="border w-full"
              value={label(entry.displayName)}
              onChange={(event) => patch('displayName', event.target.value)}
            />
          </label>
          {Array.isArray(entry.preconditions) && entry.preconditions.every(record) ? (
            entry.preconditions.map((condition, conditionIndex) => (
              <label className="block" key={conditionIndex}>
                前置条件 {conditionIndex + 1}
                <Input.TextArea
                  disabled={readOnly}
                  className="border w-full"
                  value={label(condition.expression)}
                  onChange={(event) =>
                    update({
                      ...entry,
                      preconditions: (entry.preconditions as ModelEntry[]).map((item, i) =>
                        i === conditionIndex ? { ...item, expression: event.target.value } : item,
                      ),
                    })
                  }
                />
              </label>
            ))
          ) : entry.preconditions !== undefined ? (
            <p role="alert">前置条件格式不正确，保留原文，请通过 JSON 修正。</p>
          ) : null}
          <label className="block">
            动作说明
            <Input.TextArea
              disabled={readOnly}
              className="border w-full"
              value={label(entry.description)}
              onChange={(event) => patch('description', event.target.value)}
            />
          </label>
        </>
      ) : (
        <label className="block">
          权限条件表达式
          <Input.TextArea
            disabled={readOnly}
            className="border w-full"
            value={label(entry.condition)}
            onChange={(event) => patch('condition', event.target.value)}
          />
        </label>
      )}
      <p className="text-xs">标识、绑定及复合规则继续通过 JSON 维护。</p>
    </fieldset>
  );
}
