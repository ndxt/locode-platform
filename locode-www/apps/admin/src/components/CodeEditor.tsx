import { Input } from 'antd';
import { MonacoEditor } from '@shenbi/expression-dialog';
import Modal from './Modal';
import type { CodeEditorProps } from './types';

export default function CodeEditor({
  value = '',
  language = 'javascript',
  readonly = false,
  height = 400,
  style,
  onChange,
}: CodeEditorProps) {
  return (
    <Modal title="编辑数据" width={800} footer={null}>
      <Input.TextArea
        key="trigger"
        value={value}
        readOnly
        rows={3}
        style={{ fontFamily: 'Consolas, monospace', ...style }}
      />
      <MonacoEditor
        value={value}
        language={language}
        readonly={readonly}
        height={height}
        {...(onChange ? { onChange } : {})}
      />
    </Modal>
  );
}
