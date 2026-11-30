import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { FlowBusinessOptionsProvider, queryBusinessOptions } from './FlowBusinessField';
import { UnitSuggestField } from './FlowFields';
import { FlowRoleField } from './FlowRoleField';

vi.mock('@shenbi/formula-tools', () => ({
  FormulaDialog: ({ topUnit }: { topUnit?: string }) => <output>{topUnit}</output>,
}));

describe('workflow business resource identity', () => {
  it('passes the owning tenant to both the unit and permission formula editors', () => {
    const fields = (topUnit: string) => (
      <FlowBusinessOptionsProvider pluginContext={{ backend: { topUnit, request: vi.fn() } }}>
        <UnitSuggestField label="Unit" value="" options={[]} onChange={vi.fn()} />
        <FlowRoleField
          roleType="EN"
          roleCode=""
          powerExp=""
          fieldError={() => undefined}
          onChange={vi.fn()}
          onPowerExpChange={vi.fn()}
        />
      </FlowBusinessOptionsProvider>
    );
    const { rerender } = render(fields('tenant-a'));
    expect(screen.getAllByText('tenant-a')).toHaveLength(2);
    rerender(fields('tenant-b'));
    expect(screen.getAllByText('tenant-b')).toHaveLength(2);
  });

  it.each(['page', 'api', 'flow'] as const)(
    'uses artifact IDs for %s and omits unsynced nodes',
    (source) => {
      const context: PluginContext = {
        filesystem: {
          queryFileOptions: () => [
            { rawValue: 'node-1', remoteId: 'page.artifact', label: '已同步' },
            { rawValue: 'unsynced-node', label: '待同步' },
            { rawValue: 'same-id', remoteId: 'same-id', label: '兼容同值' },
          ],
        },
      };
      expect(queryBusinessOptions(context, source, undefined, undefined)).toEqual([
        { value: 'page.artifact', label: '已同步' },
        { value: 'same-id', label: '兼容同值' },
      ]);
      if (source === 'flow')
        expect(queryBusinessOptions(context, source, 'node-1', undefined)).toEqual([
          { value: 'same-id', label: '兼容同值' },
        ]);
    },
  );
});
