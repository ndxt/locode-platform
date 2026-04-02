import React, { useCallback, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import {
  LexicalTypeaheadMenuPlugin,
  MenuOption,
  type MenuRenderFn,
  type MenuTextMatch,
} from '@lexical/react/LexicalTypeaheadMenuPlugin';
import { TextNode, $getSelection, $isRangeSelection } from 'lexical';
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
// MenuOption subclass
// ---------------------------------------------------------------------------

class ExpressionMenuOption extends MenuOption {
  variable: VariableOption;

  constructor(variable: VariableOption) {
    super(variable.path);
    this.variable = variable;
  }
}

// ---------------------------------------------------------------------------
// Trigger function
// ---------------------------------------------------------------------------

/**
 * Custom trigger function that activates when `{{` is typed.
 * Returns the query text between `{{` and the cursor.
 */
function triggerFn(text: string): MenuTextMatch | null {
  // Find the last occurrence of `{{` before the cursor
  const lastDoubleBrace = text.lastIndexOf('{{');
  if (lastDoubleBrace === -1) return null;

  const afterBrace = text.slice(lastDoubleBrace + 2);

  // If there's a closing `}}` already, don't trigger
  if (afterBrace.includes('}}')) return null;

  // Trim leading spaces from the query
  const query = afterBrace.trimStart();

  return {
    leadOffset: lastDoubleBrace,
    matchingString: query,
    replaceableString: text.slice(lastDoubleBrace),
  };
}

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

export function ExpressionTypeaheadPlugin() {
  const [editor] = useLexicalComposerContext();
  const { variables } = useExpressionSchema();
  const [queryString, setQueryString] = useState<string | null>(null);

  const options = useMemo(() => {
    if (queryString === null) return [];
    const filtered = filterVariables(variables, queryString);
    return filtered.map((v) => new ExpressionMenuOption(v));
  }, [variables, queryString]);

  const onSelectOption = useCallback(
    (
      option: ExpressionMenuOption,
      textNodeContainingQuery: TextNode | null,
      closeMenu: () => void,
      _matchingString: string,
    ) => {
      editor.update(() => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection) || !textNodeContainingQuery) {
          return;
        }

        // Find the `{{` trigger in the text node and replace everything from {{ to cursor
        const textContent = textNodeContainingQuery.getTextContent();
        const triggerIdx = textContent.lastIndexOf('{{');

        if (triggerIdx === -1) {
          // Fallback: just insert the node at cursor
          const exprNode = $createExpressionNode(
            option.variable.path,
            option.variable.category,
          );
          selection.insertNodes([exprNode]);
          closeMenu();
          return;
        }

        // Replace only from `{{` to current caret, preserving text after caret.
        if (
          selection.anchor.key === textNodeContainingQuery.getKey() &&
          selection.focus.key === textNodeContainingQuery.getKey()
        ) {
          const caretOffset = Math.max(
            selection.anchor.offset,
            selection.focus.offset,
          );

          if (caretOffset >= triggerIdx) {
            selection.setTextNodeRange(
              textNodeContainingQuery,
              triggerIdx,
              textNodeContainingQuery,
              caretOffset,
            );
            const exprNode = $createExpressionNode(
              option.variable.path,
              option.variable.category,
            );
            selection.insertNodes([exprNode]);
            exprNode.selectNext();
            closeMenu();
            return;
          }
        }

        // Fallback: replace from `{{` to end of node.
        if (triggerIdx > 0) {
          const splitNodes = textNodeContainingQuery.splitText(triggerIdx);
          const targetNode = splitNodes[1] ?? splitNodes[0];
          if (!targetNode) {
            return;
          }
          const exprNode = $createExpressionNode(
            option.variable.path,
            option.variable.category,
          );
          targetNode.replace(exprNode);
          exprNode.selectNext();
        } else {
          // `{{` is at the start of the text node
          const exprNode = $createExpressionNode(
            option.variable.path,
            option.variable.category,
          );
          textNodeContainingQuery.replace(exprNode);
          exprNode.selectNext();
        }

        closeMenu();
      });
    },
    [editor],
  );

  const menuRenderFn: MenuRenderFn<ExpressionMenuOption> = useCallback(
    (
      anchorElementRef,
      { selectedIndex, selectOptionAndCleanUp, setHighlightedIndex },
    ) => {
      if (options.length === 0 || !anchorElementRef.current) {
        return null;
      }

      // Group the options by category
      const grouped = groupByCategory(
        options.map((o) => o.variable),
      );

      // Build a flat list for index tracking
      let flatIdx = 0;

      return createPortal(
        <div className="expr-typeahead">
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
                      const option = options.find(
                        (o) => o.variable.path === item.path,
                      );
                      return (
                        <button
                          key={item.path}
                          className={`expr-typeahead__item${isSelected ? ' expr-typeahead__item--selected' : ''}`}
                          onMouseEnter={() =>
                            setHighlightedIndex(currentIdx)
                          }
                          onClick={() => {
                            if (option) {
                              selectOptionAndCleanUp(option);
                            }
                          }}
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
        anchorElementRef.current,
      );
    },
    [options],
  );

  return (
    <LexicalTypeaheadMenuPlugin<ExpressionMenuOption>
      onQueryChange={setQueryString}
      onSelectOption={onSelectOption}
      triggerFn={triggerFn}
      options={options}
      menuRenderFn={menuRenderFn}
      preselectFirstItem={true}
    />
  );
}
