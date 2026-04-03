// ---------------------------------------------------------------------------
// ActionContract — Machine-readable definition for each Action type.
// Serves as single source of truth for: editor UI, runtime validation, AI prompts.
// ---------------------------------------------------------------------------

/**
 * Defines a single parameter of an Action.
 */
export interface ActionParamDef {
  /** Parameter name (matches the JSON key) */
  name: string;
  /** Value type */
  type:
    | 'string'
    | 'number'
    | 'boolean'
    | 'enum'
    | 'object'
    | 'array'
    | 'PropValue'
    | 'ActionChain';
  /** Whether this parameter is required */
  required?: boolean;
  /** Default value when creating a new action */
  default?: unknown;
  /** Enumeration options (only when type = 'enum') */
  enum?: { value: unknown; label: string }[];
  /** Chinese description (shown in editor UI) */
  description: string;
  /** English description (used in AI prompts) */
  descriptionEn?: string;
  /** Whether the field accepts `{{ expression }}` syntax (default: true for PropValue) */
  allowExpression?: boolean;
  /** Sub-fields when type = 'object' */
  shape?: Record<string, ActionParamDef>;
  /** Element definition when type = 'array' */
  items?: ActionParamDef;
}

/**
 * Defines a sub-ActionChain slot within a container action
 * (e.g. `onSuccess`, `then`, `body`).
 */
export interface ActionSubChainDef {
  /** JSON key name, e.g. 'onSuccess', 'then', 'body' */
  name: string;
  /** Chinese description */
  description: string;
  /** English description */
  descriptionEn?: string;
  /** Extra context variables injected into the sub-chain at runtime */
  contextInjections?: {
    name: string;
    type: string;
    description: string;
    descriptionEn?: string;
  }[];
}

/** Action group categories for editor palette */
export type ActionGroup =
  | 'state'
  | 'data'
  | 'nav'
  | 'feedback'
  | 'overlay'
  | 'form'
  | 'flow'
  | 'advanced';

/**
 * The full contract for a single Action type.
 * One contract per `action.type` value.
 */
export interface ActionContract {
  /** Unique type identifier — matches `action.type` in JSON */
  type: string;
  /** Chinese display name (shown in editor UI) */
  displayName: string;
  /** English display name */
  displayNameEn: string;
  /** Chinese description */
  description: string;
  /** English description (used in AI prompts) */
  descriptionEn: string;
  /** Palette group */
  group: ActionGroup;
  /** Lucide icon name */
  icon: string;
  /** Accent color (hex or CSS variable) */
  color: string;

  /** Parameter definitions (keyed by JSON key name) */
  params: Record<string, ActionParamDef>;

  /** Sub-ActionChain definitions (e.g. onSuccess, then, body) */
  subChains?: ActionSubChainDef[];

  /** Whether this action performs async work */
  async?: boolean;

  /** Default JSON template used when creating a new instance */
  defaultTemplate: Record<string, unknown>;
}
