import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Zap } from 'lucide-react';
import { GROUPS, OBJECTS } from '../data/mockData';
import { studioStore, useStudioState } from '../store';

const OBJECT_ORDER = ['customer', 'order', 'orderItem', 'product', 'approval'];

const STATIC_GROUPS: Array<{ title: string; count: number; items: Array<[string, string?]> }> = [
  {
    title: '关系类型',
    count: 4,
    items: [
      ['发起 places', '1 : n'],
      ['包含 contains', '1 : n'],
      ['引用 references', 'n : 1'],
      ['触发审批 triggers', '1 : 1'],
    ],
  },
  {
    title: '动作类型',
    count: 6,
    items: [
      ['查询订单', 'read'],
      ['查询客户', 'read'],
      ['计算订单风险', 'function'],
      ['提交订单', 'reversible-write'],
      ['取消订单', 'reversible-write'],
      ['审批订单', 'approval'],
    ],
  },
  { title: '生命周期', count: 2, items: [['订单状态机'], ['审批状态机']] },
  { title: '策略', count: 3, items: [['订单数据范围'], ['客户字段脱敏'], ['审批角色约束']] },
  {
    title: '值类型',
    count: 4,
    items: [['金额 Money'], ['订单号 OrderNo'], ['枚举 · 订单状态'], ['电话（脱敏）']],
  },
];

function isRisk(value: string | undefined): boolean {
  return Boolean(value && (value.includes('-') || value === 'read' || value === 'function'));
}

/** 本体侧栏：对象/关系/动作/生命周期/策略/值类型树（M0.1 演示数据）。 */
export function OntologySidePanel() {
  const { selectedObjectId } = useStudioState();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  return (
    <div className="ontology-side">
      <div className="ont-side-head">
        <div className="ont-side-title">
          本体 Ontology <span className="ont-draft">草稿 v3</span>
        </div>
        <select className="ont-select" defaultValue="module_order">
          <option value="module_order">订单中心模块（module_order）</option>
          <option value="app">应用级共享本体</option>
        </select>
        <button
          className="ont-primary-btn"
          onClick={() => studioStore.set({ wizardOpen: true })}
        >
          <Zap size={14} /> 逆向建模 · 从库表生成
        </button>
        <input className="ont-search" placeholder="搜索对象 / 关系 / 动作 / 属性" />
      </div>
      <div className="ont-tree">
        <div className="ont-tree-group">
          对象类型 <span>5</span>
        </div>
        {GROUPS.map((group) => {
          const members = OBJECT_ORDER.filter((id) => OBJECTS[id]!.group === group.id);
          const isCollapsed = Boolean(collapsed[group.id]);
          return (
            <React.Fragment key={group.id}>
              <div
                className="ont-tree-item ont-tree-group-item"
                title={group.description}
                onClick={() => setCollapsed({ ...collapsed, [group.id]: !isCollapsed })}
              >
                {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                <strong>{group.label}</strong>
                <span className="cnt">{members.length}</span>
              </div>
              {!isCollapsed &&
                members.map((id) => {
                  const obj = OBJECTS[id]!;
                  return (
                    <div
                      key={id}
                      className={`ont-tree-item ont-tree-leaf${selectedObjectId === id ? ' sel' : ''}`}
                      onClick={() => studioStore.set({ selectedObjectId: id, view: 'canvas' })}
                    >
                      {obj.cn} <span className="en">{obj.en}</span>
                      {obj.badge === 'inferred' && <span className="ont-badge inferred">推断</span>}
                    </div>
                  );
                })}
            </React.Fragment>
          );
        })}
        {STATIC_GROUPS.map((group) => (
          <React.Fragment key={group.title}>
            <div className="ont-tree-group">
              {group.title} <span>{group.count}</span>
            </div>
            {group.items.map(([name, tag]) => (
              <div key={name} className="ont-tree-item">
                {name}
                {tag &&
                  (isRisk(tag) ? (
                    <span className={`ont-risk ${tag}`}>{tag}</span>
                  ) : (
                    <span className="cnt">{tag}</span>
                  ))}
              </div>
            ))}
          </React.Fragment>
        ))}
      </div>
      <div className="ont-side-footer">
        <span>
          <span className="ont-dot err" />2 错误
        </span>
        <span>
          <span className="ont-dot warn" />3 警告
        </span>
        <span>
          <span className="ont-dot info" />1 提示
        </span>
        <button className="ont-fix-btn">一键修复</button>
      </div>
    </div>
  );
}
