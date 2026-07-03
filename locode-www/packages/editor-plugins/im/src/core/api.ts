import type {
  BackendRequest,
  Conversation,
  Group,
  GroupMember,
  Message,
  Member,
  PageQuery,
  PageResult,
} from '../types';
import { sortMessages } from './message-utils';

const GROUP_NOTICE_PREFIX = 'locode-project-im:';
const PROJECT_GROUP_CACHE_TTL_MS = 1500;
const projectGroupInflight = new Map<string, Promise<Group>>();
const projectGroupCache = new Map<string, { expiresAt: number; value: Group }>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function normalizeRows<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) {
    return payload as T[];
  }
  if (!isRecord(payload)) {
    return [];
  }
  const candidates = [payload.objList, payload.rows, payload.list, payload.records, payload.data];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate as T[];
    }
  }
  return [];
}

function normalizePageResult<T>(payload: unknown): PageResult<T> {
  return {
    objList: normalizeRows<T>(payload),
    ...(isRecord(payload) && isRecord(payload.pageDesc) ? { pageDesc: payload.pageDesc } : {}),
  };
}

export function buildProjectGroupNotice(applicationId: string): string {
  return `${GROUP_NOTICE_PREFIX}${applicationId}`;
}

export function buildProjectGroupName(input: {
  applicationId: string;
  projectName?: string | undefined;
}): string {
  const name = input.projectName?.trim();
  return name ? `${name} 项目群` : `项目群 ${input.applicationId}`;
}

function isProjectGroup(group: Group, applicationId: string, groupName: string): boolean {
  const notice = group.groupNotice?.trim();
  return notice === buildProjectGroupNotice(applicationId) || group.groupName === groupName;
}

function compactMemberCodes(members: Member[], currentUserCode?: string | undefined) {
  const memberCodes = new Set<string>();
  if (currentUserCode?.trim()) {
    memberCodes.add(currentUserCode.trim());
  }
  for (const member of members) {
    if (member.userCode?.trim()) {
      memberCodes.add(member.userCode.trim());
    }
  }
  return [...memberCodes];
}

function buildProjectGroupCacheKey(input: {
  applicationId: string;
  topUnit: string;
  projectName?: string | undefined;
  members: Member[];
  currentUserCode?: string | undefined;
}): string {
  const memberCodes = compactMemberCodes(input.members, input.currentUserCode).sort();
  return JSON.stringify({
    applicationId: input.applicationId.trim(),
    topUnit: input.topUnit.trim(),
    projectName: input.projectName?.trim() || '',
    memberCodes,
  });
}

export class Api {
  constructor(private readonly request: BackendRequest) {}

  async listChatMessages(otherUser: string, query: PageQuery = {}): Promise<Message[]> {
    const payload = await this.request<unknown>('/im/message/chat', {
      query: {
        otherUser,
        pageSize: query.pageSize ?? 50,
        currentPage: query.currentPage ?? 1,
      },
    });
    return sortMessages(normalizePageResult<Message>(payload).objList);
  }

  async listGroupMessages(groupId: string, query: PageQuery = {}): Promise<Message[]> {
    const payload = await this.request<unknown>(`/im/message/group/${encodeURIComponent(groupId)}`, {
      query: {
        pageSize: query.pageSize ?? 80,
        currentPage: query.currentPage ?? 1,
      },
    });
    return sortMessages(normalizePageResult<Message>(payload).objList);
  }

  async markChatRead(sender: string): Promise<void> {
    await this.request('/im/message/chat/read', {
      method: 'POST',
      body: { sender },
    });
  }

  async markGroupRead(groupId: string): Promise<void> {
    await this.request(`/im/message/group/${encodeURIComponent(groupId)}/read`, {
      method: 'POST',
    });
  }

  async getUnreadCount(query: { sender?: string; groupId?: string } = {}) {
    return await this.request<Record<string, unknown>>('/im/message/unread/count', {
      query,
    });
  }

