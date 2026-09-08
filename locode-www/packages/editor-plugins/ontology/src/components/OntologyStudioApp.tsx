import React from 'react';
import { FileText } from 'lucide-react';
import { studioStore, useStudioState, type StudioView } from '../store';
import { OntologyCanvasView } from './OntologyCanvasView';
import { DiagnosticsBar, LifecycleView, PolicyView, PreviewView, RuntimeView } from './SimpleViews';
import { RequirementDrawer } from './Drawers';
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
 */
export function OntologyStudioApp() {
  const { view, drawer, wizardOpen } = useStudioState();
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
        <div className="ont-tab-actions">
          <button
            className="ont-small-btn"
            onClick={() => studioStore.set({ drawer: drawer === 'req' ? null : 'req' })}
          >
            <FileText size={12} /> 需求文档
          </button>
        </div>
      </div>
      <div className="ont-views">
        {view === 'canvas' && <OntologyCanvasView />}
        {view === 'lifecycle' && <LifecycleView />}
        {view === 'policy' && <PolicyView />}
        {view === 'preview' && <PreviewView />}
        {view === 'runtime' && <RuntimeView />}
      </div>
      <DiagnosticsBar />
      {drawer === 'req' && <RequirementDrawer />}
      {wizardOpen && <ReverseModelingWizard />}
    </div>
  );
}
