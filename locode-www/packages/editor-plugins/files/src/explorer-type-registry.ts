import type { DocType } from '@shenbi/editor-core';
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
 * filter-state value (e.g. 'page', 'tableDesign', 'requirement', 'plan').
 */
export interface ExplorerTypeEntry {
  /** Unique menu entry key; also used as the filter-state value. */
  key: string;
  docType: DocType;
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

export const EXPLORER_TYPE_REGISTRY: readonly ExplorerTypeEntry[] = [
  {
    key: 'ontology',
    docType: 'ontology',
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
    key: 'ontoCandidate',
    docType: 'ontoCandidate',
    labelKey: 'filter.ontoCandidate',
    activeLabelKey: 'filter.activeOntoCandidate',
    labelZh: '本体候选',
    labelEn: 'Ontology candidate',
    icon: Braces,
    color: '#2dd4bf',
    creatable: false,
    filterable: true,
  },
  {
    key: 'page',
    docType: 'page',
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
    docType: 'api',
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
    key: 'requirement',
    docType: 'requirement',
    labelKey: 'filter.requirement',
    activeLabelKey: 'filter.activeRequirement',
    labelZh: '需求',
    labelEn: 'Requirements',
    icon: FileText,
    color: '#38bdf8',
    creatable: true,
    filterable: true,
  },
  {
    key: 'plan',
    docType: 'plan',
    labelKey: 'filter.plan',
    activeLabelKey: 'filter.activePlan',
    labelZh: '计划',
    labelEn: 'Plan',
    icon: ClipboardList,
    color: '#f97316',
    creatable: true,
    filterable: true,
  },
  {
    key: 'flow',
    docType: 'flow',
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
    key: 'tableDesign',
    docType: 'tableDesign',
    labelKey: 'filter.db',
    activeLabelKey: 'filter.activeDb',
    labelZh: '表结构',
    labelEn: 'Table design',
    icon: Database,
    color: '#facc15',
    creatable: true,
    filterable: true,
  },
  {
    key: 'mobile',
    docType: 'mobile',
    labelKey: 'filter.mobile',
    activeLabelKey: 'filter.activeMobile',
    labelZh: '移动页面',
    labelEn: 'Mobile page',
    icon: Smartphone,
    color: '#818cf8',
    creatable: true,
    filterable: true,
  },
  {
    key: 'react-page',
    docType: 'react-page',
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
    docType: 'react-page-module',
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
    docType: 'dict',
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
 * follow registry order ('requirement' directly before 'plan').
 */
export const EXPLORER_TYPE_ORDER: Readonly<Record<string, number>> = Object.fromEntries(
  EXPLORER_TYPE_REGISTRY.map((entry, index) => [entry.key, index + 1]),
);

/** The semantic document type is also its explorer entry key. */
export function getExplorerKeyForFile(docType: string | undefined): string | undefined {
  return docType && ENTRY_BY_KEY.has(docType) ? docType : undefined;
}

export function getExplorerTypeOrder(docType: string | undefined): number {
  return docType ? (EXPLORER_TYPE_ORDER[docType] ?? 99) : 99;
}

export function nodeMatchesExplorerEntry(
  node: { docType?: string | undefined },
  entry: ExplorerTypeEntry,
): boolean {
  return node.docType === entry.docType;
}

export function getFileIcon(docType?: DocType | string): LucideIcon {
  return getExplorerEntry(docType)?.icon ?? FileCode;
}

export function getFileColor(docType?: DocType | string): string {
  return getExplorerEntry(docType)?.color ?? '#519aba';
}
