/// <reference path="./vite-env.d.ts" />

import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker.js?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker.js?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker.js?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker.js?worker';

export interface MonacoWorkerEnvironment {
  getWorker(_: unknown, label: string): Worker;
}

const SIMPLE_LANGUAGE_TOKENIZER: monaco.languages.IMonarchLanguage = {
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
};

const SIMPLE_LANGUAGE_CONFIGURATION: monaco.languages.LanguageConfiguration = {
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
};

let monacoWorkersReady = false;
const registeredSimpleLanguages = new Set<string>();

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

export function setupSimpleMonacoLanguage(languageId: string): void {
  if (registeredSimpleLanguages.has(languageId)) {
    return;
  }

  if (!monaco.languages.getLanguages().some((language) => language.id === languageId)) {
    monaco.languages.register({ id: languageId });
  }

  monaco.languages.setMonarchTokensProvider(languageId, SIMPLE_LANGUAGE_TOKENIZER);
  monaco.languages.setLanguageConfiguration(languageId, SIMPLE_LANGUAGE_CONFIGURATION);
  registeredSimpleLanguages.add(languageId);
}

export { monaco };
