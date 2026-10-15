import type { FileType } from '@shenbi/editor-core';
import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Braces,
  ClipboardList,
  Database,
  FileCode,
  FileText,
  Plug,
  Smartphone,
  Waypoints,
  Workflow,
} from 'lucide-react';

/**
 * Single source of truth for explorer file-type entries.
 *
 * One registry drives BOTH the "new file" creation menus and the view-filter
 * dropdown. `key` uniquely identifies a menu entry and doubles as the
 * filter-state value (e.g. 'page', 'db', 'md:requirement', 'md:plan').
 */
export interface ExplorerTypeEntry {
  /** Unique menu entry key; also used as the filter-state value. */
  key: string;
  fileType: FileType;
  /** Optional doc subtype (currently only used to split md documents). */
  docType?: string | undefined;
  /** i18n key inside the `pluginFiles` namespace used for menu labels. */
  labelKey: string;
  /** i18n key for the "active filter" toolbar indicator tooltip. */
  activeLabelKey: string;
  /** zh-CN fallback label when the i18n key is missing. */
  labelZh: string;
  /** en-US fallback label. */
  labelEn: string;
  icon: LucideIcon;
  /** Inline CSS color, consistent across tree rows and menus. */
  color: string;
  creatable: boolean;
  filterable: boolean;
}

const PLAN_AND_TABLE_ICON_COLOR = '#facc15';

export const EXPLORER_TYPE_REGISTRY: readonly ExplorerTypeEntry[] = [
  {
    key: 'ontology',
    fileType: 'ontology',
    labelKey: 'filter.ontology',
    activeLabelKey: 'filter.activeOntology',
    labelZh: '模型',
    labelEn: 'Model',
    icon: Waypoints,
    color: '#2dd4bf',
    creatable: true,
    filterable: true,
  },
  {
    key: 'page',
    fileType: 'page',
    labelKey: 'filter.page',
    activeLabelKey: 'filter.activePage',
    labelZh: '页面',
    labelEn: 'Page',
    icon: FileCode,
    color: '#519aba',
    creatable: true,
    filterable: true,
  },
  {
    key: 'api',
    fileType: 'api',
    labelKey: 'filter.api',
    activeLabelKey: 'filter.activeApi',
    labelZh: 'API',
    labelEn: 'API',
    icon: Plug,
    color: 'color-mix(in srgb, #16a34a 75%, var(--text-primary, #fff) 25%)',
    creatable: true,
    filterable: true,
  },
  {
    key: 'md:requirement',
    fileType: 'md',
    docType: 'requirement',
    labelKey: 'filter.requirement',
    activeLabelKey: 'filter.activeRequirement',
    labelZh: '普通文档',
    labelEn: 'Document',
    icon: FileText,
    color: '#38bdf8',
    creatable: true,
    filterable: true,
  },
  {
    key: 'md:plan',
    fileType: 'md',
    docType: 'plan',
    labelKey: 'filter.plan',
    activeLabelKey: 'filter.activePlan',
    labelZh: '计划',
    labelEn: 'Plan',
    icon: ClipboardList,
    color: PLAN_AND_TABLE_ICON_COLOR,
    creatable: true,
    filterable: true,
  },
  {
    key: 'flow',
    fileType: 'flow',
    labelKey: 'filter.flow',
    activeLabelKey: 'filter.activeFlow',
    labelZh: '流程',
    labelEn: 'Flow',
    icon: Workflow,
    color: '#c084fc',
    creatable: true,
    filterable: true,
  },
  {
    key: 'db',
    fileType: 'db',
    labelKey: 'filter.db',
    activeLabelKey: 'filter.activeDb',
    labelZh: '表结构',
    labelEn: 'Table design',
    icon: Database,
    color: PLAN_AND_TABLE_ICON_COLOR,
    creatable: true,
    filterable: true,
  },
  {
    key: 'mobile',
    fileType: 'mobile',
    labelKey: 'filter.mobile',
    activeLabelKey: 'filter.activeMobile',
    labelZh: '手机',
    labelEn: 'Mobile',
    icon: Smartphone,
    color: '#818cf8',
    creatable: true,
    filterable: true,
  },
  {
    key: 'react-page',
    fileType: 'react-page',
    labelKey: 'filter.reactPage',
    activeLabelKey: 'filter.activeReactPage',
    labelZh: 'React 页面',
    labelEn: 'React Page',
    icon: Braces,
    color: '#22d3ee',
    creatable: true,
    filterable: true,
  },
  {
    key: 'react-page-module',
    fileType: 'react-page-module',
    labelKey: 'filter.reactModule',
    activeLabelKey: 'filter.activeReactModule',
    labelZh: 'React 模块',
    labelEn: 'React Module',
    icon: Braces,
    color: '#67e8f9',
    creatable: true,
    filterable: true,
  },
  {
    key: 'dict',
    fileType: 'dict',
    labelKey: 'filter.dict',
    activeLabelKey: 'filter.activeDict',
    labelZh: '字典',
    labelEn: 'Dict',
    icon: BookOpen,
    color: '#fb923c',
    creatable: false,
    filterable: false,
  },
];

