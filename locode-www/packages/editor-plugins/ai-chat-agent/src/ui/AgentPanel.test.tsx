import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PluginContext, PluginPersistenceService } from '@shenbi/editor-plugin-api';
import { AgentPanel } from './AgentPanel';
import type { AgentChatClient } from '../agent/agent-loop';

function createPersistence(): PluginPersistenceService {
  const store = new Map<string, unknown>();
  return {
    getJSON: vi.fn(async (namespace: string, key: string) => {
      return store.get(`${namespace}:${key}`) as any;
    }),
    setJSON: vi.fn(async (namespace: string, key: string, value: unknown) => {
      store.set(`${namespace}:${key}`, value);
    }),
    remove: vi.fn(async (namespace: string, key: string) => {
      store.delete(`${namespace}:${key}`);
    }),
  };
}

describe('AgentPanel', () => {
  it('streams a response and persists session settings', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: [
            {
              id: 'demo-model',
              name: 'Demo Model',
              provider: 'demo',
            },
          ],
        }),
      })),
    );

    const persistence = createPersistence();
    const pluginContext = {
      persistence,
      filesystem: {
        createFile: vi.fn(),
        readFile: vi.fn(),
        writeFile: vi.fn(),
        queryFileOptions: vi.fn(() => []),
      },
    } satisfies PluginContext;
    const client: AgentChatClient = {
      chatStream: vi.fn(async function* () {
        yield { delta: 'Created `orders.page.json.txt`.' };
      }),
    };

    render(<AgentPanel pluginContext={pluginContext} client={client} />);

    await waitFor(() => {
      expect(screen.getByRole('combobox')).toHaveValue('demo-model');
    });

    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.change(screen.getByRole('textbox'), {
      target: { value: 'Create an orders page document' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => {
      expect(screen.getByText('Created `orders.page.json.txt`.')).toBeInTheDocument();
    });

    expect(persistence.setJSON).toHaveBeenCalled();
  });
});
