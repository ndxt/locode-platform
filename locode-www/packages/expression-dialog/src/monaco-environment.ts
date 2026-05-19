/// <reference path="./vite-env.d.ts" />

import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker.js?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker.js?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker.js?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker.js?worker';

export const EXPRESSION_LANGUAGE_ID = 'validation-expression';

interface MonacoWorkerEnvironment {
  getWorker(_: unknown, label: string): Worker;
}

let monacoWorkersReady = false;
let expressionLanguageReady = false;

export function setupMonacoWorkers(): void {
  if (monacoWorkersReady) {
    return;
  }

  const target = globalThis as unknown as { MonacoEnvironment?: MonacoWorkerEnvironment };
  target.MonacoEnvironment = {
    getWorker(_: unknown, label: string) {
      if (label === 'json') {
        return new jsonWorker();
      }
      if (label === 'css' || label === 'scss' || label === 'less') {
        return new cssWorker();
      }
      if (label === 'html' || label === 'handlebars' || label === 'razor') {
        return new htmlWorker();
      }
      if (label === 'typescript' || label === 'javascript') {
        return new tsWorker();
      }
      return new editorWorker();
    },
  };
  monacoWorkersReady = true;
}

export function setupExpressionLanguage(): void {
  if (expressionLanguageReady) {
    return;
  }

  if (!monaco.languages.getLanguages().some((language) => language.id === EXPRESSION_LANGUAGE_ID)) {
    monaco.languages.register({ id: EXPRESSION_LANGUAGE_ID });
  }

  monaco.languages.setMonarchTokensProvider(EXPRESSION_LANGUAGE_ID, {
    tokenizer: {
      root: [
        [/\b(?:and|or|not|true|false)\b/, 'keyword'],
        [/[a-zA-Z_$][\w$]*(?=\s*\()/, 'function'],
        [/[a-zA-Z_$][\w$]*/, 'variable'],
        [/\d+(?:\.\d+)?/, 'number'],
        [/".*?"/, 'string'],
        [/'.*?'/, 'string'],
        [/[+\-*/=<>!]+/, 'operator'],
      ],
    },
  });
  monaco.languages.setLanguageConfiguration(EXPRESSION_LANGUAGE_ID, {
    brackets: [
      ['(', ')'],
      ['[', ']'],
    ],
    autoClosingPairs: [
      { open: '(', close: ')' },
      { open: '[', close: ']' },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
    ],
  });
  expressionLanguageReady = true;
}

export { monaco };
