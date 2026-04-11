import type { ChatMessageInput } from '@shenbi/ai-contracts';
import { isAgentConversationMessage, type AgentDisplayMessage } from './types';

export class Conversation {
  private readonly messages: ChatMessageInput[];

  constructor(systemPrompt: string, history: AgentDisplayMessage[] = []) {
    this.messages = [{ role: 'system', content: systemPrompt }];
    for (const message of history) {
      if (isAgentConversationMessage(message) && message.content.trim().length > 0) {
        const content =
          message.kind === 'user_text'
            ? (message.requestContent ?? message.content)
            : message.content;
        if (!content.trim()) {
          continue;
        }
        this.messages.push({
          role: message.role,
          content,
        });
      }
    }
  }

  addUserMessage(content: string) {
    this.messages.push({ role: 'user', content });
  }

  replaceLastUserMessage(content: string) {
    for (let index = this.messages.length - 1; index >= 0; index -= 1) {
      if (this.messages[index]?.role === 'user') {
        this.messages[index] = {
          role: 'user',
          content,
        };
        return;
      }
    }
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
