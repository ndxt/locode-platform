import { describe, expect, it } from 'vitest';
import { createAIChatAgentPlugin } from './plugin';

describe('createAIChatAgentPlugin', () => {
  it('registers the chat panel on the right and trace entry in the left activity bar', () => {
    const plugin = createAIChatAgentPlugin();

    expect(plugin.contributes?.auxiliaryPanels).toHaveLength(1);
    expect(plugin.contributes?.auxiliaryPanels?.[0]?.id).toBe('ai-chat-agent');

    expect(plugin.contributes?.activityBarItems).toHaveLength(1);
    expect(plugin.contributes?.activityBarItems?.[0]).toMatchObject({
      id: 'ai-chat-agent-trace-activity',
      label: 'Agent Trace',
      section: 'main',
      target: {
        type: 'panel',
        panelId: 'ai-chat-agent-trace',
      },
    });

    expect(plugin.contributes?.primaryPanels).toHaveLength(1);
    expect(plugin.contributes?.primaryPanels?.[0]).toMatchObject({
      id: 'ai-chat-agent-trace',
      label: 'Agent Trace',
    });
  });
});
