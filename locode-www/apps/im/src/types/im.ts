// 消息类型
export type MsgType = 'C' | 'G' | 'S' | 'E' | 'R' | 'O' | 'F';

// 内容类型
export type ContentType =
  | 'text'
  | 'markdown'
  | 'json'
  | 'html'
  | 'form'
  | 'image'
  | 'file'
  | 'video'
  | 'audio';

export interface ImMessage {
  msgId?: string;
  msgType: MsgType;
  groupId?: string;
  sender?: string;
  senderName?: string;
  receiver?: string;
  sendTime?: string;
  msgState?: 'U' | 'R';
  readTime?: string;
  contentType?: ContentType;
  content?: string;
  extraParams?: string;
}

export interface ImGroup {
  groupId: string;
  topUnit: string;
  groupType: 'G' | 'W' | 'U';
  groupName: string;
  creator: string;
  createTime: string;
  groupNotice?: string;
  isDeleted: boolean;
  lastUpdator?: string;
  lastUpdateTime?: string;
}

export interface ImGroupMember {
  groupId: string;
  userCode: string;
  groupMemo?: string;
  roleCode: 'O' | 'M' | 'U';
  groupAlias?: string;
  joinTime: string;
  lastReadTime?: string;
}

/** 会话摘要（对应后端 GET /im/message/conversations 返回格式） */
export interface ConversationItem {
  conversationType: 'C' | 'G';
  targetId: string;       // 私聊：对方 userCode；群聊：groupId
  targetName: string;
  lastMsgContent?: string;
  lastMsgTime?: string;
  lastMsgType?: ContentType;
  unreadCount: number;
}

/** 分页响应 */
export interface PageResult<T> {
  objList: T[];
  pageDesc: {
    pageSize: number;
    currentPage: number;
    totalRows: number;
  };
}

export interface FlutterBridge {
  setAuth(token: string, userCode: string): void;
}

declare global {
  interface Window {
    __FLUTTER_BRIDGE__?: FlutterBridge;
  }
}
