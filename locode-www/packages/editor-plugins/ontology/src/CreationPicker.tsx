import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Input, Select } from 'antd';
import {
  Database,
  GitBranch,
  Play,
  Plus,
  Search,
  ShieldCheck,
  TableProperties,
  X,
} from 'lucide-react';
import { label, rows, type ModelEntry } from './model-graph';
import type { CreationKind, CreationRequest } from './model-creation';

export const creationMime = 'application/x-ontology-create';
const items = [
  { kind: 'object', title: '新增对象', icon: Database },
  { kind: 'field', title: '新增字段', icon: TableProperties },
  { kind: 'relation', title: '关联已有对象', icon: GitBranch },
  { kind: 'related-object', title: '新建对象并关联', icon: Plus },
  { kind: 'action', title: '新增动作', icon: Play },
  { kind: 'policy', title: '新增权限', icon: ShieldCheck },
] satisfies { kind: CreationKind; title: string; icon: typeof Plus }[];

/** All creation entry points use the same choices, owner selection and keyboard contract. */
export function CreationPicker({
  model,
  at,
  object,
  relationOnly,
  onCreate,
  onClose,
}: {
  model: ModelEntry;
  at: { x: number; y: number };
  object?: number | undefined;
  relationOnly?: boolean | undefined;
  onCreate: (request: CreationRequest) => void;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef(document.activeElement);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [kind, setKind] = useState<CreationKind>();
  const [owner, setOwner] = useState<number | undefined>(() =>
    object !== undefined && rows(model.objects)[object] ? object : undefined,
  );
  const [to, setTo] = useState<string>();
  const objects = rows(model.objects);
  const choices = items.filter(
    (item) =>
      (!relationOnly || ['relation', 'related-object'].includes(item.kind)) &&
      item.title.includes(query),
  );
  useEffect(() => {
    root.current?.querySelector<HTMLInputElement>('input')?.focus();
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        !root.current?.contains(event.target) &&
        !event.target.closest('.ant-select-dropdown')
      )
        onClose();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [onClose]);
  const close = () => {
    onClose();
    if (trigger.current instanceof HTMLElement && trigger.current.isConnected)
      trigger.current.focus({ preventScroll: true });
  };
  const submit = (choice: CreationKind, source = owner, target = to) => {
    if ((choice !== 'object' && source === undefined) || (choice === 'relation' && !target)) {
      setKind(choice);
      return;
    }
    onCreate({
      kind: choice,
      ...(source === undefined ? {} : { object: source }),
      ...(target ? { to: target } : {}),
    });
    onClose();
  };
  return createPortal(
    <div
      ref={root}
      role="dialog"
      aria-label="新增模型元素"
      className="ontology-create-picker ontology-ui"
      style={{
        left: Math.max(8, Math.min(at.x, window.innerWidth - 310)),
        top: Math.max(8, Math.min(at.y, window.innerHeight - 390)),
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
        if (!kind && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          if (event.key === 'Enter' && choices[cursor]) submit(choices[cursor]!.kind);
          else
            setCursor((value) =>
              choices.length
                ? (value + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length
                : 0,
            );
        }
      }}
    >
      <div className="ontology-section-heading">
        <strong>{kind ? items.find((item) => item.kind === kind)?.title : '新增'}</strong>
        <Button
          type="text"
          size="small"
          aria-label="关闭新增菜单"
          icon={<X size={14} />}
          onClick={close}
        />
      </div>
      {!kind ? (
        <>
          <Input
            aria-label="搜索新增类型"
            prefix={<Search size={14} />}
            placeholder="搜索对象、字段、动作、权限"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
          />
          <div role="listbox" aria-label="可新增元素">
            {choices.map((item, i) => (
              <button
                key={item.kind}
                type="button"
                role="option"
                aria-selected={cursor === i}
                className={`ontology-create-option ${cursor === i ? 'is-active' : ''}`}
                draggable={
                  item.kind === 'object' ||
                  (owner !== undefined && ['action', 'policy'].includes(item.kind))
                }
                onDragStart={(event) => {
                  event.dataTransfer.setData(
                    creationMime,
                    JSON.stringify({ kind: item.kind, object: owner }),
                  );
                  event.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => submit(item.kind)}
                onMouseEnter={() => setCursor(i)}
              >
                <item.icon size={15} />
                <span>{item.title}</span>
                <small>{item.kind === 'object' ? '可拖入画布' : ''}</small>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <label className="ontology-control">
            <span>
              {kind === 'relation' || kind === 'related-object' ? '起点对象' : '所属对象'}
            </span>
            <Select
              autoFocus
              showSearch
              optionFilterProp="label"
              aria-label="新增所属对象"
              value={owner}
              onChange={setOwner}
              options={objects.map((item, i) => ({
                value: i,
                label: `${label(item.displayName) || label(item.id)} (${label(item.id)})`,
              }))}
            />
          </label>
          {kind === 'relation' && (
            <label className="ontology-control">
              <span>终点对象</span>
              <Select
                showSearch
                optionFilterProp="label"
                aria-label="关联终点对象"
                value={to}
                onChange={setTo}
                options={objects.map((item) => ({
                  value: label(item.id),
                  label: label(item.displayName) || label(item.id),
                }))}
              />
            </label>
          )}
          {!objects.length && <p>请先新增对象。</p>}
          <div className="ontology-inline-actions">
            <Button size="small" onClick={() => setKind(undefined)}>
              返回
            </Button>
            <Button
              type="primary"
              size="small"
              disabled={owner === undefined || (kind === 'relation' && !to)}
              onClick={() => submit(kind)}
            >
              创建并配置
            </Button>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
