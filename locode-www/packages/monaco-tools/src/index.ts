import './style.css';

export { monaco, setupMonacoWorkers, setupSimpleMonacoLanguage } from './monaco-environment';
export { MonacoContent } from './MonacoContent';
export { MonacoDialog } from './MonacoDialog';
export { useMonacoTheme } from './useMonacoTheme';
export type {
  MonacoContentHandle,
  MonacoContentProps,
  MonacoDialogProps,
  MonacoDialogTriggerRenderProps,
} from './types';
