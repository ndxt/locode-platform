import React from 'react';
import { FileImage, FileText, Paperclip, SendHorizontal, Square, X } from 'lucide-react';
import { CHAT_ATTACHMENT_ACCEPT, type PendingAttachment } from '@shenbi/editor-plugin-ai-chat';

interface AgentComposerProps {
  value: string;
  onChange(value: string): void;
  onSend(): void;
  onCancel(): void;
  isRunning: boolean;
  disabled?: boolean;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  attachments?: PendingAttachment[];
  onAddFiles?(files: File[]): void;
  onRemoveAttachment?(attachmentId: string): void;
}

export function AgentComposer({
  value,
  onChange,
  onSend,
  onCancel,
  isRunning,
  disabled = false,
  textareaRef,
  attachments = [],
  onAddFiles,
  onRemoveAttachment,
}: AgentComposerProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        if (!isRunning) {
          onSend();
        }
      }
    },
    [isRunning, onSend],
  );

  const handleFileChange = React.useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) {
      onAddFiles?.(files);
    }
    event.target.value = '';
  }, [onAddFiles]);

  return (
    <div className="rounded-lg border border-border-ide bg-bg-panel p-2">
      {attachments.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-2">
          {attachments.map((attachment) => (
            <div
              key={attachment.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded border border-border-ide bg-bg-canvas px-2 py-1 text-[11px] text-text-primary"
            >
              {attachment.kind === 'image' ? <FileImage size={12} /> : <FileText size={12} />}
              <span className="max-w-[180px] truncate" title={attachment.name}>{attachment.name}</span>
              <button
                type="button"
                className="text-text-secondary transition-colors hover:text-text-primary"
                onClick={() => onRemoveAttachment?.(attachment.id)}
                aria-label={`移除附件 ${attachment.name}`}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      ) : null}
      <textarea
        ref={textareaRef}
        className="min-h-[96px] w-full resize-none border-0 bg-transparent text-[12px] leading-5 text-text-primary outline-none placeholder:text-text-muted"
        placeholder="例如：创建一个客户管理模块，先生成列表页、接口和数据模型，再补充关键字段与权限。"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled || isRunning}
      />
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept={CHAT_ATTACHMENT_ACCEPT}
        multiple
        onChange={handleFileChange}
      />
      <div className="mt-2 flex items-center justify-end gap-2">
        <button
          type="button"
          className="rounded p-2 text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || isRunning}
          title="添加附件"
          aria-label="添加附件"
        >
          <Paperclip size={15} />
        </button>
        {isRunning ? (
          <button
            type="button"
            className="rounded p-2 transition-opacity hover:opacity-90"
            style={{
              background: 'var(--color-danger)',
              color: 'var(--color-text-inverse)',
            }}
            onClick={onCancel}
            title="停止当前执行"
            aria-label="停止当前执行"
          >
            <Square size={14} fill="currentColor" strokeWidth={1.8} />
          </button>
        ) : (
          <button
            type="button"
            className="rounded p-2 transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              background: 'var(--color-primary)',
              color: 'var(--color-text-inverse)',
            }}
            onClick={onSend}
            disabled={disabled || (!value.trim() && attachments.length === 0)}
            title={disabled ? '模型暂不可用' : '发送'}
            aria-label="发送"
          >
            <SendHorizontal size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
