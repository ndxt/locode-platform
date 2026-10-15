import { describe, expect, it, vi } from 'vitest';
import { restoreSession } from './session-restore';

const credential = {
  userCode: 'user-1',
  accessToken: 'old-token',
  loginSource: 'mobile-shell',
};

describe('restoreSession', () => {
  it('keeps a live session token', async () => {
    const currentUser = vi.fn(async () => undefined);
    const autoLogin = vi.fn();
    await expect(
      restoreSession({
        sessionToken: 'live-token',
        credential,
        currentUser,
        autoLogin,
      }),
    ).resolves.toEqual({ token: 'live-token', credential });
    expect(autoLogin).not.toHaveBeenCalled();
  });

  it('exchanges a stored credential after the session expires', async () => {
    const currentUser = vi.fn(async () => {
      throw { authRequired: true };
    });
    const autoLogin = vi.fn(async () => ({ token: 'new-token', userCode: 'user-1' }));
    await expect(
      restoreSession({
        sessionToken: 'expired-token',
        credential,
        currentUser,
        autoLogin,
      }),
    ).resolves.toEqual({
      token: 'new-token',
      credential: { ...credential, accessToken: 'new-token' },
    });
  });

  it('returns nothing when automatic login is rejected', async () => {
    await expect(
      restoreSession({
        credential,
        currentUser: vi.fn(),
        autoLogin: vi.fn(async () => {
          throw new Error('rejected');
        }),
      }),
    ).resolves.toBeUndefined();
  });
});
