import { describe, expect, it } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { queryBusinessOptions } from './FlowBusinessField';

describe('workflow business resource identity', () => {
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
