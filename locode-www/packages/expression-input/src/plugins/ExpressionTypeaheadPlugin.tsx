import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  $getSelection,
  $getNodeByKey,
  $isElementNode,
  $isRangeSelection,
  $isTextNode,
  $createTextNode,
  KEY_ARROW_DOWN_COMMAND,
  KEY_ARROW_UP_COMMAND,
  KEY_ENTER_COMMAND,
  KEY_ESCAPE_COMMAND,
  KEY_TAB_COMMAND,
  COMMAND_PRIORITY_HIGH,
  type RangeSelection,
} from 'lexical';
import { $createExpressionNode } from '../nodes/ExpressionNode';
import { useExpressionSchema } from '../context/SchemaContext';
import {
  filterVariables,
  groupByCategory,
  CATEGORY_META,
  type VariableOption,
  type VariableCategory,
} from '../utils/schema-extractor';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface MenuMatch {
  /** The query text after `{{` (for filtering) */
  query: string;
  /** Offset of replace start in the text node */
  startOffset: number;
  /** Offset of replace end in the text node */
  endOffset: number;
  /** The text node key */
  nodeKey: string;
}

// ---------------------------------------------------------------------------
// Trigger detection
// ---------------------------------------------------------------------------

function resolveSelectionTextAnchor(
  selection: RangeSelection,
): { nodeKey: string; textContent: string; cursorOffset: number } | null {
  if (!selection.isCollapsed()) return null;

  const anchor = selection.anchor;
  if (anchor.type === 'text') {
    const anchorNode = anchor.getNode();
    if (!$isTextNode(anchorNode)) return null;
    return {
      nodeKey: anchorNode.getKey(),
      textContent: anchorNode.getTextContent(),
      cursorOffset: anchor.offset,
    };
  }

  if (anchor.type !== 'element') return null;
  const anchorNode = anchor.getNode();
  if (!$isElementNode(anchorNode)) return null;

  const firstDescendant = anchorNode.getFirstDescendant();
  const lastDescendant = anchorNode.getLastDescendant();
  const preferredNode = anchor.offset > 0 ? lastDescendant : firstDescendant;
  if (!preferredNode || !$isTextNode(preferredNode)) {
    return null;
  }
  const textContent = preferredNode.getTextContent();
  const cursorOffset = anchor.offset > 0 ? textContent.length : 0;
  return {
    nodeKey: preferredNode.getKey(),
    textContent,
    cursorOffset,
  };
}

function detectTrigger(selection: RangeSelection): MenuMatch | null {
  const anchorContext = resolveSelectionTextAnchor(selection);
  if (!anchorContext) return null;

  const { textContent, cursorOffset, nodeKey } = anchorContext;
  const textBeforeCursor = textContent.slice(0, cursorOffset);

  // Find the last `{{` before cursor
  const lastDoubleBrace = textBeforeCursor.lastIndexOf('{{');
  if (lastDoubleBrace === -1) return null;

  const afterBrace = textBeforeCursor.slice(lastDoubleBrace + 2);

  // If there's a closing `}}` already, don't trigger
  if (afterBrace.includes('}}')) return null;

  return {
    query: afterBrace.trimStart(),
    startOffset: lastDoubleBrace,
    endOffset: cursorOffset,
    nodeKey,
  };
}

function detectDirectPrefixTrigger(
  selection: RangeSelection,
  prefixes: string[],
): MenuMatch | null {
  const anchorContext = resolveSelectionTextAnchor(selection);
  if (!anchorContext) return null;

  const { textContent, cursorOffset, nodeKey } = anchorContext;
  const textBeforeCursor = textContent.slice(0, cursorOffset);
  const delimiterIndex = Math.max(
    textBeforeCursor.lastIndexOf(' '),
    textBeforeCursor.lastIndexOf('\n'),
    textBeforeCursor.lastIndexOf('\t'),
    textBeforeCursor.lastIndexOf(','),
    textBeforeCursor.lastIndexOf('，'),
    textBeforeCursor.lastIndexOf(';'),
    textBeforeCursor.lastIndexOf('；'),
  );
  const tokenStart = delimiterIndex + 1;
  const token = textBeforeCursor.slice(tokenStart).trim();
  if (token.includes('{{') || token.includes('}}')) {
    return null;
  }
  const matchedPrefix = prefixes.find((prefix) => token.startsWith(prefix));
  if (!matchedPrefix) {
    return null;
  }
  return {
    query: token,
    startOffset: tokenStart,
    endOffset: cursorOffset,
    nodeKey,
  };
}

