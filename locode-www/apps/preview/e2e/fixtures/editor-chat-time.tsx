import React from 'react';
import { createRoot } from 'react-dom/client';
import { ChatTimeline } from '../../../../vendor/claude-lib/packages/web-ui/src/chat/ChatTimeline';
import type { TimelineItem } from '../../../../vendor/claude-lib/packages/web-ui/src/chat/types';
import '../../../../vendor/claude-lib/packages/web-ui/src/styles.css';
const now = Date.now();
const items: TimelineItem[] = [
  {
    id: 'u',
    type: 'user',
    text: '请检查库存管理的本体模型',
    attachments: [],
    createdAt: now - 6000,
    updatedAt: now - 6000,
  },
  {
    id: 'a',
    type: 'assistant',
    messageId: 'assistant-fixture',
    text: '我先读取模型文件，再检查对象和关联。',
    streaming: false,
    createdAt: now - 4000,
    updatedAt: now - 4000,
  },
  {
    id: 't1',
    type: 'tool',
    toolUseId: 't1',
    toolName: 'Read',
    input: {},
    status: 'succeeded',
    progress: [],
    createdAt: now - 3000,
    updatedAt: now - 2000,
  },
  {
    id: 't2',
    type: 'tool',
    toolUseId: 't2',
    toolName: 'List',
    input: {},
    status: 'succeeded',
    progress: [],
    createdAt: now - 2000,
    updatedAt: now - 1000,
  },
  {
    id: 'a2',
    type: 'assistant',
    messageId: 'assistant-fixture',
    text: '已完成检查，库存对象和出入库关系已确认。',
    streaming: false,
    createdAt: now,
    updatedAt: now,
  },
];
createRoot(document.getElementById('root')!).render(
  <div className="locode-agent-panel" style={{ width: 650, height: 500 }}>
    <ChatTimeline
      items={items}
      running={false}
      pendingPermissions={[]}
      onResolvePermission={() => {}}
      onRetryLastError={() => {}}
      onOpenFile={() => {}}
    />
  </div>,
);
