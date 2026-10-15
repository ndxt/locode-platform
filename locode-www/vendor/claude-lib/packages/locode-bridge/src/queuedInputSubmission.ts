import type {
  AgentSession,
  QueuedUserInput,
  RuntimeAttachment,
} from '@local/claude-code-agent-runtime/browser';

/** Keeps the same durable ID on a failed acknowledgement; never starts a run. */
export class QueuedInputSubmission {
  private draft?: {
    id: string;
    sessionId: string;
    engineId: 'claude' | 'pi';
    revision: number;
    text: string;
    attachments: RuntimeAttachment[];
    createdAt: number;
  };
  private busy = false;
  private unconfirmed = false;

  constructor(private readonly createId = () => `locode-user-input-${crypto.randomUUID()}`) {}

  hasUnconfirmedInput(input: {
    session: Pick<AgentSession, 'id'>;
    engineId: 'claude' | 'pi';
    revision: number;
    text: string;
    attachments: RuntimeAttachment[];
  }): boolean {
    const draft = this.draft;
    return Boolean(
      this.unconfirmed &&
      draft &&
      draft.sessionId === input.session.id &&
      draft.engineId === input.engineId &&
      draft.revision === input.revision &&
      draft.text === input.text &&
      sameAttachmentReferences(draft.attachments, input.attachments),
    );
  }

  async submit(input: {
    session: Pick<AgentSession, 'id' | 'enqueueUserInput'>;
    engineId: 'claude' | 'pi';
    revision: number;
    text: string;
    attachments: RuntimeAttachment[];
  }): Promise<QueuedUserInput> {
    if (this.busy) throw new Error('A supplementary message is already being saved.');
    const previous = this.draft;
    if (
      !previous ||
      previous.sessionId !== input.session.id ||
      previous.engineId !== input.engineId ||
      previous.revision !== input.revision ||
      previous.text !== input.text ||
      !sameAttachmentReferences(previous.attachments, input.attachments)
    )
      this.draft = {
        id: this.createId(),
        sessionId: input.session.id,
        engineId: input.engineId,
        revision: input.revision,
        text: input.text,
        attachments: [...input.attachments],
        createdAt: Date.now(),
      };
    const draft = this.draft!;
    this.busy = true;
    this.unconfirmed = true;
    try {
      const receipt = await input.session.enqueueUserInput({
        clientMessageId: draft.id,
        text: draft.text,
        attachments: draft.attachments,
        createdAt: draft.createdAt,
        metadata: { source: 'locode' },
      });
      if (
        receipt.id !== draft.id ||
        receipt.sessionId !== draft.sessionId ||
        receipt.engineId !== input.engineId ||
        receipt.message.role !== 'user'
      )
        throw new Error('Supplementary message receipt does not match the original session.');
      this.unconfirmed = false;
      return receipt;
    } finally {
      this.busy = false;
    }
  }
}

export function sameAttachmentReferences(a: RuntimeAttachment[], b: RuntimeAttachment[]) {
  return a.length === b.length && a.every((entry, index) => entry === b[index]);
}

export function mergeQueuedUserInputs(
  previous: QueuedUserInput[],
  incoming: QueuedUserInput[],
): QueuedUserInput[] {
  const entries = new Map(previous.map((entry) => [entry.id, entry]));
  for (const entry of incoming) {
    if (entries.get(entry.id)?.status === 'applied' && entry.status === 'queued') continue;
    entries.set(entry.id, entry);
  }
  return [...entries.values()];
}
