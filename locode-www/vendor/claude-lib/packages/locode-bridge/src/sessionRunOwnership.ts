import type { AgentSession } from '@shenbi/agent-runtime';

const localOwners = new Set<string>();

/** Keep one active send per owned session, independently of plan files or metadata. */
export function withSessionRunOwnership(session: AgentSession, ownerScope: string): AgentSession {
  return new Proxy(session, {
    get(target, key) {
      if (key === 'send')
        return async function* (input: Parameters<AgentSession['send']>[0]) {
          const release = await trySessionRunLock(ownerScope, session.id);
          if (!release) throw new Error('This session is already running in another editor tab.');
          try {
            yield* target.send(input);
          } finally {
            await release();
          }
        };
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

/** Opening a second tab may read history but must not mark the live owner's work interrupted. */
export async function recoverIdleSession(
  ownerScope: string,
  sessionId: string,
  recover: () => Promise<void>,
) {
  const release = await trySessionRunLock(ownerScope, sessionId);
  if (!release) return;
  try {
    await recover();
  } finally {
    await release();
  }
}

async function trySessionRunLock(ownerScope: string, sessionId: string) {
  const name = `locode-session-run-${ownerScope}-${sessionId}`;
  if (typeof navigator !== 'undefined' && navigator.locks) {
    let grant!: (release?: () => Promise<void>) => void;
    let reject!: (error: unknown) => void;
    const acquired = new Promise<(() => Promise<void>) | undefined>((resolve, fail) => {
      grant = resolve;
      reject = fail;
    });
    const completed: Promise<unknown> = navigator.locks.request(
      name,
      { ifAvailable: true },
      async (lock) => {
        if (!lock) {
          grant();
          return;
        }
        await new Promise<void>((release) =>
          grant(async () => {
            release();
            await completed;
          }),
        );
      },
    );
    void completed.catch(reject);
    return acquired;
  }
  if (typeof window !== 'undefined')
    throw new Error('This browser cannot protect a session across tabs (Web Locks unavailable).');
  if (localOwners.has(name)) return undefined;
  localOwners.add(name);
  return () => {
    localOwners.delete(name);
  };
}
