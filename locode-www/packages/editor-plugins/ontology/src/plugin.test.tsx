import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createOntologyStudioPlugin, ONTOLOGY_STUDIO_PANEL_ID, ONTOLOGY_STUDIO_VIEW_ID } from './plugin';
import { OntologySidePanel } from './components/OntologySidePanel';
import { OntologyStudioApp } from './components/OntologyStudioApp';
import { studioStore } from './store';

afterEach(() => {
  cleanup();
  studioStore.set({ selectedObjectId: 'order', view: 'canvas', drawer: null, wizardOpen: false });
});

describe('ontology studio plugin', () => {
  it('registers activity item above sitemap (order 10 < 20) with panel and view', () => {
    const plugin = createOntologyStudioPlugin();
    const activity = plugin.contributes?.activityBarItems?.find(
      (item) => item.id === 'ontology-studio',
    );
    expect(activity?.order).toBe(10);
    expect(activity?.order).toBeLessThan(20);
    expect(activity?.target).toEqual({
      type: 'workbenchMode',
      modeId: 'ide',
      panelId: ONTOLOGY_STUDIO_PANEL_ID,
      viewId: ONTOLOGY_STUDIO_VIEW_ID,
      label: '本体设计',
    });
    expect(
      plugin.contributes?.primaryPanels?.some((item) => item.id === ONTOLOGY_STUDIO_PANEL_ID),
    ).toBe(true);
    expect(
      plugin.contributes?.workbenchViews?.some((item) => item.id === ONTOLOGY_STUDIO_VIEW_ID),
    ).toBe(true);
  });
});

describe('ontology studio app', () => {
  it('renders tabs, diagnostics bar and opens requirement drawer', () => {
    render(<OntologyStudioApp />);
    expect(screen.getByText('本体画布')).toBeTruthy();
    expect(screen.getByText('策略矩阵')).toBeTruthy();
    expect(screen.getByText('ONT-REF-201')).toBeTruthy();
    expect(screen.queryByText('Agent 助手')).toBeNull();
    fireEvent.click(screen.getByText('需求文档'));
    expect(screen.getByText(/订单中心负责客户下单/)).toBeTruthy();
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
