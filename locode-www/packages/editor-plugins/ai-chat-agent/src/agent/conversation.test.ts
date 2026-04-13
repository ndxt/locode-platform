import { describe, expect, it } from 'vitest';
import { Conversation } from './conversation';

describe('Conversation', () => {
  it('keeps prepared request content for attachment-only user history messages', () => {
    const conversation = new Conversation('You are helpful.', [
      {
        id: 'user-1',
        kind: 'user_text',
        role: 'user',
        content: '',
        requestContent:
          'Attached document excerpts:\n\n[Attached Document: brief.txt]\n第一行\n第二行',
        timestamp: 1,
      },
      {
        id: 'assistant-1',
        kind: 'assistant_text',
        role: 'assistant',
        content: '我已阅读附件。',
        timestamp: 2,
      },
    ]);

    expect(conversation.toChatMessages()).toEqual([
      { role: 'system', content: 'You are helpful.' },
      {
        role: 'user',
        content: 'Attached document excerpts:\n\n[Attached Document: brief.txt]\n第一行\n第二行',
      },
      { role: 'assistant', content: '我已阅读附件。' },
    ]);
  });
});
