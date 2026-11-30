import type { Api } from '@shenbi/im/api';
import { chatText } from './strings';

type InvitationApi = Pick<Api, 'createGroup' | 'listGroupMembers' | 'addGroupMember'>;
export async function inviteToGroup(
  api: InvitationApi,
  input: {
    groupId?: string;
    topUnit: string;
    name: string;
    selected: string[];
    onCreated: (groupId: string) => void;
  },
): Promise<{ groupId: string; failed: string[] }> {
  const groupId = input.groupId;
  const selected = [...new Set(input.selected)];
  if (!groupId) {
    const group = await api.createGroup({
      topUnit: input.topUnit,
      groupName: input.name.trim(),
      userCodes: selected,
    });
    if (!group.groupId) throw new Error(chatText('operationFailed'));
    input.onCreated(group.groupId);
    return { groupId: group.groupId, failed: [] };
  }
  const joined = new Set((await api.listGroupMembers(groupId)).map((member) => member.userCode));
  const pending = selected.filter((code) => !joined.has(code));
  // Ordinary group members may invite individually; the batch API requires an admin.
  const results = await Promise.allSettled(
    pending.map((code) => api.addGroupMember(groupId, code)),
  );
  return { groupId, failed: pending.filter((_, index) => results[index]?.status === 'rejected') };
}
