import React, { useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  BADGE_TEXT,
  CANVAS_EDGES,
  GROUPS,
  OBJECTS,
  type BadgeKind,
  type OntologyObjectMock,
} from '../data/mockData';
import { studioStore, useStudioState } from '../store';

type OntologyNodeData = {
  cn: string;
  en: string;
  keyMeta: string;
  badge: BadgeKind;
  selected: boolean;
};

function OntologyNode({ data }: NodeProps<Node<OntologyNodeData>>) {
  return (
    <div className={`ont-node${data.selected ? ' sel' : ''}`}>
      <span className={`ont-badge ${data.badge}`}>{BADGE_TEXT[data.badge]}</span>
      <div className="ont-node-head">
        {data.cn} <span className="en">{data.en}</span>
      </div>
      <div className="ont-node-meta">{data.keyMeta}</div>
    </div>
  );
}

const nodeTypes = { ontology: OntologyNode };

type DetailTab = 'props' | 'actions' | 'links' | 'source';

const DETAIL_TABS: Array<[DetailTab, string]> = [
  ['props', '属性'],
  ['actions', '动作'],
  ['links', '关系'],
  ['source', '绑定与溯源'],
];

function DetailPanel({ obj }: { obj: OntologyObjectMock }) {
  const [tab, setTab] = useState<DetailTab>('props');
  return (
    <div className="ont-detail">
      <div className="ont-detail-head">
        <h3>
          {obj.cn} <span style={{ color: 'var(--ont-muted)', fontWeight: 400 }}>{obj.en}</span>
          <span className={`ont-badge ${obj.badge}`}>{BADGE_TEXT[obj.badge]}</span>
        </h3>
      </div>
      <div className="ont-dtabs">
        {DETAIL_TABS.map(([id, label]) => (
          <button
            key={id}
            className={`ont-dtab${tab === id ? ' active' : ''}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="ont-detail-body">
        {tab === 'props' && (
          <>
            <table className="ont-ptable">
              <tbody>
                <tr>
                  <th>属性</th>
                  <th>值类型</th>
                  <th>来源绑定</th>
                  <th>状态</th>
                </tr>
                {obj.props.map(([name, valueType, source, status]) => (
                  <tr key={name}>
                    <td>{name}</td>
                    <td>{valueType}</td>
                    <td className="ont-mono">{source}</td>
                    <td>
                      <span className={`ont-badge ${status}`}>{BADGE_TEXT[status]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="ont-hint">派生属性由 Function 计算，不落库（ADR-2）。</p>
          </>
        )}
        {tab === 'actions' &&
          (obj.actions.length === 0 ? (
            <p className="ont-hint">暂无动作。可从已发布 DDE API 生成候选动作，或在动作设计器中新建。</p>
          ) : (
            <>
              {obj.actions.map(([name, risk, impl]) => (
                <div key={name}>
                  <div className="ont-action-row">
                    <span className="name">{name}</span>
                    <span className={`ont-risk ${risk}`}>{risk}</span>
                  </div>
                  <div className="ont-action-impl">实现：{impl}</div>
                </div>
              ))}
              <p className="ont-hint">风险等级显式声明，决定确认方式（m0 权限矩阵 §2）。</p>
            </>
          ))}
        {tab === 'links' &&
          (obj.links.length === 0 ? (
            <p className="ont-hint">暂无关系。</p>
          ) : (
            obj.links.map(([label, target, cardinality, source]) => (
              <div key={label}>
                <div className="ont-action-row">
                  <span className="name">
                    {label} → {target}
                  </span>
                  <span className="ont-risk read">{cardinality}</span>
                </div>
                <div className="ont-action-impl">来源：{source}</div>
              </div>
            ))
          ))}
        {tab === 'source' && (
          <>
            {obj.source.map(([label, value, note]) => (
              <div key={label}>
                <div className="ont-kv">
                  <span className="k">{label}</span>
                  <span className="ont-mono">{value}</span>
                </div>
                <div className="ont-kv-note">{note}</div>
              </div>
            ))}
            <p className="ont-hint">任何语义元素可跳转来源工件；漂移只诊断不自动改（ADR-3）。</p>
          </>
        )}
      </div>
    </div>
  );
}

/** 本体画布视图：React Flow 对象/关系图 + 右侧对象详情面板。 */
export function OntologyCanvasView() {
  const { selectedObjectId } = useStudioState();
  const [groupFilter, setGroupFilter] = useState<string>('all');

  const nodes = useMemo<Array<Node<OntologyNodeData>>>(
    () =>
      Object.values(OBJECTS)
        .filter((obj) => groupFilter === 'all' || obj.group === groupFilter)
        .map((obj) => ({
          id: obj.id,
          type: 'ontology',
          position: obj.position,
          draggable: true,
          data: {
            cn: obj.cn,
            en: obj.en,
            keyMeta: obj.keyMeta,
            badge: obj.badge,
            selected: obj.id === selectedObjectId,
          },
        })),
    [selectedObjectId, groupFilter],
  );

  const edges = useMemo<Array<Edge>>(
    () =>
      CANVAS_EDGES.filter((edge) => {
        if (groupFilter === 'all') return true;
        const source = OBJECTS[edge.source];
        const target = OBJECTS[edge.target];
        return source?.group === groupFilter && target?.group === groupFilter;
      }).map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        label: edge.label,
        labelStyle: { fontSize: 11, fill: '#64748b' },
        style: { stroke: '#94a3b8', strokeWidth: 1.5 },
        markerEnd: { type: MarkerType.ArrowClosed, color: '#94a3b8' },
      })),
    [groupFilter],
  );

  const selected = OBJECTS[selectedObjectId] ?? OBJECTS.order!;

  return (
    <div className="ont-canvas-view">
      <div className="ont-flow-wrap">
        <div className="ont-canvas-toolbar">
          <button
            className={`ont-chip${groupFilter === 'all' ? ' active' : ''}`}
            onClick={() => setGroupFilter('all')}
          >
            全部
          </button>
          {GROUPS.map((group) => (
            <button
              key={group.id}
              className={`ont-chip${groupFilter === group.id ? ' active' : ''}`}
              title={group.description}
              onClick={() => setGroupFilter(group.id)}
            >
              {group.label}
            </button>
          ))}
        </div>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.25, maxZoom: 1.1 }}
          minZoom={0.4}
          maxZoom={1.6}
          nodesConnectable={false}
          onNodeClick={(_, node) => studioStore.set({ selectedObjectId: node.id })}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="#e2e8f0" />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
      <DetailPanel obj={selected} />
    </div>
  );
}
