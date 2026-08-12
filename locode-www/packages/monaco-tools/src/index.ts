import './style.css';

export { monaco, setupMonacoWorkers, setupSimpleMonacoLanguage } from './monaco-environment';
export { MonacoContent } from './MonacoContent';
export { MonacoDiffContent } from './MonacoDiffContent';
export { MonacoDialog } from './MonacoDialog';
export { canFormatCode, formatCode, UnsupportedCodeFormatError } from './format-code';
export { useMonacoTheme } from './useMonacoTheme';
export type {
  MonacoContentHandle,
  MonacoContentProps,
  MonacoDiffContentProps,
  MonacoDialogProps,
  MonacoDialogTriggerRenderProps,
} from './types';
