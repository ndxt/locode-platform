import type { PluginShortcutContribution } from '@shenbi/editor-plugin-api';

export interface ShortcutRuntimeContext {
  editorFocused: boolean;
  sidebarVisible: boolean;
  fileContextPanelVisible: boolean;
  fileContextPanelAvailable: boolean;
  inspectorVisible: boolean;
  designerWorkbenchMode?: boolean;
  hasSelection: boolean;
  hasCanvasSelection: boolean;
  canCanvasDeleteSelection?: boolean;
  canCanvasDuplicateSelection?: boolean;
  canCanvasMoveSelectionUp?: boolean;
  canCanvasMoveSelectionDown?: boolean;
  inputFocused: boolean;
  canvasFocused: boolean;
  sidebarFocused: boolean;
  inspectorFocused: boolean;
  activityBarFocused: boolean;
  canvasSelectToolActive: boolean;
  canvasPanToolActive: boolean;
  allowInputFocused: boolean;
}

type ShortcutArea = 'canvas' | 'sidebar' | 'inspector' | 'activity-bar';

const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Mod'] as const;

interface ParsedKeybinding {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  mod: boolean;
  key?: string;
}

function normalizeKeyToken(token: unknown): string | undefined {
  if (typeof token !== 'string') {
    return undefined;
  }
  const normalized = token.trim();
  if (!normalized) {
    return undefined;
  }
  if (normalized.length === 1) {
    return normalized.toUpperCase();
  }
  return normalized;
}

function normalizeKeybinding(keybinding: unknown): string {
  if (typeof keybinding !== 'string') {
    return '';
  }
  const tokens = keybinding
    .split('+')
    .map((token) => normalizeKeyToken(token))
    .filter((token): token is string => Boolean(token));
  const modifiers = MODIFIER_ORDER.filter((modifier) => tokens.includes(modifier));
  const key = tokens.find((token) => !MODIFIER_ORDER.includes(token as typeof MODIFIER_ORDER[number]));

  return [...modifiers, ...(key ? [key] : [])].join('+');
}

function parseKeybinding(keybinding: unknown): ParsedKeybinding {
  const normalized = normalizeKeybinding(keybinding);
  const tokens = normalized.split('+').filter(Boolean);
  const key = tokens.find((token) => !MODIFIER_ORDER.includes(token as typeof MODIFIER_ORDER[number]));

  return {
    ctrl: tokens.includes('Ctrl'),
    alt: tokens.includes('Alt'),
    shift: tokens.includes('Shift'),
    mod: tokens.includes('Mod'),
    ...(key ? { key } : {}),
  };
}

function matchesKeybinding(binding: unknown, event: KeyboardEvent): boolean {
  const parsed = parseKeybinding(binding);
  const eventKey = normalizeKeyToken(event.key);
  const modPressed = event.metaKey || event.ctrlKey;

  if (!parsed.key || !eventKey) {
    return false;
  }
  if (parsed.key !== eventKey) {
    return false;
  }
  if (parsed.alt !== event.altKey) {
    return false;
  }
  if (parsed.shift !== event.shiftKey) {
    return false;
  }
  if (parsed.ctrl && !event.ctrlKey) {
    return false;
  }
  if (parsed.mod && !modPressed) {
    return false;
  }
  if (!parsed.ctrl && !parsed.mod && event.ctrlKey) {
    return false;
  }
  if (!parsed.mod && event.metaKey) {
    return false;
  }

  return true;
}

function evaluateWhenToken(token: string, context: ShortcutRuntimeContext): boolean {
  const isNegated = token.startsWith('!');
  const variableName = isNegated ? token.slice(1).trim() : token.trim();
  if (!variableName) {
    return false;
  }
  const value = context[variableName as keyof ShortcutRuntimeContext];
  if (typeof value !== 'boolean') {
    return false;
  }
  return isNegated ? !value : value;
}

