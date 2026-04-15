// 消息类型
export type MsgType = 'C' | 'G' | 'S' | 'E' | 'R' | 'O' | 'F';

// 内容类型
export type ContentType = 'text' | 'json' | 'html' | 'image' | 'file' | 'video' | 'audio';

export interface ImMessage {
  msgId?: string;
  msgType: MsgType;
  groupId?: string;
  sender?: string;
  senderName?: string;
  receiver?: string;
  sendTime?: string;
  msgState?: string;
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

export interface Conversation {
  id: string; // userCode（私聊）或 groupId（群聊）
  type: 'chat' | 'group';
  name: string;
  lastMessage?: ImMessage;
  unreadCount: number;
}

export interface FlutterBridge {
  setAuth(token: string, userCode: string): void;
}

declare global {
  interface Window {
    __FLUTTER_BRIDGE__?: FlutterBridge;
  }
}