function buildFocusOpenMatch(selection: RangeSelection): MenuMatch | null {
  const anchorContext = resolveSelectionTextAnchor(selection);
  if (!anchorContext) {
    return null;
  }
  return {
    query: '',
    startOffset: anchorContext.cursorOffset,
    endOffset: anchorContext.cursorOffset,
    nodeKey: anchorContext.nodeKey,
  };
}

// ---------------------------------------------------------------------------
// Position calculation
// ---------------------------------------------------------------------------

function getCaretRect(): DOMRect | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  return rect;
}

// ---------------------------------------------------------------------------
// Dropdown component
// ---------------------------------------------------------------------------

interface DropdownProps {
  options: VariableOption[];
  selectedIndex: number;
  caretRect: DOMRect;
  onSelect: (option: VariableOption) => void;
  onHighlight: (index: number) => void;
}

function TypeaheadDropdown({
  options,
  selectedIndex,
  caretRect,
  onSelect,
  onHighlight,
}: DropdownProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  // Position the dropdown below the caret
  const style: React.CSSProperties = useMemo(() => ({
    position: 'fixed',
    top: caretRect.bottom + 4,
    left: caretRect.left,
    zIndex: 10000,
  }), [caretRect.bottom, caretRect.left]);

  // Scroll selected item into view
  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const selected = menu.querySelector('.expr-typeahead__item--selected');
    if (selected) {
      selected.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const grouped = useMemo(
    () => groupByCategory(options),
    [options],
  );

  let flatIdx = 0;

  return createPortal(
    <div className="expr-typeahead" ref={menuRef} style={style}>
      <div className="expr-typeahead__header">
        <span className="expr-typeahead__hint">选择要插入的变量引用</span>
      </div>
      <div className="expr-typeahead__list">
        {(Object.entries(grouped) as [VariableCategory, VariableOption[]][])
          .filter(([_, items]) => items.length > 0)
          .map(([cat, items]) => {
            const meta = CATEGORY_META[cat];
            return (
              <div key={cat} className="expr-typeahead__group">
                <div
                  className="expr-typeahead__group-label"
                  style={{ color: meta.color }}
                >
                  <span>{meta.icon}</span>
                  <span>{meta.label}</span>
                </div>
                {items.map((item) => {
                  const currentIdx = flatIdx;
                  flatIdx++;
                  const isSelected = currentIdx === selectedIndex;
                  return (
                    <button
                      key={item.path}
                      className={`expr-typeahead__item${isSelected ? ' expr-typeahead__item--selected' : ''}`}
                      onMouseEnter={() => onHighlight(currentIdx)}
                      onClick={() => onSelect(item)}
                      onMouseDown={(e) => e.preventDefault()} // Keep editor focus
                    >
                      <span className="expr-typeahead__item-path">
                        {item.path}
                      </span>
                      {item.typeHint && (
                        <span className="expr-typeahead__item-type">
                          {item.typeHint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
      </div>
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

export interface ExpressionTypeaheadPluginProps {
  allowedCategories?: VariableCategory[] | undefined;
  directTriggerPrefixes?: string[] | undefined;
  insertTypeaheadAsPlainText?: boolean | undefined;
  openTypeaheadOnFocus?: boolean | undefined;
  keepTypeaheadOpenOnSelect?: boolean | undefined;
}

export function ExpressionTypeaheadPlugin({
  allowedCategories,
  directTriggerPrefixes,
  insertTypeaheadAsPlainText,
  openTypeaheadOnFocus = false,
  keepTypeaheadOpenOnSelect = false,
}: ExpressionTypeaheadPluginProps = {}) {
  const [editor] = useLexicalComposerContext();
  const { variables } = useExpressionSchema();

  const [match, setMatch] = useState<MenuMatch | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [caretRect, setCaretRect] = useState<DOMRect | null>(null);

  const refreshMatchFromSelection = useCallback(() => {
    editor.getEditorState().read(() => {
      const selection = $getSelection();
      if (!$isRangeSelection(selection)) {
        setMatch(null);
        return;
      }
      const braceDetected = detectTrigger(selection);
      const detected = braceDetected ?? (
        directTriggerPrefixes && directTriggerPrefixes.length > 0
          ? detectDirectPrefixTrigger(selection, directTriggerPrefixes)
          : null
      );
      const fallbackDetected = (
        !detected
        && openTypeaheadOnFocus
        && directTriggerPrefixes
        && directTriggerPrefixes.length > 0
      )
        ? buildFocusOpenMatch(selection)
        : null;
      const finalDetected = detected ?? fallbackDetected;
      setMatch((prev) => {
        if (prev === null && finalDetected === null) return prev;
        if (
          prev !== null &&
          finalDetected !== null &&
          prev.query === finalDetected.query &&
          prev.nodeKey === finalDetected.nodeKey &&
          prev.startOffset === finalDetected.startOffset &&
          prev.endOffset === finalDetected.endOffset
        ) {
          return prev;
        }
        return finalDetected;
      });
    });
    requestAnimationFrame(() => {
      const rect = getCaretRect();
      if (rect) {
        setCaretRect(rect);
      }
    });
  }, [directTriggerPrefixes, editor, openTypeaheadOnFocus]);

  const scopedVariables = useMemo(() => {
    if (!allowedCategories || allowedCategories.length === 0) {
      return variables;
    }
    const allowed = new Set(allowedCategories);
    return variables.filter((variable) => allowed.has(variable.category));
  }, [allowedCategories, variables]);

  // Filtered options based on the query
  const filteredOptions = useMemo(() => {
    if (!match) return [];
    return filterVariables(scopedVariables, match.query);
  }, [scopedVariables, match]);

  const isOpen = match !== null && filteredOptions.length > 0 && caretRect !== null;

  // Reset selection when options change
  useEffect(() => {
    setSelectedIndex(0);
  }, [filteredOptions]);

  // ---- Detect trigger on editor updates ----
  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) {
          setMatch(null);
          return;
        }
        const braceDetected = detectTrigger(selection);
        const detected = braceDetected ?? (
          directTriggerPrefixes && directTriggerPrefixes.length > 0
            ? detectDirectPrefixTrigger(selection, directTriggerPrefixes)
            : null
        );
        const finalDetected = detected;
        setMatch((prev) => {
          // Only update if something actually changed to avoid unnecessary renders
          if (prev === null && finalDetected === null) return prev;
          if (
            prev !== null &&
            finalDetected !== null &&
            prev.query === finalDetected.query &&
            prev.nodeKey === finalDetected.nodeKey &&
            prev.startOffset === finalDetected.startOffset &&
            prev.endOffset === finalDetected.endOffset
          ) {
            return prev;
          }
          return finalDetected;
        });
      });
      requestAnimationFrame(() => {
        const rect = getCaretRect();
        if (rect) {
          setCaretRect(rect);
        }
      });
    });
  }, [directTriggerPrefixes, editor, openTypeaheadOnFocus]);

  useEffect(() => {
    if (!directTriggerPrefixes || directTriggerPrefixes.length === 0) {
      return;
    }
    return editor.registerRootListener((rootElement, previousRootElement) => {
      if (previousRootElement) {
        previousRootElement.removeEventListener('focusin', refreshMatchFromSelection);
      }
      if (!rootElement) {
        return;
      }
      rootElement.addEventListener('focusin', refreshMatchFromSelection);
    });
  }, [directTriggerPrefixes, editor, refreshMatchFromSelection]);

  // ---- Keyboard navigation ----
  useEffect(() => {
    if (!isOpen) return;

    const unregisterDown = editor.registerCommand(
      KEY_ARROW_DOWN_COMMAND,
      (event) => {
        event?.preventDefault();
        setSelectedIndex((prev) =>
          prev < filteredOptions.length - 1 ? prev + 1 : 0,
        );
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );

    const unregisterUp = editor.registerCommand(
      KEY_ARROW_UP_COMMAND,
      (event) => {
        event?.preventDefault();
        setSelectedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredOptions.length - 1,
        );
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );

    const commitSelection = (event?: KeyboardEvent | null) => {
      event?.preventDefault();
      const option = filteredOptions[selectedIndex];
      if (option) {
        insertExpression(option);
      }
      return true;
    };

    const unregisterEnter = editor.registerCommand(
      KEY_ENTER_COMMAND,
      (event) => commitSelection(event),
      COMMAND_PRIORITY_HIGH,
    );

    const unregisterTab = editor.registerCommand(
      KEY_TAB_COMMAND,
      (event) => commitSelection(event),
      COMMAND_PRIORITY_HIGH,
    );

    const unregisterEscape = editor.registerCommand(
      KEY_ESCAPE_COMMAND,
      (event) => {
        event?.preventDefault();
        setMatch(null);
        return true;
      },
      COMMAND_PRIORITY_HIGH,
    );

    return () => {
      unregisterDown();
      unregisterUp();
      unregisterEnter();
      unregisterTab();
      unregisterEscape();
    };
  }, [editor, isOpen, filteredOptions, selectedIndex]);

  // ---- Insert an expression node ----
  const insertExpression = useCallback(
    (variable: VariableOption) => {
      editor.update(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        const currentMatch = match;
        const startOffset = currentMatch?.startOffset;
        const endOffset = currentMatch?.endOffset;
        const matchedNode = currentMatch?.nodeKey ? $getNodeByKey(currentMatch.nodeKey) : null;
        if (
          matchedNode
          && $isTextNode(matchedNode)
          && startOffset != null
          && endOffset != null
          && startOffset >= 0
          && endOffset >= startOffset
          && endOffset <= matchedNode.getTextContent().length
        ) {
          selection.setTextNodeRange(
            matchedNode,
            startOffset,
            matchedNode,
            endOffset,
          );
        }

        if (insertTypeaheadAsPlainText) {
          selection.insertNodes([$createTextNode(variable.path)]);
          if (keepTypeaheadOpenOnSelect) {
            selection.insertText(' ');
          }
          return;
        }

        // Replace with expression node
        const exprNode = $createExpressionNode(variable.path, variable.category);
        selection.insertNodes([exprNode]);
        exprNode.selectNext();
      });

      const keepOpen = insertTypeaheadAsPlainText && keepTypeaheadOpenOnSelect;
      if (!keepOpen) {
        setMatch(null);
        return;
      }
      requestAnimationFrame(() => {
        refreshMatchFromSelection();
      });
    },
    [editor, insertTypeaheadAsPlainText, keepTypeaheadOpenOnSelect, match, refreshMatchFromSelection],
  );

  // ---- Click handler for dropdown items ----
  const handleSelect = useCallback(
    (variable: VariableOption) => {
      insertExpression(variable);
    },
    [insertExpression],
  );

  if (!isOpen || !caretRect) return null;

  return (
    <TypeaheadDropdown
      options={filteredOptions}
      selectedIndex={selectedIndex}
      caretRect={caretRect}
      onSelect={handleSelect}
      onHighlight={setSelectedIndex}
    />
  );
}
