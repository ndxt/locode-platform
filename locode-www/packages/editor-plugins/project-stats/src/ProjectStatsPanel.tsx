import React, { useEffect, useMemo, useRef } from 'react';
import { Button, Skeleton } from 'antd';
import { BarChart3, LayoutDashboard } from 'lucide-react';
import { getPluginCommandAccess, type SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { PROJECT_STATS_OVERVIEW_VIEW_ID } from './constants';
import { useProjectStatsStore, type ProjectStatsStore } from './stats-store';
import { formatBytes, formatCount } from './stats-format';

export interface ProjectStatsPanelProps {
  context: SidebarTabRenderContext;
  store: ProjectStatsStore;
}

export function ProjectStatsPanel({ context, store }: ProjectStatsPanelProps): React.ReactElement {
  const snapshot = useProjectStatsStore(store);
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  // PluginContext 引用随布局状态变化，openView effect 只允许执行一次（latest-ref + 守卫）。
  const openedDefaultRef = useRef(false);
  // 面板数据加载同样不依赖 context 引用（latest-ref 模式）。
  const pluginContextRef = useRef(context.environment.pluginContext);
  pluginContextRef.current = context.environment.pluginContext;

  const openOverview = () => {
    void commandAccess?.execute('workbench.openView', {
      viewId: PROJECT_STATS_OVERVIEW_VIEW_ID,
      label: '项目统计',
    });
  };

  useEffect(() => {
    const pluginContext = pluginContextRef.current;
    if (pluginContext) {
      void store.load(pluginContext);
    }
  }, [store]);

  // 首次打开项目（会话未恢复任何 tab）时默认打开统计页；
  // 有恢复 tab 时 restoreSnapshot 全量替换会把本 tab 顶掉，不会强制跳转。
  useEffect(() => {
    if (openedDefaultRef.current || !commandAccess?.canExecute()) {
      return;
    }
    openedDefaultRef.current = true;
    openOverview();
  }, [commandAccess]);

  const summary = snapshot.summary;
  const loading = snapshot.loading.basics && !summary;

  return (
    <div className="project-stats-sidebar">
      <div className="project-stats-sidebar__brand">
        <div className="project-stats-sidebar__brand-icon">
          <BarChart3 size={18} />
        </div>
        <div>
          <div className="project-stats-sidebar__brand-title">项目统计</div>
          <div className="project-stats-sidebar__brand-subtitle">项目概览与运行健康度</div>
        </div>
      </div>

      <Button
        type="primary"
        size="small"
        block
        icon={<LayoutDashboard size={14} />}
        onClick={openOverview}
      >
        打开完整统计
      </Button>

      <div className="project-stats-sidebar__metrics">
        {loading ? (
          <Skeleton active paragraph={{ rows: 2 }} />
        ) : (
          <>
            <div className="project-stats-sidebar__metric">
              <span className="project-stats-sidebar__metric-label">接口</span>
              <span className="project-stats-sidebar__metric-value">
                {formatCount(summary?.apiCount)}
                {snapshot.drafts.apiDrafts ? (
                  <em className="project-stats-sidebar__metric-sub">
                    +{formatCount(snapshot.drafts.apiDrafts)} 草稿
                  </em>
                ) : null}
              </span>
            </div>
            <div className="project-stats-sidebar__metric">
              <span className="project-stats-sidebar__metric-label">页面</span>
              <span className="project-stats-sidebar__metric-value">
                {formatCount(summary?.pageCount)}
                {snapshot.drafts.pageDrafts ? (
                  <em className="project-stats-sidebar__metric-sub">
                    +{formatCount(snapshot.drafts.pageDrafts)} 草稿
                  </em>
                ) : null}
              </span>
            </div>
            <div className="project-stats-sidebar__metric">
              <span className="project-stats-sidebar__metric-label">流程</span>
              <span className="project-stats-sidebar__metric-value">
                {formatCount(summary?.flowCount)}
              </span>
            </div>
            <div className="project-stats-sidebar__metric">
              <span className="project-stats-sidebar__metric-label">文件</span>
              <span className="project-stats-sidebar__metric-value">
                {formatCount(snapshot.files?.fileCount)}
                <em className="project-stats-sidebar__metric-sub">
                  {formatBytes(snapshot.files?.totalSize)}
                </em>
              </span>
            </div>
            <div className="project-stats-sidebar__metric">
              <span className="project-stats-sidebar__metric-label">开放任务</span>
              <span className="project-stats-sidebar__metric-value">
                {formatCount(snapshot.issues?.totals.openCount)}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
