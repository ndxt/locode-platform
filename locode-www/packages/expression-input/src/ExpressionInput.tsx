import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { LexicalErrorBoundary } from '@lexical/react/LexicalErrorBoundary';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $getSelection,
  $isElementNode,
  $isRangeSelection,
  COMMAND_PRIORITY_LOW,
  KEY_BACKSPACE_COMMAND,
  KEY_DELETE_COMMAND,
  ParagraphNode,
  type ElementNode,
  type LexicalNode,
  type RangeSelection,
} from 'lexical';
import type { PageSchema } from '@shenbi/schema';
import { useTranslation } from '@shenbi/i18n';
import './i18n';
import { ExpressionNode, $createExpressionNode, $isExpressionNode } from './nodes/ExpressionNode';
import { ExpressionTypeaheadPlugin } from './plugins/ExpressionTypeaheadPlugin';
import { OnChangePlugin, editorStateToText } from './plugins/OnChangePlugin';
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
  /** Restrict typeahead categories for this input instance. */
  allowedCategories?: VariableCategory[];
  /** Extra direct trigger prefixes for non-`{{` completion (e.g. `state.` / `params.`). */
  directTriggerPrefixes?: string[];
  /** When true, typeahead inserts plain text path instead of expression pill node. */
  insertTypeaheadAsPlainText?: boolean;
  /** Open direct-trigger typeahead on focus, even before typing. */
  openTypeaheadOnFocus?: boolean;
  /** Keep typeahead open after selecting an item in plain-text insert mode. */
  keepTypeaheadOpenOnSelect?: boolean;
}

// ---------------------------------------------------------------------------
// Parse initial value into Lexical nodes
// ---------------------------------------------------------------------------

// Require dot-separated identifiers like `state.loading` and reject trailing-dot
// incomplete paths such as `state.` so users can keep editing/deleting naturally.
const EXPR_REGEX = /\{\{\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+)\s*\}\}/g;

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

function ExternalValueSync({ value, singleLine }: { value: string; singleLine: boolean }) {
  const [editor] = useLexicalComposerContext();
  const isFirstRender = useRef(true);
  const lastExternalValue = useRef(value);
  const lastEditorText = useRef<string | null>(null);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      let text = editorStateToText(editor.getEditorState());
      if (singleLine) text = text.replace(/\n/g, '');
      lastEditorText.current = text;
      return;
    }

    const normalizedValue = singleLine ? value.replace(/\n/g, '') : value;

    if (normalizedValue === lastEditorText.current) {
      lastExternalValue.current = value;
      return;
    }

    if (value === lastExternalValue.current) {
      return;
    }

    lastExternalValue.current = value;

    editor.update(() => {
      const root = $getRoot();
      root.clear();
      const lines = normalizedValue.split('\n');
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
  }, [editor, value, singleLine]);

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      let text = editorStateToText(editorState);
      if (singleLine) text = text.replace(/\n/g, '');
      lastEditorText.current = text;
    });
  }, [editor, singleLine]);

  return null;
}

function EditableSync({ disabled }: { disabled: boolean }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  return null;
}

function ensureParentHasEditableText(parent: ElementNode | null) {
  if (!parent || parent.getChildrenSize() > 0) {
    return;
  }
  parent.append($createTextNode(''));
}

function getBackwardExpressionNode(selection: RangeSelection): ExpressionNode | null {
  const anchorNode = selection.anchor.getNode();
  const anchorOffset = selection.anchor.offset;

  if ($isElementNode(anchorNode)) {
    const childBefore = anchorNode.getChildAtIndex(anchorOffset - 1);
    return $isExpressionNode(childBefore) ? childBefore : null;
  }

  if (anchorOffset !== 0) {
    return null;
  }

  let previous: LexicalNode | null = anchorNode.getPreviousSibling();
  let currentParent = anchorNode.getParent();

  while (!previous && currentParent) {
    previous = currentParent.getPreviousSibling();
    currentParent = currentParent.getParent();
  }

  return $isExpressionNode(previous) ? previous : null;
}

