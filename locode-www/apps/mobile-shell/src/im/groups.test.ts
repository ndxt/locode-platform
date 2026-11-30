import { describe, expect, it, vi } from 'vitest';
import { inviteToGroup } from './groups';

describe('group creation and invitation recovery', () => {
  it('creates a group with its initial members in one request', async () => {
    const api = {
      createGroup: vi.fn(async () => ({ groupId: 'created' })),
      listGroupMembers: vi.fn(),
      addGroupMember: vi.fn(),
    };
    const onCreated = vi.fn();
    await expect(
      inviteToGroup(api, {
        topUnit: 'tenant',
        name: 'Team',
        selected: ['a', 'b', 'a'],
        onCreated,
      }),
    ).resolves.toEqual({ groupId: 'created', failed: [] });
    expect(api.createGroup).toHaveBeenCalledExactlyOnceWith({
      topUnit: 'tenant',
      groupName: 'Team',
      userCodes: ['a', 'b'],
    });
    expect(onCreated).toHaveBeenCalledWith('created');
    expect(api.listGroupMembers).not.toHaveBeenCalled();
    expect(api.addGroupMember).not.toHaveBeenCalled();
  });

  it('retries only remaining invitations to an existing group', async () => {
    const joined = [{ userCode: 'me' }];
    let fail = true;
    const api = {
      createGroup: vi.fn(),
      listGroupMembers: vi.fn(async () => [...joined]),
      addGroupMember: vi.fn(async (_id: string, code: string) => {
        if (code === 'b' && fail) throw new Error('temporary failure');
        joined.push({ userCode: code });
        return { userCode: code };
      }),
    };
    const input = {
      groupId: 'existing',
      topUnit: 'tenant',
      name: 'Team',
      selected: ['a', 'b'],
      onCreated: vi.fn(),
    };
    await expect(inviteToGroup(api, input)).resolves.toEqual({
      groupId: 'existing',
      failed: ['b'],
    });
    fail = false;
    await expect(inviteToGroup(api, input)).resolves.toEqual({ groupId: 'existing', failed: [] });
    expect(api.createGroup).not.toHaveBeenCalled();
    expect(api.addGroupMember.mock.calls.map((call) => call[1])).toEqual(['a', 'b', 'b']);
  });
});
