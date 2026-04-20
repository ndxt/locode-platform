import { useState, type KeyboardEvent } from 'react';
import { Input, Button, Tooltip } from 'antd';
import {
  SendOutlined,
  FontSizeOutlined,
  SmileOutlined,
  PictureOutlined,
  PaperClipOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';

interface Props {
  onSend: (content: string) => void;
  disabled?: boolean;
}

export default function MessageInput({ onSend, disabled }: Props) {
  const [value, setValue] = useState('');

  const handleSend = () => {
    const text = value.trim();
    if (!text) return;
    onSend(text);
    setValue('');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toolbarButtons = [
    { icon: FontSizeOutlined, label: '字体' },
    { icon: SmileOutlined, label: '表情' },
    { icon: PictureOutlined, label: '图片' },
    { icon: PaperClipOutlined, label: '文件' },
    { icon: VideoCameraOutlined, label: '视频' },
  ];

  return (
    <div className="flex flex-col gap-2 p-3 border-t border-gray-200 bg-white">
      {/* 工具栏 */}
      <div className="flex gap-2 items-center">
        {toolbarButtons.map(({ icon: Icon, label }) => (
          <Tooltip key={label} title="功能开发中">
            <Button
              type="text"
              size="small"
              icon={<Icon />}
              disabled
              className="text-gray-400"
            />
          </Tooltip>
        ))}
      </div>

      {/* 输入框和发送按钮 */}
      <div className="flex gap-2">
        <Input.TextArea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="输入消息，Enter 发送，Shift+Enter 换行"
          autoSize={{ minRows: 1, maxRows: 4 }}
          disabled={disabled}
          className="flex-1 resize-none"
        />
        <Button
          type="primary"
          icon={<SendOutlined />}
          onClick={handleSend}
          disabled={disabled || !value.trim()}
        >
          发送
        </Button>
      </div>
    </div>
  );
}
