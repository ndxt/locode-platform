import { Input } from 'antd';
import type { CodeEditorProps } from './types';

export default function CodeEditor({
  value = '',
  readonly = false,
  height = 260,
  onChange,
}: CodeEditorProps) {
  return (
    <Input.TextArea
      value={value}
      readOnly={readonly}
      style={{ height, fontFamily: 'Consolas, monospace' }}
      onChange={(event) => onChange?.(event.target.value)}
    />
  );
}
