import { describe, expect, it } from 'vitest';
import { createRuntimeAccessHandledError, isRuntimeAccessHandledError } from './access-error';

describe('runtime/access-error', () => {
  it.each(['login', 'forbidden'] as const)(
    'marks handled %s failures with a friendly message',
    (kind) => {
      const error = createRuntimeAccessHandledError(kind, '友好的访问提示');
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toBe('友好的访问提示');
      expect(error.kind).toBe(kind);
      expect(error.accessScope).toBe('page');
      expect(isRuntimeAccessHandledError(error)).toBe(true);
    },
  );

  it('marks an operation without turning it into a page rejection', () => {
    const error = createRuntimeAccessHandledError('forbidden', '无操作权限', 'operation');
    expect(error.accessScope).toBe('operation');
    expect(isRuntimeAccessHandledError(error)).toBe(true);
  });

  it('recognizes the host marker across runtime realms without instanceof', () => {
    expect(
      isRuntimeAccessHandledError({
        runtimeAccessHandled: true,
        kind: 'forbidden',
        message: 'Denied',
      }),
    ).toBe(true);
  });

  it('does not classify unmarked HTTP or business errors', () => {
    for (const status of [400, 401, 403, 500]) {
      expect(isRuntimeAccessHandledError(Object.assign(new Error('no auth'), { status }))).toBe(
        false,
      );
    }
    expect(isRuntimeAccessHandledError(null)).toBe(false);
    expect(isRuntimeAccessHandledError({ runtimeAccessHandled: true, kind: 'validation' })).toBe(
      false,
    );
    expect(isRuntimeAccessHandledError({ runtimeAccessHandled: 'true', kind: 'forbidden' })).toBe(
      false,
    );
  });
});
