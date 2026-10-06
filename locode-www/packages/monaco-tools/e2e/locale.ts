import { changeLanguage } from '@shenbi/i18n/core';
import { monaco, setupMonacoWorkers } from '../src/monaco-environment';

setupMonacoWorkers();
const editor = monaco.editor.create(document.getElementById('editor')!, {
  value: 'const raw = "业务数据 source English";\nconst number = 10;',
  language: 'javascript',
  minimap: { enabled: false },
});
(window as any).localeTest = { editor, monaco, changeLanguage };
