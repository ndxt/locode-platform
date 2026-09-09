import React from 'react';
import { useStudioState, type StudioView } from '../store';
import { studioStore } from '../store';
import { OntologyCanvasView } from './OntologyCanvasView';
import { DiagnosticsBar, LifecycleView, PolicyView, PreviewView, RuntimeView } from './SimpleViews';
import { ReverseModelingWizard } from './ReverseModelingWizard';

const VIEW_TABS: Array<[StudioView, string]> = [
  ['canvas', '本体画布'],
  ['lifecycle', '生命周期'],
  ['policy', '策略矩阵'],
  ['preview', '生成预览'],
  ['runtime', '运行探索'],
];

/**
 * Ontology Studio 主工作区（M0.1 原型）：五视图 + 需求文档抽屉 + 逆向建模向导 + 诊断栏。
 * Agent 编辑入口复用 IDE 全局 Agent 面板（editor-plugin-agent），本体插件向其暴露
 * ontology.* 命令/工具（M3），不在 Studio 内嵌独立聊天面板。
 * 需求文档/表结构不设阅读面板（ADR-8）：资料阅读通道面向 Agent；溯源信息在详情面板
 * "绑定与溯源"页签只读展示，跳转 IDE 现有页面。
 */
export function OntologyStudioApp() {
  const { view, wizardOpen } = useStudioState();
  return (
    <div className="ontology-studio">
      <div className="ont-tabs">
        {VIEW_TABS.map(([id, label]) => (
          <button
            key={id}
            className={`ont-tab${view === id ? ' active' : ''}`}
            onClick={() => studioStore.set({ view: id })}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="ont-views">
        {view === 'canvas' && <OntologyCanvasView />}
        {view === 'lifecycle' && <LifecycleView />}
        {view === 'policy' && <PolicyView />}
        {view === 'preview' && <PreviewView />}
        {view === 'runtime' && <RuntimeView />}
      </div>
      <DiagnosticsBar />
      {wizardOpen && <ReverseModelingWizard />}
    </div>
  );
}
