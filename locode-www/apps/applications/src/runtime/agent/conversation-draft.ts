import type { CapabilityStore } from './capability-store';

interface ConversationDraft {
  input: string;
  sessionId?: string;
  inputs: Map<string, string>;
}
// Only unsent text and a session pointer live here; committed messages are restored from Java.
const drafts = new WeakMap<CapabilityStore, Map<string, ConversationDraft>>();
export function getConversationDraft(
  scope: CapabilityStore | undefined,
  key: string,
): ConversationDraft | undefined {
  if (!scope) return undefined;
  let entries = drafts.get(scope);
  if (!entries) {
    entries = new Map();
    drafts.set(scope, entries);
  }
  let draft = entries.get(key);
  if (!draft) {
    draft = { input: '', inputs: new Map() };
    entries.set(key, draft);
  }
  return draft;
}
