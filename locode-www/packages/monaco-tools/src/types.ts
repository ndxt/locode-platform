import type { CSSProperties, ReactNode } from 'react';

export interface MonacoContentHandle {
  focus: () => void;
  getValue: () => string;
  setValue: (value: string) => void;
  revealPosition: (lineNumber: number, column?: number) => void;
  insertText: (text: string, cursorOffset?: number) => void;
}

export interface MonacoContentProps {
  value?: string | undefined;
  language?: string | undefined;
  readonly?: boolean | undefined;
  readOnly?: boolean | undefined;
  height?: number | string | undefined;
  fontSize?: number | undefined;
  wordWrap?: 'off' | 'on' | 'wordWrapColumn' | 'bounded' | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  theme?: string | undefined;
  modelUri?: string | undefined;
  onChange?: (value: string) => void;
}

export interface MonacoDiffContentProps {
  original?: string | undefined;
  modified?: string | undefined;
  language?: string | undefined;
  height?: number | string | undefined;
  fontSize?: number | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  theme?: string | undefined;
}

export interface MonacoDialogTriggerRenderProps {
  value: string;
  disabled: boolean;
  readOnly: boolean;
  openDialog: () => void;
}

export interface MonacoDialogProps extends Omit<
  MonacoContentProps,
  'value' | 'onChange' | 'height'
> {
  value?: string | undefined;
  defaultValue?: string | undefined;
  width?: number | string | undefined;
  height?: number | string | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  disabled?: boolean | undefined;
  trigger?: ReactNode | ((props: MonacoDialogTriggerRenderProps) => ReactNode);
  showTrigger?: boolean | undefined;
  title?: ReactNode | undefined;
  autoFocusEditor?: boolean | undefined;
  formatCode?: ((value: string, language: string) => string | Promise<string>) | undefined;
  onOpenChange?: (open: boolean) => void;
  onChange?: (value: string) => void;
  onConfirm?: (value: string) => void | Promise<void>;
  onCancel?: () => void;
}
