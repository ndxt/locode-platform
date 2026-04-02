import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { $getRoot, $createParagraphNode, $createTextNode, ParagraphNode } from 'lexical';
import type { PageSchema } from '@shenbi/schema';
import { ExpressionNode, $createExpressionNode } from './nodes/ExpressionNode';
import { ExpressionTypeaheadPlugin } from './plugins/ExpressionTypeaheadPlugin';
import { OnChangePlugin } from './plugins/OnChangePlugin';
import { SingleLinePlugin } from './plugins/SingleLinePlugin';
import { ExpressionSchemaProvider } from './context/SchemaContext';
import type { VariableCategory } from './utils/schema-extractor';

import './styles/expression-input.css';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

export interface ExpressionInputProps {
  /** Current text value. ExpressionNode references are in `{{ path }}` format. */
  value: string;
  /** Callback when the text content changes. */
  onChange: (text: string) => void;
  /** PageSchema for autocomplete suggestions. */
  schema?: PageSchema | undefined;
  /** Placeholder text */
  placeholder?: string;
  /** Optional accessible label for the editable area */
  ariaLabel?: string;
  /** If true, restricts to single line (input mode). If false, allows multi-line (textarea mode). */
  singleLine?: boolean;
  /** Additional CSS class for the container */
  className?: string;
  /** onChange debounce in ms */
  debounceMs?: number;
  /** Disable editing */
  disabled?: boolean;
  /** Blur callback for host integrations that commit on blur */
  onBlur?: React.FocusEventHandler<HTMLDivElement>;
  /** KeyDown callback for host integrations that commit on Enter, etc. */
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
}

// ---------------------------------------------------------------------------
// Parse initial value into Lexical nodes
// ---------------------------------------------------------------------------

const EXPR_REGEX = /\{\{\s*([\w.]+)\s*\}\}/g;

function categorizeFromPath(path: string): VariableCategory {
  if (path.startsWith('state.')) return 'state';
  if (path.startsWith('params.')) return 'params';
  if (path.startsWith('computed.')) return 'computed';
  if (path.startsWith('methods.')) return 'methods';
  if (path.startsWith('ds.')) return 'ds';
  // Fallback: check if it's just a bare key (could be state or something else)
  return 'state';
}

/**
 * Parse text with `{{ path }}` segments into Lexical nodes.
 * Returns a function suitable for `editorState` in LexicalComposer.
 */
function createInitialEditorState(text: string) {
  return () => {
    const root = $getRoot();
    root.clear();

    const lines = text.split('\n');
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx] ?? '';
      const paragraph = $createParagraphNode();

      let lastIndex = 0;
      let match: RegExpExecArray | null;
      EXPR_REGEX.lastIndex = 0;

      while ((match = EXPR_REGEX.exec(line)) !== null) {
        // Add text before the match
        if (match.index > lastIndex) {
          const before = line.slice(lastIndex, match.index);
          paragraph.append($createTextNode(before));
        }
        // Add expression node
        const path = match[1] ?? '';
        const category = categorizeFromPath(path);
        paragraph.append($createExpressionNode(path, category));
        lastIndex = match.index + (match[0]?.length ?? 0);
      }

      // Add remaining text after last match
      if (lastIndex < line.length) {
        paragraph.append($createTextNode(line.slice(lastIndex)));
      }

      // Ensure paragraph is not completely empty (Lexical needs at least empty text)
      if (paragraph.getChildrenSize() === 0) {
        paragraph.append($createTextNode(''));
      }

      root.append(paragraph);
    }
  };
}

// ---------------------------------------------------------------------------
// Internal: Sync external value to Lexical
// ---------------------------------------------------------------------------

function ExternalValueSync({ value }: { value: string }) {
  const [editor] = useLexicalComposerContext();
  const isFirstRender = useRef(true);
  const lastEmittedValue = useRef(value);

  useEffect(() => {
    // Skip the very first render (handled by initialConfig.editorState)
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    // Only sync if the external value is different from what we last emitted
    if (value === lastEmittedValue.current) {
      return;
    }

    lastEmittedValue.current = value;

    editor.update(() => {
      const root = $getRoot();
      root.clear();
      const lines = value.split('\n');
      for (const line of lines) {
        const paragraph = $createParagraphNode();
        let lastIndex = 0;
        let match: RegExpExecArray | null;
        EXPR_REGEX.lastIndex = 0;
        while ((match = EXPR_REGEX.exec(line)) !== null) {
          if (match.index > lastIndex) {
            paragraph.append($createTextNode(line.slice(lastIndex, match.index)));
          }
          const path = match[1] ?? '';
          paragraph.append($createExpressionNode(path, categorizeFromPath(path)));
          lastIndex = match.index + (match[0]?.length ?? 0);
        }
        if (lastIndex < line.length) {
          paragraph.append($createTextNode(line.slice(lastIndex)));
        }
        if (paragraph.getChildrenSize() === 0) {
          paragraph.append($createTextNode(''));
        }
        root.append(paragraph);
      }
    });
  }, [editor, value]);

  // Track emitted values to avoid sync loops
  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const root = $getRoot();
        const children = root.getChildren();
        let text = '';
        for (let i = 0; i < children.length; i++) {
          if (i > 0) text += '\n';
          const child = children[i];
          if (child) text += child.getTextContent();
        }
        lastEmittedValue.current = text;
      });
    });
  }, [editor]);

  return null;
}

function EditableSync({ disabled }: { disabled: boolean }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  return null;
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function ExpressionInput({
  value,
  onChange,
  schema,
  placeholder = '输入值或 {{ 引用变量...',
  ariaLabel,
  singleLine = true,
  className = '',
  debounceMs = 0,
  disabled = false,
  onBlur,
  onKeyDown,
}: ExpressionInputProps) {
  const initialConfig = useMemo(
    () => ({
      namespace: 'ExpressionInput',
      theme: {
        paragraph: 'expression-editor__paragraph',
      },
      nodes: [ExpressionNode],
      editorState: createInitialEditorState(value),
      onError: (error: Error) => {
        console.error('[ExpressionInput]', error);
      },
      editable: !disabled,
    }),
    // Only use initial value; subsequent changes handled by ExternalValueSync
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const containerClasses = [
    'expression-editor',
    singleLine && 'expression-editor--single-line',
    disabled && 'expression-editor--disabled',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <LexicalComposer initialConfig={initialConfig}>
      <div className={containerClasses}>
        <RichTextPlugin
          contentEditable={
            <ContentEditable
              aria-placeholder={placeholder}
              aria-label={ariaLabel}
              onBlur={onBlur}
              onKeyDown={onKeyDown}
              placeholder={
                <div className="expression-editor__placeholder">
                  {placeholder}
                </div>
              }
              className="expression-editor__editable"
            />
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
        <OnChangePlugin onChange={onChange} debounceMs={debounceMs} />
        <ExpressionTypeaheadPlugin />
        {singleLine && <SingleLinePlugin />}
        <ExternalValueSync value={value} />
        <EditableSync disabled={disabled} />
      </div>
    </LexicalComposer>
  );

  // If parent already provides schema context, don't overwrite it with undefined.
  if (schema === undefined) {
    return content;
  }

  return <ExpressionSchemaProvider schema={schema}>{content}</ExpressionSchemaProvider>;
}
