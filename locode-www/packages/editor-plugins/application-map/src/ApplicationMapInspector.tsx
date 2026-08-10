import React from 'react';
import {
  AlertTriangle,
  Bot,
  Braces,
  CheckCircle2,
  Copy,
  FileCode2,
  Link2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  cloneApplicationMapValue,
  diffApplicationMapGraphs,
  isApplicationMapDiffEmpty,
  type ApplicationMapFieldSpec,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import { useApplicationMapEditorSnapshot } from './store';

function nextId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function updateNode(
  node: ApplicationMapNode,
  patch: Partial<ApplicationMapNode>,
): ApplicationMapNode {
  return { ...node, ...patch };
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="application-map-inspector__section-title">{children}</h3>;
}

export function ApplicationMapInspector() {
  const snapshot = useApplicationMapEditorSnapshot();
  const graph = snapshot.graph;
  const controller = snapshot.controller;
  const node = graph?.nodes.find((item) => item.id === snapshot.selectedNodeId);

  if (!node || !controller) {
    return (
      <div className="application-map-inspector__empty">
        <FileCode2 size={28} />
        <strong>选择一个地图节点</strong>
        <span>在这里维护功能说明、字段、接口与验收要求。</span>
      </div>
    );
  }

  const patchNode = (updater: (draft: ApplicationMapNode) => void) => {
    controller.updateNode(node.id, (current) => {
      const draft = cloneApplicationMapValue(current);
      updater(draft);
      return draft;
    });
  };

  const patchField = (fieldId: string, patch: Partial<ApplicationMapFieldSpec>) => {
    patchNode((draft) => {
      draft.spec.fields = draft.spec.fields.map((field) =>
        field.id === fieldId ? { ...field, ...patch } : field,
      );
    });
  };

  const diagnostics = graph?.diagnostics.filter((item) => item.nodeId === node.id) ?? [];
  const baseline = snapshot.state?.baseline;
  const baselineDiff =
    baseline && graph ? diffApplicationMapGraphs(baseline.graph, graph) : undefined;
  const baselineNodeStatus = !baselineDiff
    ? '尚未确认基线'
    : baselineDiff.addedNodeIds.includes(node.id)
      ? '草稿新增'
      : baselineDiff.changedNodeIds.includes(node.id)
        ? '相对基线已修改'
        : '与基线一致';
  const changedNodeCount = baselineDiff
    ? baselineDiff.addedNodeIds.length +
      baselineDiff.removedNodeIds.length +
      baselineDiff.changedNodeIds.length
    : 0;
  const changedEdgeCount = baselineDiff
    ? baselineDiff.addedEdgeIds.length +
      baselineDiff.removedEdgeIds.length +
      baselineDiff.changedEdgeIds.length
    : 0;

  return (
    <section className="application-map-inspector">
      <header className="application-map-inspector__header">
        <div>
          <span>{node.kind === 'interaction' ? node.interactionKind : node.kind}</span>
          <strong>{node.title}</strong>
        </div>
        <button
          type="button"
          title="AI 补全当前节点"
          onClick={() => void controller.askAi('selection')}
        >
          <Bot size={15} /> AI 补全
        </button>
      </header>

      <div className="application-map-inspector__scroll">
        <SectionHeading>基本信息</SectionHeading>
        <label className="application-map-field">
          <span>标题</span>
          <input
            key={`${node.id}:title:${node.title}`}
            defaultValue={node.title}
            onBlur={(event) => {
              const value = event.target.value.trim();
              if (value && value !== node.title) {
                controller.updateNode(node.id, (current) => updateNode(current, { title: value }));
              }
            }}
          />
        </label>
        <label className="application-map-field">
          <span>功能说明（Markdown）</span>
          <textarea
            key={`${node.id}:summary:${node.spec.summaryMarkdown}`}
            rows={5}
            defaultValue={node.spec.summaryMarkdown}
            placeholder="这个页面或功能解决什么业务问题？"
            onBlur={(event) => {
              const value = event.target.value;
              if (value !== node.spec.summaryMarkdown) {
                patchNode((draft) => {
                  draft.spec.summaryMarkdown = value;
                });
              }
            }}
          />
        </label>
        <label className="application-map-field">
          <span>实现说明（Markdown）</span>
          <textarea
            key={`${node.id}:implementation:${node.spec.implementationMarkdown}`}
            rows={5}
            defaultValue={node.spec.implementationMarkdown}
            placeholder="组件结构、数据流、权限、边界情况和实现原理"
            onBlur={(event) => {
              const value = event.target.value;
              if (value !== node.spec.implementationMarkdown) {
                patchNode((draft) => {
                  draft.spec.implementationMarkdown = value;
                });
              }
            }}
          />
        </label>

        <div className="application-map-inspector__section-row">
          <SectionHeading>字段列表</SectionHeading>
          <button
            type="button"
            onClick={() =>
              patchNode((draft) => {
                draft.spec.fields.push({ id: nextId('field'), name: 'field', label: '新字段' });
              })
            }
          >
            <Plus size={13} /> 添加
          </button>
        </div>
        <div className="application-map-fields">
          {node.spec.fields.map((field) => (
            <div key={field.id} className="application-map-fields__item">
              <div>
                <input
                  aria-label="字段名称"
                  value={field.name}
                  onChange={(event) => patchField(field.id, { name: event.target.value })}
                  placeholder="字段名"
                />
                <input
                  aria-label="字段标题"
                  value={field.label ?? ''}
                  onChange={(event) => patchField(field.id, { label: event.target.value })}
                  placeholder="显示名"
                />
              </div>
              <div>
                <input
                  aria-label="字段类型"
                  value={field.type ?? ''}
                  onChange={(event) => patchField(field.id, { type: event.target.value })}
                  placeholder="类型"
                />
                <label className="application-map-check">
                  <input
                    type="checkbox"
                    checked={field.required ?? false}
                    onChange={(event) => patchField(field.id, { required: event.target.checked })}
                  />
                  必填
                </label>
                <button
                  type="button"
                  title="删除字段"
                  onClick={() =>
                    patchNode((draft) => {
                      draft.spec.fields = draft.spec.fields.filter((item) => item.id !== field.id);
                    })
                  }
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <textarea
                rows={2}
                value={field.description ?? ''}
                onChange={(event) => patchField(field.id, { description: event.target.value })}
                placeholder="字段含义、格式、枚举或校验规则"
              />
            </div>
          ))}
          {node.spec.fields.length === 0 ? <p>扫描或人工添加页面核心字段。</p> : null}
        </div>

        <SectionHeading>接口约束</SectionHeading>
        <div className="application-map-api-editor">
          <label className="application-map-field">
            <span>方法</span>
            <input
              value={node.spec.api?.method ?? ''}
              placeholder="GET / POST"
              onChange={(event) =>
                patchNode((draft) => {
                  draft.spec.api = { ...draft.spec.api, method: event.target.value };
                })
              }
            />
          </label>
          <label className="application-map-field application-map-field--grow">
            <span>路径</span>
            <input
              value={node.spec.api?.path ?? ''}
              placeholder="/app/example/list"
              onChange={(event) =>
                patchNode((draft) => {
                  draft.spec.api = { ...draft.spec.api, path: event.target.value };
                })
              }
            />
          </label>
        </div>
        <label className="application-map-field">
          <span>请求说明</span>
          <textarea
            rows={3}
            value={node.spec.api?.requestSummary ?? ''}
            onChange={(event) =>
              patchNode((draft) => {
                draft.spec.api = { ...draft.spec.api, requestSummary: event.target.value };
              })
            }
          />
        </label>
        <label className="application-map-field">
          <span>响应说明</span>
          <textarea
            rows={3}
            value={node.spec.api?.responseSummary ?? ''}
            onChange={(event) =>
              patchNode((draft) => {
                draft.spec.api = { ...draft.spec.api, responseSummary: event.target.value };
              })
            }
          />
        </label>

        <div className="application-map-inspector__section-row">
          <SectionHeading>验收要点</SectionHeading>
          <button
            type="button"
            onClick={() =>
              patchNode((draft) => {
                draft.spec.acceptanceCriteria.push({
                  id: nextId('acceptance'),
                  text: '新增验收要点',
                });
              })
            }
          >
            <Plus size={13} /> 添加
          </button>
        </div>
        <div className="application-map-criteria">
          {node.spec.acceptanceCriteria.map((criterion) => (
            <div key={criterion.id}>
              <input
                value={criterion.text}
                onChange={(event) =>
                  patchNode((draft) => {
                    draft.spec.acceptanceCriteria = draft.spec.acceptanceCriteria.map((item) =>
                      item.id === criterion.id ? { ...item, text: event.target.value } : item,
                    );
                  })
                }
              />
              <button
                type="button"
                title="删除验收要点"
                onClick={() =>
                  patchNode((draft) => {
                    draft.spec.acceptanceCriteria = draft.spec.acceptanceCriteria.filter(
                      (item) => item.id !== criterion.id,
                    );
                  })
                }
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          {node.spec.acceptanceCriteria.length === 0 ? <p>尚未定义验收要点。</p> : null}
        </div>

        <SectionHeading>现实绑定与扫描事实</SectionHeading>
        <dl className="application-map-observed">
          <div>
            <dt>
              <Link2 size={13} /> 来源
            </dt>
            <dd>{node.binding?.path ?? node.binding?.refId ?? '未绑定，属于规划节点'}</dd>
          </div>
          <div>
            <dt>
              <Braces size={13} /> 指纹
            </dt>
            <dd title={node.observed?.fingerprint}>{node.observed?.fingerprint ?? '尚未扫描'}</dd>
          </div>
          <div>
            <dt>同步状态</dt>
            <dd>{node.syncStatus}</dd>
          </div>
        </dl>

        {node.observed && ['unreviewed', 'drift'].includes(node.syncStatus) ? (
          <div className="application-map-inspector__danger-actions">
            <button type="button" onClick={() => controller.acceptObservedNode(node.id)}>
              <CheckCircle2 size={14} /> 接受本次扫描事实
            </button>
          </div>
        ) : null}

        {diagnostics.length > 0 ? (
          <div className="application-map-node-diagnostics">
            {diagnostics.map((diagnostic) => (
              <div key={diagnostic.id}>
                <AlertTriangle size={14} />
                <span>{diagnostic.message}</span>
              </div>
            ))}
          </div>
        ) : null}

        <SectionHeading>基线差异</SectionHeading>
        {baseline && baselineDiff ? (
          <div
            className={`application-map-baseline-diff ${
              isApplicationMapDiffEmpty(baselineDiff) ? 'is-clean' : 'has-changes'
            }`}
          >
            <div>
              <span>最近基线</span>
              <strong>v{baseline.version}</strong>
            </div>
            <div>
              <span>当前节点</span>
              <strong>{baselineNodeStatus}</strong>
            </div>
            <div>
              <span>全图变化</span>
              <strong>
                {changedNodeCount} 个节点 · {changedEdgeCount} 条关系
              </strong>
            </div>
          </div>
        ) : (
          <div className="application-map-baseline-diff application-map-baseline-diff--empty">
            尚未确认基线；当前草稿不会约束后续页面、菜单与接口生成。
          </div>
        )}

        <div className="application-map-inspector__danger-actions">
          <button type="button" onClick={() => controller.duplicateNode(node.id)}>
            <Copy size={14} /> 复制节点
          </button>
          <button type="button" onClick={() => controller.deleteNode(node.id)}>
            <Trash2 size={14} /> {node.observed ? '忽略来源并移除' : '删除节点'}
          </button>
        </div>
      </div>
    </section>
  );
}
