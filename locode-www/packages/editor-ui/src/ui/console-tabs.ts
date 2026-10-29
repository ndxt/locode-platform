import type { BottomPanelTabContribution } from '@shenbi/editor-plugin-api';

const contextualTabs: Record<string, readonly string[]> = {
  page: ['problems', 'debug'],
  mobile: ['problems', 'debug'],
  'react-page': ['problems', 'debug'],
  api: ['problems', 'output', 'debug'],
  flow: ['problems'],
  tableDesign: ['problems'],
};
const builtinIds = new Set(['problems', 'output', 'debug', 'resources']);

/** Shared by rendering and host selection so hidden tabs cannot remain active. */
export function getConsoleTabIds(
  docType?: string,
  contributions: readonly BottomPanelTabContribution[] = [],
): string[] {
  if (!docType) {
    return ['resources'];
  }
  const tabs = contributions.filter(
    (tab) => !tab.docTypes || Boolean(docType && tab.docTypes.includes(docType)),
  );
  const contextual = tabs
    .filter((tab) => !builtinIds.has(tab.id) && tab.id !== 'file-version')
    .sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
    .map((tab) => tab.id);
  return [
    ...new Set([
      ...(contextualTabs[docType ?? ''] ?? []),
      ...contextual,
      'resources',
      ...tabs.filter((tab) => tab.id === 'file-version').map((tab) => tab.id),
    ]),
  ];
}
