import React from 'react';
import {
  DecoratorNode,
  type DOMConversionMap,
  type DOMExportOutput,
  type EditorConfig,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
  $applyNodeReplacement,
} from 'lexical';
import type { VariableCategory } from '../utils/schema-extractor';
import { CATEGORY_META } from '../utils/schema-extractor';

// ---------------------------------------------------------------------------
// Serialization shape
// ---------------------------------------------------------------------------

export type SerializedExpressionNode = Spread<
  {
    path: string;
    category: VariableCategory;
  },
  SerializedLexicalNode
>;

// ---------------------------------------------------------------------------
// Node class
// ---------------------------------------------------------------------------

export class ExpressionNode extends DecoratorNode<React.ReactElement> {
  __path: string;
  __category: VariableCategory;

  static getType(): string {
    return 'expression';
  }

  static clone(node: ExpressionNode): ExpressionNode {
    return new ExpressionNode(node.__path, node.__category, node.__key);
  }

  constructor(path: string, category: VariableCategory, key?: NodeKey) {
    super(key);
    this.__path = path;
    this.__category = category;
  }

  // ── Getters ────────────────────────────────────────────────────────────

  getPath(): string {
    return this.__path;
  }

  getCategory(): VariableCategory {
    return this.__category;
  }

  // ── Text output ────────────────────────────────────────────────────────

  getTextContent(): string {
    return `{{ ${this.__path} }}`;
  }

  // ── DOM ─────────────────────────────────────────────────────────────────

  createDOM(_config: EditorConfig): HTMLElement {
    const span = document.createElement('span');
    span.className = 'expression-pill';
    span.dataset.expressionPath = this.__path;
    span.dataset.expressionCategory = this.__category;
    span.style.setProperty('--pill-color', CATEGORY_META[this.__category]?.color ?? '#888');
    return span;
  }

  updateDOM(): false {
    return false;
  }

  exportDOM(editor: LexicalEditor): DOMExportOutput {
    const element = document.createElement('span');
    element.textContent = this.getTextContent();
    return { element };
  }

  static importDOM(): DOMConversionMap | null {
    return null;
  }

  // ── Decorator (React rendering) ────────────────────────────────────────

  decorate(_editor: LexicalEditor, _config: EditorConfig): React.ReactElement {
    return <ExpressionPill path={this.__path} category={this.__category} />;
  }

  isInline(): boolean {
    return true;
  }

  isIsolated(): boolean {
    return true;
  }

  // ── Serialization ──────────────────────────────────────────────────────

  exportJSON(): SerializedExpressionNode {
    return {
      type: 'expression',
      version: 1,
      path: this.__path,
      category: this.__category,
    };
  }

  static importJSON(json: SerializedExpressionNode): ExpressionNode {
    return $createExpressionNode(json.path, json.category);
  }
}

// ---------------------------------------------------------------------------
// Factory & guard
// ---------------------------------------------------------------------------

export function $createExpressionNode(
  path: string,
  category: VariableCategory,
): ExpressionNode {
  return $applyNodeReplacement(new ExpressionNode(path, category));
}

export function $isExpressionNode(
  node: LexicalNode | null | undefined,
): node is ExpressionNode {
  return node instanceof ExpressionNode;
}

// ---------------------------------------------------------------------------
// Pill component (rendered by DecoratorNode)
// ---------------------------------------------------------------------------

function ExpressionPill({
  path,
  category,
}: {
  path: string;
  category: VariableCategory;
}) {
  const meta = CATEGORY_META[category];
  const color = meta?.color ?? '#888';

  return (
    <span
      className="expression-pill__content"
      style={{
        '--pill-color': color,
      } as React.CSSProperties}
      title={path}
    >
      <span className="expression-pill__icon">{meta?.icon ?? '📌'}</span>
      <span className="expression-pill__text">{path}</span>
    </span>
  );
}
