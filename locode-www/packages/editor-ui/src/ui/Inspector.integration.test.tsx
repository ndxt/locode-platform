import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  collectPluginContributes,
  defineEditorPlugin,
  type InspectorTabContribution,
} from '@shenbi/editor-plugin-api';
import { Inspector } from './Inspector';

function collectTabsFromPlugins(
  firstTab: InspectorTabContribution,
  secondTab: InspectorTabContribution,
): InspectorTabContribution[] {
  return collectPluginContributes([
    defineEditorPlugin({
      id: 'plugin.first-inspector',
      name: 'First Inspector Plugin',
      contributes: { inspectorTabs: [firstTab] },
    }),
    defineEditorPlugin({
      id: 'plugin.second-inspector',
      name: 'Second Inspector Plugin',
      contributes: { inspectorTabs: [secondTab] },
    }),
  ]).inspectorTabs;
}

describe('Inspector plugin contribution integration', () => {
  it('keeps same-id tabs for different file types until the Inspector filters them', () => {
    const pageShouldRender = vi.fn(() => true);
    const apiShouldRender = vi.fn(() => true);
    const tabs = collectTabsFromPlugins(
      {
        id: 'file-settings',
        label: 'Page Settings',
        order: 10,
        fileTypes: ['page'],
        shouldRender: pageShouldRender,
        render: () => <div>Page Settings Panel</div>,
      },
      {
        id: 'file-settings',
        label: 'API Settings',
        order: 20,
        fileTypes: ['api'],
        shouldRender: apiShouldRender,
        render: () => <div>API Settings Panel</div>,
      },
    );

    const view = render(<Inspector activeFile={{ id: 'page-1', type: 'page' }} tabs={tabs} />);

    expect(screen.getByText('Page Settings Panel')).toBeInTheDocument();
    expect(screen.getAllByText('Page Settings')).toHaveLength(1);
    expect(screen.queryByText('API Settings')).toBeNull();
    expect(pageShouldRender).toHaveBeenCalled();
    expect(apiShouldRender).not.toHaveBeenCalled();
    const pageAvailabilityChecks = pageShouldRender.mock.calls.length;

    view.rerender(<Inspector activeFile={{ id: 'api-1', type: 'api' }} tabs={tabs} />);

    expect(screen.getByText('API Settings Panel')).toBeInTheDocument();
    expect(screen.getAllByText('API Settings')).toHaveLength(1);
    expect(screen.queryByText('Page Settings')).toBeNull();
    expect(apiShouldRender).toHaveBeenCalled();
    expect(pageShouldRender).toHaveBeenCalledTimes(pageAvailabilityChecks);
  });

  it('restores the earlier same-id tab when the later tab no longer matches shouldRender', () => {
    const tabs = collectTabsFromPlugins(
      {
        id: 'node-settings',
        label: 'Default Node Settings',
        order: 10,
        render: () => <div>Default Node Settings Panel</div>,
      },
      {
        id: 'node-settings',
        label: 'Input Settings',
        order: 20,
        shouldRender: (context) => context.selection.selectedNode?.component === 'Input',
        render: () => <div>Input Settings Panel</div>,
      },
    );

    const view = render(
      <Inspector tabs={tabs} selectedNode={{ id: 'node-1', component: 'Input', props: {} }} />,
    );

    expect(screen.getByText('Input Settings Panel')).toBeInTheDocument();
    expect(screen.queryByText('Default Node Settings')).toBeNull();

    view.rerender(
      <Inspector tabs={tabs} selectedNode={{ id: 'node-1', component: 'Button', props: {} }} />,
    );

    expect(screen.getByText('Default Node Settings Panel')).toBeInTheDocument();
    expect(screen.getAllByText('Default Node Settings')).toHaveLength(1);
    expect(screen.queryByText('Input Settings')).toBeNull();
  });

  it('renders only the last available same-id tab when both contributions match', () => {
    const tabs = collectTabsFromPlugins(
      {
        id: 'shared-settings',
        label: 'Base Settings',
        order: 10,
        fileTypes: ['page'],
        render: () => <div>Base Settings Panel</div>,
      },
      {
        id: 'shared-settings',
        label: 'Override Settings',
        order: 20,
        fileTypes: ['page'],
        render: () => <div>Override Settings Panel</div>,
      },
    );

    render(<Inspector activeFile={{ id: 'page-1', type: 'page' }} tabs={tabs} />);

    expect(screen.getAllByText('Override Settings')).toHaveLength(1);
    expect(screen.getByText('Override Settings Panel')).toBeInTheDocument();
    expect(screen.queryByText('Base Settings')).toBeNull();
    expect(screen.queryByText('Base Settings Panel')).toBeNull();
  });
});
