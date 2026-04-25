import { Button, Card, Input, List, Radio, Space, Tag, Typography, message } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useState } from 'react';
import { getImClient, initImClient, type ImClient } from '@/im';
import './style.less';
import type { ImMessage } from './types';

export default function ImPage() {
  const [connected, setConnected] = useState(false);
  const [targetType, setTargetType] = useState('private');
  const [receiver, setReceiver] = useState('');
  const [groupId, setGroupId] = useState('');
  const [content, setContent] = useState('');
  const [messageList, setMessageList] = useState<ImMessage[]>([]);

  const updateConnected = (client: ImClient | null): void => {
    setConnected(!!client?.stompClient?.connected);
  };

  const appendMessage = (type: string, payload: unknown): void => {
    setMessageList((prev) => [
      {
        type,
        time: dayjs().format('YYYY-MM-DD HH:mm:ss'),
        text: JSON.stringify(payload),
      },
      ...prev,
    ]);
  };

  const handleReconnect = (): void => {
    const client = getImClient() || initImClient();
    client.onConnected = () => setConnected(true);
    client.onDisconnected = () => setConnected(false);
    setConnected(false);
    client.connect();
    message.success('已触发重连');
  };

  const handleSend = (): void => {
    const client = getImClient();
    if (!client) {
      message.error('IM 客户端未初始化');
      return;
    }
    const ok =
      targetType === 'private'
        ? client.sendPrivateMessage({ receiver: receiver.trim(), content: content.trim() })
        : client.sendGroupMessage({ groupId: groupId.trim(), content: content.trim() });
    if (!ok) {
      message.warning('发送失败，请检查连接状态和参数');
      return;
    }
    setContent('');
  };

  const handleMarkRead = (): void => {
    const client = getImClient();
    if (!client) {
      message.error('IM 客户端未初始化');
      return;
    }
    const ok = client.markAsRead({ sender: receiver.trim(), groupId: groupId.trim() });
    if (ok) {
      message.success('已发送已读回执');
    } else {
      message.warning('发送已读回执失败');
    }
  };

  useEffect(() => {
    const client = getImClient() || initImClient();
    client.onConnected = () => setConnected(true);
    client.onDisconnected = () => setConnected(false);
    updateConnected(client);
    const removeListener = client.addMessageListener((event) => {
      updateConnected(client);
      appendMessage(event.type, event.payload);
    });
    return removeListener;
  }, []);

  return (
    <div className="im_page">
      <Card title="即时通讯测试页" variant="borderless">
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <Space>
            <Tag color={connected ? 'green' : 'red'}>{connected ? '已连接' : '未连接'}</Tag>
            <Button onClick={handleReconnect}>重连</Button>
          </Space>
          <Radio.Group value={targetType} onChange={(event) => setTargetType(event.target.value)}>
            <Radio.Button value="private">私聊</Radio.Button>
            <Radio.Button value="group">群聊</Radio.Button>
          </Radio.Group>
          {targetType === 'private' ? (
            <Input
              value={receiver}
              placeholder="接收人 userCode"
              onChange={(event) => setReceiver(event.target.value)}
            />
          ) : (
            <Input
              value={groupId}
              placeholder="群组 groupId"
              onChange={(event) => setGroupId(event.target.value)}
            />
          )}
          <Input.TextArea
            value={content}
            rows={4}
            placeholder="消息内容"
            showCount
            maxLength={1000}
            onChange={(event) => setContent(event.target.value)}
          />
          <Space>
            <Button type="primary" onClick={handleSend}>
              发送
            </Button>
            <Button onClick={handleMarkRead}>发送已读回执</Button>
            <Button danger onClick={() => setMessageList([])}>
              清空消息
            </Button>
          </Space>
        </Space>
      </Card>
      <Card title="消息列表" variant="borderless">
        <List
          dataSource={messageList}
          size="small"
          renderItem={(item) => (
            <List.Item>
              <Space direction="vertical" size="small" style={{ width: '100%' }}>
                <Space>
                  <Tag>{item.type}</Tag>
                  <span>{item.time}</span>
                </Space>
                <Typography.Paragraph ellipsis={{ rows: 2 }}>{item.text}</Typography.Paragraph>
              </Space>
            </List.Item>
          )}
        />
      </Card>
    </div>
  );
}