/** Entries shown in the "new file" menus, in registry order. */
export const CREATABLE_TYPES: readonly ExplorerTypeEntry[] = EXPLORER_TYPE_REGISTRY.filter(
  (entry) => entry.creatable,
);

/** Entries shown in the view-filter dropdown, in registry order. */
export const FILTERABLE_TYPES: readonly ExplorerTypeEntry[] = EXPLORER_TYPE_REGISTRY.filter(
  (entry) => entry.filterable,
);

const ENTRY_BY_KEY = new Map(EXPLORER_TYPE_REGISTRY.map((entry) => [entry.key, entry]));

export function getExplorerEntry(key: string | undefined): ExplorerTypeEntry | undefined {
  return key ? ENTRY_BY_KEY.get(key) : undefined;
}

/**
 * Sort order keyed by registry key. md subtypes stay adjacent because they
 * follow registry order ('md:requirement' directly before 'md:plan').
 */
export const EXPLORER_TYPE_ORDER: Readonly<Record<string, number>> = Object.fromEntries(
  EXPLORER_TYPE_REGISTRY.map((entry, index) => [entry.key, index + 1]),
);

/** Default docType assumed for legacy md files that carry no docType. */
export const DEFAULT_MD_DOC_TYPE = 'requirement';

/**
 * Resolve the registry key a file node belongs to. Legacy md files without a
 * docType are treated as requirement documents.
 */
export function getExplorerKeyForFile(
  fileType: string | undefined,
  docType?: string | null,
): string | undefined {
  if (!fileType) return undefined;
  if (fileType === 'md') {
    return (docType ?? DEFAULT_MD_DOC_TYPE) === 'plan' ? 'md:plan' : 'md:requirement';
  }
  const entry = EXPLORER_TYPE_REGISTRY.find(
    (item) => item.fileType === fileType && item.docType === undefined,
  );
  return entry?.key;
}

/** Type-sort order for a file node; unknown types sort last. */
export function getExplorerTypeOrder(
  fileType: string | undefined,
  docType?: string | null,
): number {
  const key = getExplorerKeyForFile(fileType, docType);
  return key ? (EXPLORER_TYPE_ORDER[key] ?? 99) : 99;
}

/** Whether a tree node belongs to the given registry entry. */
export function nodeMatchesExplorerEntry(
  node: { fileType?: string | undefined; docType?: string | undefined },
  entry: ExplorerTypeEntry,
): boolean {
  if (node.fileType !== entry.fileType) return false;
  if (entry.docType === undefined) return true;
  return (node.docType ?? DEFAULT_MD_DOC_TYPE) === entry.docType;
}

const DEFAULT_ICON = FileCode;
const DEFAULT_COLOR = '#519aba';

function resolveEntryFor(
  fileType: string | undefined,
  docType?: string | null,
): ExplorerTypeEntry | undefined {
  if (!fileType) return undefined;
  if (fileType === 'md') {
    return getExplorerEntry(getExplorerKeyForFile(fileType, docType));
  }
  return EXPLORER_TYPE_REGISTRY.find(
    (item) => item.fileType === fileType && item.docType === undefined,
  );
}

/** Icon for a file node (docType-aware, e.g. md plan documents). */
export function getFileIcon(fileType?: FileType | string, docType?: string | null): LucideIcon {
  return resolveEntryFor(fileType, docType)?.icon ?? DEFAULT_ICON;
}

/** Inline CSS color for a file node icon (docType-aware). */
export function getFileColor(fileType?: FileType | string, docType?: string | null): string {
  return resolveEntryFor(fileType, docType)?.color ?? DEFAULT_COLOR;
}