function getForwardExpressionNode(selection: RangeSelection): ExpressionNode | null {
  const anchorNode = selection.anchor.getNode();
  const anchorOffset = selection.anchor.offset;

  if ($isElementNode(anchorNode)) {
    const childAfter = anchorNode.getChildAtIndex(anchorOffset);
    return $isExpressionNode(childAfter) ? childAfter : null;
  }

  if (anchorOffset !== anchorNode.getTextContentSize()) {
    return null;
  }

  let next: LexicalNode | null = anchorNode.getNextSibling();
  let currentParent = anchorNode.getParent();

  while (!next && currentParent) {
    next = currentParent.getNextSibling();
    currentParent = currentParent.getParent();
  }

  return $isExpressionNode(next) ? next : null;
}

function removeExpressionNode(node: ExpressionNode): boolean {
  const parent = node.getParent();
  if (!parent) {
    return false;
  }
  const siblingForSelection = node.getPreviousSibling() ?? node.getNextSibling();
  node.remove();
  ensureParentHasEditableText(parent);

  const target = siblingForSelection ?? parent.getFirstChild();
  if (target) {
    target.selectNext(0, 0);
  } else {
    parent.selectEnd();
  }
  return true;
}

function ExpressionDeletePlugin() {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    const unregisterBackspace = editor.registerCommand(
      KEY_BACKSPACE_COMMAND,
      () => {
        let handled = false;
        editor.update(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
            return;
          }
          const exprNode = getBackwardExpressionNode(selection);
          if (!exprNode) {
            return;
          }
          handled = removeExpressionNode(exprNode);
        });
        return handled;
      },
      COMMAND_PRIORITY_LOW,
    );

    const unregisterDelete = editor.registerCommand(
      KEY_DELETE_COMMAND,
      () => {
        let handled = false;
        editor.update(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection) || !selection.isCollapsed()) {
            return;
          }
          const exprNode = getForwardExpressionNode(selection);
          if (!exprNode) {
            return;
          }
          handled = removeExpressionNode(exprNode);
        });
        return handled;
      },
      COMMAND_PRIORITY_LOW,
    );

    return () => {
      unregisterBackspace();
      unregisterDelete();
    };
  }, [editor]);

  return null;
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function ExpressionInput({
  value,
  onChange,
  schema,
  placeholder,
  ariaLabel,
  singleLine = true,
  className = '',
  debounceMs = 0,
  disabled = false,
  onBlur,
  onKeyDown,
  allowedCategories,
  directTriggerPrefixes,
  insertTypeaheadAsPlainText = false,
  openTypeaheadOnFocus = false,
  keepTypeaheadOpenOnSelect = false,
}: ExpressionInputProps) {
  const { t } = useTranslation('expressionInput');
  const displayPlaceholder = placeholder ?? t('valuePlaceholder');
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
              aria-placeholder={displayPlaceholder}
              aria-label={ariaLabel}
              onBlur={onBlur}
              onKeyDown={onKeyDown}
              placeholder={
                <div className="expression-editor__placeholder">{displayPlaceholder}</div>
              }
              className="expression-editor__editable"
            />
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
        <OnChangePlugin onChange={onChange} debounceMs={debounceMs} singleLine={singleLine} />
        <ExpressionDeletePlugin />
        <ExpressionTypeaheadPlugin
          {...(allowedCategories && allowedCategories.length > 0 ? { allowedCategories } : {})}
          {...(directTriggerPrefixes && directTriggerPrefixes.length > 0
            ? { directTriggerPrefixes }
            : {})}
          {...(insertTypeaheadAsPlainText ? { insertTypeaheadAsPlainText: true } : {})}
          {...(openTypeaheadOnFocus ? { openTypeaheadOnFocus: true } : {})}
          {...(keepTypeaheadOpenOnSelect ? { keepTypeaheadOpenOnSelect: true } : {})}
        />
        {singleLine && <SingleLinePlugin />}
        <ExternalValueSync value={value} singleLine={singleLine} />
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
