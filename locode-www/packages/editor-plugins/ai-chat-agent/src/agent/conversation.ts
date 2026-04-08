import type { ChatMessageInput } from '@shenbi/ai-contracts';
import type { AgentDisplayMessage } from './types';

export class Conversation {
  private readonly messages: ChatMessageInput[];

  constructor(systemPrompt: string, history: AgentDisplayMessage[] = []) {
    this.messages = [{ role: 'system', content: systemPrompt }];
    for (const message of history) {
      if (message.role === 'user' || message.role === 'assistant') {
        this.messages.push({
          role: message.role,
          content: message.content,
        });
      }
    }
  }

  addUserMessage(content: string) {
    this.messages.push({ role: 'user', content });
  }

  addAssistantMessage(content: string) {
    this.messages.push({ role: 'assistant', content });
  }

  addToolObservation(toolName: string, summary: string, output: unknown) {
    this.messages.push({
      role: 'user',
      content: [
        `Tool "${toolName}" finished.`,
        `Summary: ${summary}`,
        'Result JSON:',
        JSON.stringify(output, null, 2),
        'Continue. Either call exactly one next tool or answer the user directly.',
      ].join('\n'),
    });
  }

  toChatMessages(): ChatMessageInput[] {
    return [...this.messages];
  }
}
