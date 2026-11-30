import type { CSSProperties, ReactNode } from 'react';

export type VditorTheme = 'classic' | 'dark';

export interface VditorContentHandle {
  focus: () => void;
  getValue: () => string;
  setValue: (value: string) => void;
  insertText: (text: string) => void;
}

export interface VditorUploadFile {
  fileId?: string | undefined;
  fileName?: string | undefined;
  fileUrl?: string | undefined;
  url?: string | undefined;
  previewUrl?: string | undefined;
  [key: string]: unknown;
}

export interface VditorUploadResult {
  files?: VditorUploadFile[] | undefined;
  file?: VditorUploadFile | undefined;
  rows?: VditorUploadFile[] | undefined;
  data?: VditorUploadFile | VditorUploadFile[] | Record<string, unknown> | undefined;
  [key: string]: unknown;
}

export type VditorUploadHandler = (
  files: File[],
) => Promise<VditorUploadResult> | VditorUploadResult;

export type VditorUploadCommandExecutor = (
  commandId: string,
  payload?: unknown,
) => unknown | Promise<unknown>;

export interface LocodeVditorUploadOptions {
  action?: string | undefined;
  topUnit?: string | undefined;
  applicationId?: string | undefined;
  libraryId?: string | undefined;
  folderPath?: string | undefined;
  accept?: string | undefined;
  allowedMimeTypes?: string[] | undefined;
  maxFileSize?: number | undefined;
  fieldName?: string | undefined;
  withCredentials?: boolean | undefined;
  headers?: Record<string, string> | undefined;
  extraData?: Record<string, string | number | boolean | undefined> | undefined;
  commandExecutor?: VditorUploadCommandExecutor | undefined;
  backend?:
    | {
        applicationId?: string | undefined;
        topUnit?: string | undefined;
      }
    | undefined;
  uploadHandler?: VditorUploadHandler | undefined;
  onError?: ((message: string, raw?: VditorUploadResult) => void) | undefined;
  resolveUrl?: ((file: VditorUploadFile, raw: VditorUploadResult) => string) | undefined;
}

export interface VditorPreviewProps {
  value: string;
  linkBase?: string | undefined;
  activeAnchor?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  theme?: VditorTheme | undefined;
  onLinkClick?: ((href: string, event: MouseEvent) => void) | undefined;
  onRenderError?: ((error: unknown) => void) | undefined;
}

export interface VditorContentProps {
  value?: string | undefined;
  defaultValue?: string | undefined;
  readonly?: boolean | undefined;
  readOnly?: boolean | undefined;
  height?: number | string | undefined;
  minHeight?: number | undefined;
  placeholder?: string | undefined;
  mode?: 'sv' | 'ir' | 'wysiwyg' | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  theme?: VditorTheme | undefined;
  upload?: LocodeVditorUploadOptions | undefined;
  options?: Record<string, unknown> | undefined;
  onChange?: (value: string) => void;
  onReady?: (editor: unknown) => void;
}

export interface VditorDialogTriggerRenderProps {
  value: string;
  disabled: boolean;
  readOnly: boolean;
  openDialog: () => void;
}

export interface VditorDialogProps extends Omit<
  VditorContentProps,
  'value' | 'onChange' | 'height'
> {
  value?: string | undefined;
  defaultValue?: string | undefined;
  width?: number | string | undefined;
  height?: number | string | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  disabled?: boolean | undefined;
  trigger?: ReactNode | ((props: VditorDialogTriggerRenderProps) => ReactNode);
  showTrigger?: boolean | undefined;
  title?: ReactNode | undefined;
  autoFocusEditor?: boolean | undefined;
  onOpenChange?: (open: boolean) => void;
  onChange?: (value: string) => void;
  onConfirm?: (value: string) => void | Promise<void>;
  onCancel?: () => void;
}