  async listConversations(query: PageQuery = {}): Promise<Conversation[]> {
    const payload = await this.request<unknown>('/im/message/conversations', {
      query: {
        pageSize: query.pageSize ?? 50,
        currentPage: query.currentPage ?? 1,
      },
    });
    return normalizePageResult<Conversation>(payload).objList;
  }

  async getMyGroups(topUnit: string, query: PageQuery = {}): Promise<Group[]> {
    const payload = await this.request<unknown>('/im/group/my', {
      query: {
        topUnit,
        pageSize: query.pageSize ?? -1,
        currentPage: query.currentPage ?? 1,
      },
    });
    return normalizePageResult<Group>(payload).objList;
  }

  async searchGroups(topUnit: string, groupName: string): Promise<Group[]> {
    const payload = await this.request<unknown>('/im/group/search', {
      query: {
        topUnit,
        groupName,
        pageSize: -1,
      },
    });
    return normalizePageResult<Group>(payload).objList;
  }

  async createGroup(input: {
    topUnit: string;
    groupName: string;
    groupNotice?: string | undefined;
  }): Promise<Group> {
    return await this.request<Group>('/im/group', {
      method: 'POST',
      body: input,
    });
  }

  async listGroupMembers(groupId: string): Promise<GroupMember[]> {
    const payload = await this.request<unknown>(`/im/group/${encodeURIComponent(groupId)}/members`, {
      query: { pageSize: -1 },
    });
    return normalizePageResult<GroupMember>(payload).objList;
  }

  async addGroupMember(groupId: string, userCode: string): Promise<GroupMember | undefined> {
    return await this.request<GroupMember>(`/im/group/${encodeURIComponent(groupId)}/members`, {
      method: 'POST',
      body: { userCode },
    });
  }

  async ensureProjectGroup(input: {
    applicationId: string;
    topUnit: string;
    projectName?: string | undefined;
    members: Member[];
    currentUserCode?: string | undefined;
  }): Promise<Group> {
    const cacheKey = buildProjectGroupCacheKey(input);
    const cached = projectGroupCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
    const inflight = projectGroupInflight.get(cacheKey);
    if (inflight) {
      return await inflight;
    }
    const request = this.ensureProjectGroupInternal(input)
      .then((group) => {
        projectGroupCache.set(cacheKey, {
          expiresAt: Date.now() + PROJECT_GROUP_CACHE_TTL_MS,
          value: group,
        });
        return group;
      })
      .finally(() => {
        if (projectGroupInflight.get(cacheKey) === request) {
          projectGroupInflight.delete(cacheKey);
        }
      });
    projectGroupInflight.set(cacheKey, request);
    return await request;
  }

  private async ensureProjectGroupInternal(input: {
    applicationId: string;
    topUnit: string;
    projectName?: string | undefined;
    members: Member[];
    currentUserCode?: string | undefined;
  }): Promise<Group> {
    const groupName = buildProjectGroupName(input);
    const groupNotice = buildProjectGroupNotice(input.applicationId);
    const myGroups = await this.getMyGroups(input.topUnit);
    let group = myGroups.find((item) => isProjectGroup(item, input.applicationId, groupName));

    if (!group?.groupId) {
      group = await this.createGroup({
        topUnit: input.topUnit,
        groupName,
        groupNotice,
      });
    }

    const groupId = group.groupId;
    if (!groupId) {
      throw new Error('项目群创建失败：缺少 groupId');
    }

    const existingMembers = new Set<string>();
    try {
      for (const member of await this.listGroupMembers(groupId)) {
        if (member.userCode) {
          existingMembers.add(member.userCode);
        }
      }
    } catch {
      // The current user may not be able to inspect a searched group; add attempts below are safe.
    }

    const memberCodes = compactMemberCodes(input.members, input.currentUserCode);
    for (const userCode of memberCodes) {
      if (existingMembers.has(userCode)) {
        continue;
      }
      try {
        await this.addGroupMember(groupId, userCode);
        existingMembers.add(userCode);
      } catch {
        // Duplicate member and insufficient permission errors are non-fatal for opening chat.
      }
    }

    return group;
  }
}

export function createApi(request: BackendRequest): Api {
  return new Api(request);
}
