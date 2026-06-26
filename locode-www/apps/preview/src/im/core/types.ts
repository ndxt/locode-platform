export type ImConversationType = 'C' | 'G';

export interface ImMessage {
  msgId?: string | undefined;
  msgType: string;
  groupId?: string | undefined;
  sender?: string | undefined;
  senderName?: string | undefined;
  receiver?: string | undefined;
  sendTime?: string | number | Date | undefined;
  msgState?: string | undefined;
  readTime?: string | number | Date | undefined;
  contentType?: string | undefined;
  content?: string | undefined;
  extraParams?: string | undefined;
}

export interface ImGroup {
  groupId?: string | undefined;
  topUnit?: string | undefined;
  groupType?: string | undefined;
  groupName?: string | undefined;
  creator?: string | undefined;
  createTime?: string | number | Date | undefined;
  groupNotice?: string | undefined;
  isDeleted?: boolean | undefined;
  lastUpdator?: string | undefined;
  lastUpdateTime?: string | number | Date | undefined;
}

export interface ImGroupMember {
  groupId?: string | undefined;
  userCode?: string | undefined;
  groupMemo?: string | undefined;
  roleCode?: string | undefined;
  groupAlias?: string | undefined;
  joinTime?: string | number | Date | undefined;
  lastReadTime?: string | number | Date | undefined;
}

export interface ImConversation {
  conversationType?: ImConversationType | string | undefined;
  targetId?: string | undefined;
  targetName?: string | undefined;
  lastMsgContent?: string | undefined;
  lastMsgTime?: string | number | Date | undefined;
  lastMsgType?: string | undefined;
  unreadCount?: number | undefined;
}

export interface ImPageResult<T> {
  objList: T[];
  pageDesc?: Record<string, unknown> | undefined;
}

export interface ImChatTarget {
  type: 'group' | 'private';
  id: string;
  title: string;
}

export interface ImProjectMember {
  userCode: string;
  userName?: string | undefined;
  roleCode?: string | undefined;
  authDesc?: string | undefined;
}
