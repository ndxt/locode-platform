import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  loadLdapDirectories,
  loginWithAutoCredential,
  loginWithPassword,
  parseLdapDirectories,
} from './api';

describe('parseLdapDirectories', () => {
  it('keeps login-enabled LDAP directories and falls back to directoryId for name', () => {
    expect(
      parseLdapDirectories([
        {
          directoryId: 'L_1F9zPRQAKyMgmpH6W6ZA',
          directoryName: '先腾LDAP',
          directoryType: 'LDAP',
          canLogin: 'T',
        },
        {
          directoryId: 'dir-default-type',
          directoryName: '',
        },
        {
          directoryId: 'dir-disabled-bool',
          directoryName: 'Disabled Bool',
          canLogin: false,
        },
        {
          directoryId: 'dir-disabled-flag',
          directoryName: 'Disabled Flag',
          canLogin: 'F',
        },
        {
          directoryId: 'dir-cas',
          directoryName: 'CAS SSO',
          directoryType: 'CAS',
          canLogin: 'T',
        },
      ]),
    ).toEqual([
      {
        directoryId: 'L_1F9zPRQAKyMgmpH6W6ZA',
        directoryName: '先腾LDAP',
      },
      {
        directoryId: 'dir-default-type',
        directoryName: 'dir-default-type',
      },
    ]);
  });
});

describe('loginWithPassword and loadLdapDirectories', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('restores the mobile session using only its user code and credential', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ code: 0, data: { userCode: 'user-1' } }), {
            headers: { 'x-auth-token': 'restored' },
          }),
      );
    await loginWithAutoCredential('https://example.test/apis', {
      userCode: 'user-1',
      accessToken: 'saved',
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://example.test/apis/sys/auth/autoLogin',
      expect.objectContaining({
        body: JSON.stringify({ userCode: 'user-1', accessToken: 'saved' }),
      }),
    );
  });

  it('loads LDAP directories from /sys/user-directory/listCanLogin/LDAP', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          data: [
            {
              directoryId: 'L_1F9zPRQAKyMgmpH6W6ZA',
              directoryName: '先腾LDAP',
              directoryType: 'LDAP',
              canLogin: 'T',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(loadLdapDirectories('http://10.0.2.2:8080/apis')).resolves.toEqual([
      {
        directoryId: 'L_1F9zPRQAKyMgmpH6W6ZA',
        directoryName: '先腾LDAP',
      },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://10.0.2.2:8080/apis/sys/user-directory/listCanLogin/LDAP',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('returns an empty directory only when the server successfully returns no directories', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 0, data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(loadLdapDirectories('http://10.0.2.2:8080/apis')).resolves.toEqual([]);
  });

  it('reports a directory connection failure instead of treating it as an empty directory', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Network request failed'));
    await expect(loadLdapDirectories('http://10.0.2.2:8080/apis')).rejects.toMatchObject({
      display: { key: 'connectionFailed' },
    });
  });

  it('posts to /sys/ldap/login with directoryId when mode is ldap', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 0, data: { userCode: 'U_zk' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'x-auth-token': 'ldap-session-token' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 0,
            data: { userCode: 'U_zk', accessToken: 'ldap-session-token' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 0, data: { userCode: 'U_zk' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const result = await loginWithPassword(
      'http://10.0.2.2:8080/apis',
      {
        username: 'zk',
        password: 'secret',
        checkCode: 'slide-123',
        mode: 'ldap',
        directoryId: 'L_1F9zPRQAKyMgmpH6W6ZA',
      },
      'pre-slide-token',
    );

    expect(result).toEqual({
      token: 'ldap-session-token',
      userCode: 'U_zk',
      userName: 'U_zk',
      loginName: 'U_zk',
    });
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'http://10.0.2.2:8080/apis/sys/ldap/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          username: 'zk',
          password: 'secret',
          checkCode: 'slide-123',
          autoLogin: true,
          loginSource: 'mobile-shell',
          directoryId: 'L_1F9zPRQAKyMgmpH6W6ZA',
        }),
      }),
    );
  });
});