export function evaluateWhenExpression(
  when: string | undefined,
  context: ShortcutRuntimeContext,
  defaultValue = true,
): boolean {
  if (!when) {
    return defaultValue;
  }

  const tokens = when
    .split('&&')
    .map((token) => token.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return defaultValue;
  }

  return tokens.every((token) => evaluateWhenToken(token, context));
}

export function evaluateShortcutWhen(
  when: string | undefined,
  context: ShortcutRuntimeContext,
): boolean {
  if (!evaluateWhenExpression(when, context, !context.inputFocused)) {
    return false;
  }

  if (!context.inputFocused) {
    return true;
  }

  const tokens = when
    ?.split('&&')
    .map((token) => token.trim())
    .filter(Boolean) ?? [];
  return tokens.some(
    (token) =>
      token === 'inputFocused'
      || token === '!inputFocused'
      || token === 'allowInputFocused',
  );
}

export function getShortcutEventContext(
  eventTarget: EventTarget | null,
  rootElement: HTMLElement | null,
  context: Omit<
    ShortcutRuntimeContext,
    'editorFocused' | 'inputFocused' | 'canvasFocused' | 'sidebarFocused' | 'inspectorFocused' | 'activityBarFocused'
  >,
): ShortcutRuntimeContext {
  const targetDocument = eventTarget instanceof Node ? (eventTarget.ownerDocument ?? document) : document;

  const resolveShortcutArea = (): ShortcutArea | undefined => {
    const candidates: Array<EventTarget | Element | null> = [
      eventTarget,
      targetDocument.activeElement,
      document.activeElement,
    ];
    for (const candidate of candidates) {
      if (!(candidate instanceof Element)) {
        continue;
      }
      if (rootElement && !rootElement.contains(candidate)) {
        continue;
      }
      const area = candidate.closest<HTMLElement>('[data-shenbi-shortcut-area]')?.dataset.shenbiShortcutArea;
      if (
        area === 'canvas'
        || area === 'sidebar'
        || area === 'inspector'
        || area === 'activity-bar'
      ) {
        return area;
      }
    }
    return undefined;
  };
  const activeElement = targetDocument.activeElement;
  const inputFocused = Boolean(
    activeElement
    && (
      activeElement instanceof HTMLInputElement
      || activeElement instanceof HTMLTextAreaElement
      || (activeElement instanceof HTMLElement && activeElement.isContentEditable)
    ),
  );
  const normalizedEventTarget = eventTarget instanceof Node
    && rootElement
    && eventTarget.ownerDocument === rootElement.ownerDocument
    && (
      eventTarget === eventTarget.ownerDocument.body
      || eventTarget === eventTarget.ownerDocument.documentElement
    )
    ? rootElement
    : eventTarget;
  const editorFocused = Boolean(
    rootElement
    && normalizedEventTarget instanceof Node
    && rootElement.contains(normalizedEventTarget),
  );
  const focusedArea = resolveShortcutArea();

  return {
    ...context,
    editorFocused,
    inputFocused,
    canvasFocused: focusedArea === 'canvas',
    sidebarFocused: focusedArea === 'sidebar',
    inspectorFocused: focusedArea === 'inspector',
    activityBarFocused: focusedArea === 'activity-bar',
  };
}

export function findMatchingShortcut(
  shortcuts: readonly PluginShortcutContribution[],
  event: KeyboardEvent,
  context: ShortcutRuntimeContext,
): PluginShortcutContribution | undefined {
  return shortcuts
    .map((shortcut, index) => ({ shortcut, index }))
    .filter(({ shortcut }) => shortcut.keybinding && matchesKeybinding(shortcut.keybinding, event))
    .filter(({ shortcut }) => evaluateShortcutWhen(shortcut.when, context))
    .sort((left, right) => {
      const priorityGap = (right.shortcut.priority ?? 0) - (left.shortcut.priority ?? 0);
      if (priorityGap !== 0) {
        return priorityGap;
      }
      return left.index - right.index;
    })[0]?.shortcut;
}
