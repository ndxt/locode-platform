import { describe, expect, it } from 'vitest';
import { changedWorkspaceAuthIdentity } from './auth-identity';

const anonymous = (accessToken: string) => JSON.stringify({ accessToken });
const signedIn = (userCode: string, accessToken?: string) =>
  JSON.stringify({ user: { userCode }, ...(accessToken ? { accessToken } : {}) });

describe('changedWorkspaceAuthIdentity', () => {
  it.each([
    ['creation', null, anonymous('captcha-session')],
    ['removal', anonymous('captcha-session'), null],
    ['rotation', anonymous('first-session'), anonymous('next-session')],
  ])('ignores anonymous session token %s', (_change, before, after) => {
    expect(changedWorkspaceAuthIdentity(before, after)).toBe(false);
  });

  it.each([
    ['sign-in', anonymous('captcha-session'), signedIn('user-a', 'authenticated-session')],
    ['sign-out', signedIn('user-a', 'authenticated-session'), anonymous('captcha-session')],
    ['cache removal', signedIn('user-a', 'authenticated-session'), null],
    ['account switch', signedIn('user-a', 'first-session'), signedIn('user-b', 'next-session')],
    ['token removal', signedIn('user-a', 'authenticated-session'), signedIn('user-a')],
    ['token restoration', signedIn('user-a'), signedIn('user-a', 'authenticated-session')],
  ])('detects known account %s', (_change, before, after) => {
    expect(changedWorkspaceAuthIdentity(before, after)).toBe(true);
  });

  it('keeps the same account during token renewal and profile updates', () => {
    const before = signedIn('user-a', 'first-session');
    const after = JSON.stringify({
      user: { userCode: 'user-a', displayName: 'Updated name' },
      accessToken: 'next-session',
      loginInfo: { topUnit: 'another-tenant' },
    });

    expect(changedWorkspaceAuthIdentity(before, after)).toBe(false);
  });

  it('recognizes a known account stored in loginInfo', () => {
    const before = JSON.stringify({
      loginInfo: { userCode: 'user-a' },
      accessToken: 'first-session',
    });
    const after = signedIn('user-a', 'next-session');

    expect(changedWorkspaceAuthIdentity(null, before)).toBe(true);
    expect(changedWorkspaceAuthIdentity(before, after)).toBe(false);
    expect(changedWorkspaceAuthIdentity(before, signedIn('user-b', 'next-session'))).toBe(true);
  });
});
