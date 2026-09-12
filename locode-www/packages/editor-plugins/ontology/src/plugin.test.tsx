import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createOntologyStudioPlugin } from './plugin';
import { OntologySidePanel } from './components/OntologySidePanel';
import { OntologyStudioApp } from './components/OntologyStudioApp';
import { studioStore } from './store';

afterEach(() => {
  cleanup();
  studioStore.set({ selectedObjectId: 'order', view: 'canvas', wizardOpen: false });
});

describe('ontology studio plugin', () => {
  it('edits model files without a separate navigation entry', () => {
    const plugin = createOntologyStudioPlugin();
    expect(plugin.contributes?.activityBarItems ?? []).toEqual([]);
    expect(plugin.contributes?.primaryPanels ?? []).toEqual([]);
    expect(plugin.contributes?.workbenchViews ?? []).toEqual([]);
    expect(plugin.contributes?.canvasRenderers?.[0]?.fileTypes).toEqual(['ontology']);
  });
});

describe('ontology studio app', () => {
  it('renders tabs and diagnostics bar without embedded requirement/agent panels', () => {
    render(<OntologyStudioApp />);
    expect(screen.getByText('本体画布')).toBeTruthy();
    expect(screen.getByText('策略矩阵')).toBeTruthy();
    expect(screen.getByText('ONT-REF-201')).toBeTruthy();
    // ADR-8：不内嵌需求文档/Agent 阅读或聊天面板
    expect(screen.queryByText('需求文档')).toBeNull();
    expect(screen.queryByText('Agent 助手')).toBeNull();
  });

  it('side panel groups objects and selection syncs to store', () => {
    render(<OntologySidePanel />);
    expect(screen.getByText('核心交易')).toBeTruthy();
    expect(screen.getByText('基础数据')).toBeTruthy();
    fireEvent.click(screen.getByText('审批申请'));
    expect(studioStore.getState().selectedObjectId).toBe('approval');
  });

  it('opens reverse modeling wizard from side panel', () => {
    render(
      <>
        <OntologySidePanel />
        <OntologyStudioApp />
      </>,
    );
    fireEvent.click(screen.getByText(/逆向建模/));
    expect(screen.getByText(/从库表生成本体草稿/)).toBeTruthy();
    expect(screen.getByText('键 CUSTOMER_NO')).toBeTruthy();
    fireEvent.click(screen.getByText('下一步：开始分析'));
    expect(screen.getByText('编译检查')).toBeTruthy();
  });
});
