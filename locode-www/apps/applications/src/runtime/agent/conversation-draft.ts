import type { CapabilityStore } from './capability-store';

interface ConversationDraft {
  input: string;
  sessionId?: string;
  inputs: Map<string, string>;
}
// Unsent text and the selected session are scoped to the mounted application's login.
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
