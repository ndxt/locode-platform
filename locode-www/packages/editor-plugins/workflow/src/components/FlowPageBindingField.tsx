import React from 'react';
import { Button, Input, Select, Space } from 'antd';
import { Plus, Trash2 } from 'lucide-react';
import { Field, SelectField } from './FlowFields';
import { FlowBusinessField } from './FlowBusinessField';

/** 页面绑定参数行（Phase 1 仅常量绑定；from 字段预留给 Phase 2 的映射扩展） */
interface PageBindingParamRow {
  name: string;
  value: string;
}

/** 结构化页面绑定（optParam 的规范格式，见 document/workflow/workflow-engine-form-enhance.md §3.1） */
interface PageBindingValue {
  viewPageId: string;
  mode: 'form' | 'view';
  params: PageBindingParamRow[];
}

/** optParam 旧格式（k=v&k=v2）解析为参数行 */
function parseLegacyParams(raw: string): PageBindingParamRow[] {
  return raw
    .split('&')
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq <= 0 || eq >= pair.length - 1) {
        return null;
      }
      return { name: pair.slice(0, eq).trim(), value: pair.slice(eq + 1).trim() };
    })
    .filter((row): row is PageBindingParamRow => Boolean(row?.name) && Boolean(row?.value));
}

/** 解析 optParam 为结构化绑定；非 JSON 的旧格式进入 legacy 兼容模式 */
function parseBinding(optParam: unknown): { binding?: PageBindingValue; legacy?: string } {
  const raw = typeof optParam === 'string' ? optParam.trim() : '';
  if (!raw) {
    return { binding: { viewPageId: '', mode: 'form', params: [] } };
  }
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const mode = parsed.mode === 'view' ? 'view' : 'form';
      const viewPageId = typeof parsed.viewPageId === 'string' ? parsed.viewPageId : '';
      const params = Array.isArray(parsed.params)
        ? parsed.params
            .map((item) => {
              const row = (item ?? {}) as Record<string, unknown>;
              const name = typeof row.name === 'string' ? row.name.trim() : '';
              const expr = typeof row.expr === 'string' ? row.expr : '';
              return name ? { name, value: expr } : null;
            })
            .filter((row): row is PageBindingParamRow => Boolean(row))
        : [];
      return { binding: { viewPageId, mode, params } };
    } catch {
      // 非法 JSON 落入 legacy
    }
  }
  return { legacy: raw };
}

/** 结构化绑定序列化为 optParam（全空时返回空字符串） */
function serializeBinding(binding: PageBindingValue): string {
  const meaningfulParams = binding.params.filter((row) => row.name.trim() && row.value.trim());
  if (!binding.viewPageId && binding.mode === 'form' && meaningfulParams.length === 0) {
    return '';
  }
  const result: Record<string, unknown> = { mode: binding.mode };
  if (binding.viewPageId) {
    result.viewPageId = binding.viewPageId;
  }
  if (meaningfulParams.length > 0) {
    // Phase 1 from 固定 const（常量透传）；from=task/flow/var 留待 Phase 2 参数映射表
    result.params = meaningfulParams.map((row) => ({ name: row.name.trim(), from: 'const', expr: row.value.trim() }));
  }
  return JSON.stringify(result);
}

/**
 * 业务交互节点（C）的页面绑定结构化编辑器：
 * 替代原先的 optParam 裸文本域——mode（办理/查看）、查看页选择、参数键值表，
 * 产出 PageBinding JSON 存入 optParam（pageId 仍存 optCode，不重复存储）。
 * 旧格式（k=v&）内容以兼容模式展示并支持一键转换。
 */
export function FlowPageBindingField({
  value,
  disabled,
  onChange,
}: {
  value: unknown;
  disabled?: boolean | undefined;
  onChange: (value: string) => void;
}) {
  const { binding, legacy } = parseBinding(value);
  const [legacyDraft, setLegacyDraft] = React.useState(legacy ?? '');

  if (legacy !== undefined) {
    // 兼容模式：旧格式原文可编辑，或一键转为结构化
    return (
      <div style={{ display: 'grid', gap: 4 }}>
        <Field
          label="操作参数（旧格式）"
          value={legacyDraft}
          disabled={disabled}
          textarea
          onChange={(next) => {
            setLegacyDraft(next);
            onChange(next);
          }}
        />
        <Button
          size="small"
          disabled={disabled || !legacyDraft.includes('=')}
          onClick={() => {
            const rows = parseLegacyParams(legacyDraft);
            const converted: PageBindingValue = { viewPageId: '', mode: 'form', params: rows };
            onChange(serializeBinding(converted));
          }}
        >
          转换为页面绑定格式
        </Button>
      </div>
    );
  }

  const current = binding!;
  const update = (patch: Partial<PageBindingValue>) => {
    onChange(serializeBinding({ ...current, ...patch }));
  };
  const updateRow = (index: number, patch: Partial<PageBindingParamRow>) => {
    const params = current.params.map((row, i) => (i === index ? { ...row, ...patch } : row));
    update({ params });
  };

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="flow-field" data-field="mode">
        <span className="flow-field-label">打开方式</span>
        <Select
          size="small"
          style={{ width: '100%' }}
          disabled={Boolean(disabled)}
          value={current.mode}
          options={[
            { value: 'form', label: 'form（办理，可提交）' },
            { value: 'view', label: 'view（查看，只读）' },
          ]}
          onChange={(mode) => update({ mode: mode as PageBindingValue['mode'] })}
        />
      </div>
      <FlowBusinessField
        label="查看页（已办/只读时打开，可选）"
        source="page"
        value={current.viewPageId}
        disabled={disabled}
        onChange={(viewPageId) => update({ viewPageId })}
      />
      <div className="flow-field" data-field="page-params">
        <span className="flow-field-label">页面参数（目标页 params 常量绑定）</span>
        {current.params.length === 0 ? (
          <div style={{ color: 'var(--flow-field-hint, #98a2b3)', fontSize: 12 }}>
            跳转时自动附带任务上下文（nodeInstId/flowInstId/userCode）
          </div>
        ) : null}
        {current.params.map((row, index) => (
          <Space.Compact key={index} style={{ width: '100%', display: 'flex', marginBottom: 4 }}>
            <Input
              size="small"
              style={{ flex: '0 0 40%' }}
              placeholder="参数名"
              disabled={Boolean(disabled)}
              value={row.name}
              onChange={(e) => updateRow(index, { name: e.target.value })}
            />
            <Input
              size="small"
              style={{ flex: 1 }}
              placeholder="参数值（常量）"
              disabled={Boolean(disabled)}
              value={row.value}
              onChange={(e) => updateRow(index, { value: e.target.value })}
            />
            <Button
              size="small"
              icon={<Trash2 size={12} />}
              disabled={Boolean(disabled)}
              onClick={() => update({ params: current.params.filter((_, i) => i !== index) })}
            />
          </Space.Compact>
        ))}
        <Button
          size="small"
          type="dashed"
          icon={<Plus size={12} />}
          disabled={Boolean(disabled)}
          onClick={() => update({ params: [...current.params, { name: '', value: '' }] })}
        >
          添加参数
        </Button>
      </div>
    </div>
  );
}
