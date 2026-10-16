import type { PropValue, SchemaNode } from '@shenbi/schema';

const SHELL_QUERY = '__locodeShell';
const CACHE_KEY = 'locode2_store';

export function isNativeShellRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as { __LOCODE_NATIVE_SHELL__?: unknown }).__LOCODE_NATIVE_SHELL__ === true) {
    return true;
  }
  const params = new URLSearchParams(window.location.search);
  return params.get(SHELL_QUERY) === '1';
}

function isTopSafeAreaNode(node: SchemaNode): boolean {
  if (node.component !== 'SafeArea') return false;
  const position = node.props?.position;
  return position === 'top' || (typeof node.id === 'string' && /-safe-top$/i.test(node.id));
}

function hasNavigateAction(node: SchemaNode): boolean {
  const onClick = node.events?.onClick;
  if (
    Array.isArray(onClick) &&
    onClick.some(
      (item: unknown) =>
        Boolean(item) &&
        typeof item === 'object' &&
        (item as { type?: unknown }).type === 'navigate',
    )
  ) {
    return true;
  }
  if (Array.isArray(node.children)) {
    return node.children.some(
      (child: unknown) =>
        Boolean(child) && typeof child === 'object' && hasNavigateAction(child as SchemaNode),
    );
  }
  return false;
}

function isTopHeaderNode(node: SchemaNode): boolean {
  if (node.component === 'NavBar') return true;
  if (node.component !== 'Container') return false;
  if (
    typeof node.id === 'string' &&
    /(?:^|-|_)(?:header|navbar|nav-bar|top-bar|topbar)$/i.test(node.id)
  ) {
    return true;
  }
  return node.props?.direction === 'row' && hasNavigateAction(node);
}

function stripLeadingHeaderNodes(nodes: SchemaNode[]): {
  nodes: SchemaNode[];
  strippedHeader: boolean;
} {
  let index = 0;
  let strippedSafeArea = false;
  let strippedHeader = false;
  while (index < nodes.length && index < 2) {
    const current = nodes[index];
    if (!current) break;
    if (!strippedSafeArea && isTopSafeAreaNode(current)) {
      strippedSafeArea = true;
      index += 1;
      continue;
    }
    if (!strippedHeader && isTopHeaderNode(current)) {
      strippedHeader = true;
      index += 1;
      continue;
    }
    break;
  }
  if (index === 0) {
    return { nodes, strippedHeader: false };
  }
  return { nodes: nodes.slice(index), strippedHeader };
}

function isBottomSafeAreaNode(node: SchemaNode): boolean {
  if (node.component !== 'SafeArea') return false;
  const position = node.props?.position;
  return (
    position === undefined ||
    position === 'bottom' ||
    (typeof node.id === 'string' && /-safe-bottom$/i.test(node.id))
  );
}

function hasBottomSafeAreaDescendant(node: SchemaNode): boolean {
  if (isBottomSafeAreaNode(node)) return true;
  if (!Array.isArray(node.children)) return false;
  return node.children.some(
    (child: unknown) =>
      Boolean(child) &&
      typeof child === 'object' &&
      hasBottomSafeAreaDescendant(child as SchemaNode),
  );
}

/**
 * Strips the in-page mobile top SafeArea and header bar when running inside the
 * native mobile shell so the native navigation bar does not duplicate them, and
 * ensures bottom SafeArea spacing is present above the system gesture bar.
 */
export function stripMobileNativeShellHeader(
  body: SchemaNode | SchemaNode[],
): SchemaNode | SchemaNode[] {
  const isArrayInput = Array.isArray(body);
  const bodyArray: SchemaNode[] = isArrayInput ? body : [body];
  const direct = stripLeadingHeaderNodes(bodyArray);
  if (direct.nodes !== bodyArray) {
    return isArrayInput ? direct.nodes : (direct.nodes[0] ?? body);
  }
  if (bodyArray.length !== 1) {
    return body;
  }
  const root = bodyArray[0];
  if (!root || root.component !== 'Container' || !Array.isArray(root.children)) {
    return body;
  }
  const nestedNodes = root.children.filter(
    (child: unknown): child is SchemaNode => Boolean(child) && typeof child === 'object',
  );
  if (nestedNodes.length !== root.children.length) {
    return body;
  }
  const nested = stripLeadingHeaderNodes(nestedNodes);
  const lastRemaining = nested.nodes[nested.nodes.length - 1];
  const hasBottomSafeArea = Boolean(lastRemaining && hasBottomSafeAreaDescendant(lastRemaining));
  if (nested.nodes === nestedNodes && hasBottomSafeArea) {
    return body;
  }
  const firstRemaining = nested.nodes[0];
  const firstMargin =
    firstRemaining && firstRemaining.props?.style && typeof firstRemaining.props.style === 'object'
      ? (firstRemaining.props.style as Record<string, unknown>).margin
      : undefined;
  const needsTopGap =
    nested.strippedHeader &&
    typeof firstMargin === 'string' &&
    /^0(?:\s|$)/.test(firstMargin.trim());
  const rootStyle: Record<string, PropValue> =
    root.props?.style && typeof root.props.style === 'object' && !Array.isArray(root.props.style)
      ? { ...(root.props.style as Record<string, PropValue>) }
      : {};
  if (needsTopGap && rootStyle.paddingTop === undefined && rootStyle.padding === undefined) {
    rootStyle.paddingTop = 12;
  }
  const nextChildren = hasBottomSafeArea
    ? nested.nodes
    : [
        ...nested.nodes,
        {
          id: `${typeof root.id === 'string' && root.id ? root.id : 'mobile-root'}-safe-bottom`,
          component: 'SafeArea',
          props: { position: 'bottom' },
        },
      ];
  const updatedRoot: SchemaNode = {
    ...root,
    props: {
      ...(root.props ?? {}),
      ...(Object.keys(rootStyle).length > 0 ? { style: rootStyle } : {}),
    },
    children: nextChildren,
  };
  return isArrayInput ? [updatedRoot] : updatedRoot;
}

function readShellCookie(): string {
  const match = document.cookie.match(/(?:^|; )locodeShell=([^;]*)/);
  if (!match?.[1]) return '';
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return '';
  }
}

/** Copies the native shell cookie into the runtime token store, then removes the cookie. */
export function applyNativeShellSession(): boolean {
  const token = readShellCookie();
  if (!token) return false;
  let cache: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      cache = parsed as Record<string, unknown>;
    }
  } catch {
    cache = {};
  }
  cache.accessToken = token;
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  document.cookie = 'locodeShell=; Max-Age=0; path=/';
  return true;
}

/** The shell cookie can land after the document starts. Wait only for shell-opened pages. */
export async function waitForNativeShellSession(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  if (params.get(SHELL_QUERY) !== '1') return;
  if (applyNativeShellSession()) return;
  const deadline = Date.now() + 1500;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (applyNativeShellSession()) return;
  }
}
