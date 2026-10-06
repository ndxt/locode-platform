import { imText } from '../i18n';
import type {
  BackendRequest,
  Conversation,
  Group,
  GroupMember,
  Message,
  PageQuery,
  PageResult,
  UploadedFile,
} from '../types';
import { sortMessages } from './message-utils';

const GROUP_NOTICE_PREFIX = 'locode-project-im:';
const DEFAULT_UPLOAD_FOLDER_PATH = 'static/im';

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
    if (isRecord(candidate)) {
      const nested = normalizeRows<T>(candidate);
      if (nested.length > 0) {
        return nested;
      }
    }
  }
  return [];
}

function normalizePageResult<T>(payload: unknown): PageResult<T> {
  const rows = normalizeRows<T>(payload);
  // Normalize camelCase field names from snake_case backend responses
  const normalized = rows.map((row) => {
    if (!isRecord(row)) return row as unknown as T;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      out[key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase())] = value;
    }
    return out as unknown as T;
  });
  const pageDesc = isRecord(payload) && isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
  return { objList: normalized, ...(pageDesc ? { pageDesc } : {}) };
}

function collectUploadFiles(payload: unknown): UploadedFile[] {
  if (Array.isArray(payload)) {
    return payload.filter(isRecord) as UploadedFile[];
  }
  if (!isRecord(payload)) {
    return [];
  }
  const nested = [
    ...collectUploadFiles(payload.files),
    ...collectUploadFiles(payload.file),
    ...collectUploadFiles(payload.rows),
    ...collectUploadFiles(payload.data),
    ...collectUploadFiles(payload.result),
  ];
  return pickString(payload, 'fileId') || pickString(payload, 'id') || pickString(payload, 'url')
    ? [payload as UploadedFile, ...nested]
    : nested;
}

function resolveUploadedFileUrl(file: UploadedFile): string {
  return file.previewUrl?.trim() || file.fileUrl?.trim() || file.url?.trim() || '';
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

export function findProjectGroupInList(
  groups: Group[],
  input: {
    applicationId: string;
    projectName?: string | undefined;
  },
): Group | undefined {
  const groupName = buildProjectGroupName(input);
  return groups.find((group) => isProjectGroup(group, input.applicationId, groupName));
}

export class Api {
  constructor(
    private readonly request: BackendRequest,
    private readonly fileUrlResolver?: (fileId: string) => string,
  ) {}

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
    const payload = await this.request<unknown>(
      `/im/message/group/${encodeURIComponent(groupId)}`,
      {
        query: {
          pageSize: query.pageSize ?? 80,
          currentPage: query.currentPage ?? 1,
        },
      },
    );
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

  async getMyGroups(topUnit: string, query: PageQuery & { groupType: string }): Promise<Group[]> {
    const payload = await this.request<unknown>('/im/group/my', {
      query: {
        topUnit,
        groupType: query.groupType,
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
    groupType?: string | undefined;
    groupNotice?: string | undefined;
  }): Promise<Group> {
    return await this.request<Group>('/im/group', {
      method: 'POST',
      body: input,
    });
  }

  async getGroup(groupId: string): Promise<Group> {
    return await this.request<Group>(`/im/group/${encodeURIComponent(groupId)}`);
  }

  async updateGroup(groupId: string, input: Group): Promise<void> {
    await this.request(`/im/group/${encodeURIComponent(groupId)}`, {
      method: 'PUT',
      body: input,
    });
  }

  async deleteGroup(groupId: string): Promise<void> {
    await this.request(`/im/group/${encodeURIComponent(groupId)}`, {
      method: 'DELETE',
    });
  }

  async leaveGroup(groupId: string): Promise<void> {
    await this.request(`/im/group/${encodeURIComponent(groupId)}/leave`, {
      method: 'POST',
    });
  }

  async listGroupMembers(groupId: string): Promise<GroupMember[]> {
    const payload = await this.request<unknown>(
      `/im/group/${encodeURIComponent(groupId)}/members`,
      {
        query: { pageSize: -1 },
      },
    );
    return normalizePageResult<GroupMember>(payload).objList;
  }

  async addGroupMember(groupId: string, userCode: string): Promise<GroupMember | undefined> {
    return await this.request<GroupMember>(`/im/group/${encodeURIComponent(groupId)}/members`, {
      method: 'POST',
      body: { userCode },
    });
  }

  async addGroupMembersBatch(groupId: string, userCodes: string[]): Promise<void> {
    const normalizedCodes = Array.from(
      new Set(userCodes.map((userCode) => userCode.trim()).filter(Boolean)),
    );
    if (!groupId.trim() || normalizedCodes.length === 0) {
      return;
    }
    await this.request(`/im/group/${encodeURIComponent(groupId)}/members/batch`, {
      method: 'POST',
      body: { userCodes: normalizedCodes },
    });
  }

  async uploadImage(input: {
    file: File;
    applicationId: string;
    topUnit: string;
    folderPath?: string | undefined;
  }): Promise<UploadedFile> {
    return await this.uploadFile({
      ...input,
      folderPath: input.folderPath?.trim() || DEFAULT_UPLOAD_FOLDER_PATH,
    });
  }

  async uploadFile(input: {
    file: File;
    applicationId: string;
    topUnit: string;
    folderPath?: string | undefined;
  }): Promise<UploadedFile> {
    const normalizedApplicationId = input.applicationId.trim();
    const normalizedTopUnit = input.topUnit.trim();
    if (!normalizedApplicationId || !normalizedTopUnit) {
      throw new Error(imText('theProjectOrTenantContextRequiredFor'));
    }
    const formData = new FormData();
    formData.append('file', input.file);
    const payload = await this.request<unknown>('/file/upload/whole', {
      method: 'POST',
      query: {
        topUnit: normalizedTopUnit,
        applicationId: normalizedApplicationId,
        libraryId: normalizedApplicationId,
        folderPath: input.folderPath?.trim() || DEFAULT_UPLOAD_FOLDER_PATH,
        fileName: input.file.name,
      },
      body: formData,
    });
    const uploadedFile = collectUploadFiles(payload)[0];
    if (!uploadedFile) {
      throw new Error(imText('fileUploadFailedNoFileInformationWas'));
    }
    const resolvedUrl =
      resolveUploadedFileUrl(uploadedFile) ||
      (uploadedFile.fileId?.trim()
        ? (this.fileUrlResolver?.(uploadedFile.fileId.trim()) ??
          `/apis/locode/file/download/file/${encodeURIComponent(uploadedFile.fileId.trim())}`)
        : '');
    if (!resolvedUrl && !uploadedFile.fileId?.trim()) {
      throw new Error(imText('fileUploadFailedNoAccessibleURLWas'));
    }
    return {
      ...uploadedFile,
      ...(resolvedUrl ? { url: resolvedUrl } : {}),
    };
  }
}

export function createApi(
  request: BackendRequest,
  fileUrlResolver?: (fileId: string) => string,
): Api {
  return new Api(request, fileUrlResolver);
}
