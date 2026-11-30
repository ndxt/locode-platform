import type { ComponentType } from 'react';
import type { ChatProps } from '@shenbi/im/runtime-chat';

export interface Host {
  requestApi<T>(
    path: string,
    options?: {
      method?: string;
      query?: Record<string, unknown>;
      body?: unknown;
      signal?: AbortSignal;
    },
  ): Promise<T>;
  im: Pick<ChatProps, 'request' | 'endpoint' | 'tokenProvider' | 'fileUrlResolver'>;
  loadMcpSetup(): Promise<{ default: ComponentType<{ onClose: () => void }> }>;
  request<T>(action: string, input: object, signal?: AbortSignal): Promise<T>;
  portalBase: string;
  logoUrl: string;
}
export type Dim = 'industry' | 'business';
export const customerFacets = {
  customerType: {
    field: 'organizationType',
    label: '组织类型',
    values: {
      government: '政府机关',
      'public-institution': '事业单位',
      enterprise: '企业',
      other: '其他',
    },
  },
  customerOwnership: {
    field: 'ownership',
    label: '企业所有制',
    values: { 'state-owned': '国有', private: '民营', other: '其他' },
  },
  customerSize: {
    field: 'size',
    label: '企业规模',
    values: { large: '大型企业', sme: '中小企业' },
  },
} as const;
export type CustomerFacet = keyof typeof customerFacets;
export interface CustomerContext {
  organizationType: keyof typeof customerFacets.customerType.values;
  ownership?: keyof typeof customerFacets.customerOwnership.values;
  size?: keyof typeof customerFacets.customerSize.values;
}
export const kinds = {
  term: '术语',
  'business-rule': '业务规则',
  'business-pattern': '业务模式',
  'ontology-fragment': '参考本体',
  'table-pattern': '表设计',
  'acceptance-method': '验收方法',
} as const;
export const targets = { requirement: '需求', ontology: '本体', 'table-design': '表设计' } as const;
export const sourceRoles = {
  primary: '直接依据',
  transition: '过渡依据',
  context: '背景依据',
} as const;
export type SourceMatch = 'applicable' | 'related';
export type Validity = { mode: 'period' | 'reference' | 'unknown'; from?: string; until?: string };
/** Historical published references can lack conclusion-level annotations. */
export interface SourceRef {
  ref: string;
  anchor: string;
  contentHash?: string;
  supports?: string[];
  claim?: string;
  role?: keyof typeof sourceRoles;
  subjects?: string[];
  validity?: Validity;
}
export const statuses = {
  draft: '草稿',
  published: '已发布',
  withdrawn: '已撤回',
};
export interface Tag {
  dimension: Dim;
  tagId: string;
  label: string;
  aliases: string[];
}
export interface Entry {
  schemaVersion: string;
  entryId: string;
  version: string;
  title: string;
  summary: string;
  bodyMarkdown: string;
  kind: keyof typeof kinds;
  aliases: string[];
  tags: Record<Dim, string[]>;
  customerContext?: CustomerContext;
  sourceRegion?: string;
  applicability: {
    conditions: string[];
    exceptions: string[];
    validity: Validity;
  };
  details: Record<string, unknown>;
  generationTargets: (keyof typeof targets)[];
  generationGuidance: Record<string, string>;
  sourceRefs: SourceRef[];
  openQuestions: string[];
  relations: { type: string; ref: string }[];
}
export interface Source {
  schemaVersion: string;
  sourceId: string;
  version: string;
  sourceKind: string;
  title: string;
  anchors: { id: string; locator: string; text?: string }[];
  issuer?: string;
  documentNumber?: string;
  documentNumberStatus?: 'unnumbered';
  publishedOn?: string;
  officialUrl?: string;
}
export interface Summary {
  ref: string;
  contentHash: string;
  entry: Pick<Entry, 'entryId' | 'version' | 'title' | 'summary' | 'kind' | 'tags'>;
  tagDefinitions: Pick<Tag, 'dimension' | 'tagId' | 'label'>[];
  matchReasons?: string[];
  sourceMatch?: SourceMatch;
  entryDateMatch?: 'in-period' | 'out-of-period' | 'unknown';
  entryValidity?: Validity;
  matchedSourceRefs?: (SourceRef & {
    match?: SourceMatch;
    reasons?: string[];
    entryValidity?: Validity;
    documentNumber?: string;
    documentNumberStatus?: 'unnumbered';
    locator?: string;
  })[];
}
export interface SearchResult {
  items: Summary[];
  total: number;
  nextCursor?: string;
  watermark: number;
  confirmedSeq: number;
}
export interface PublicRecord extends Summary {
  entry: Entry;
  tagDefinitions: Tag[];
  sources: Source[];
  historyUrl?: string;
}
export type FacetKey = Dim | 'sourceRegion' | 'kind' | 'target' | CustomerFacet;
export type Facets = Record<FacetKey, { value: string; label: string; count: number }[]>;
export interface Identity {
  id: string | null;
  roles: string[];
  actions: string[];
}
export interface Evidence {
  sourceId?: string;
  locator: string;
  excerpt?: string;
  permission: string;
  allowExternalAgent: boolean;
}
export interface Suggestion {
  field: string;
  sourceRef: string;
  anchor: string;
  change: string;
  reason: string;
}
export interface Draft {
  entry: Entry;
  sources: Source[];
  evidence: Evidence;
  rationale: string;
  baseRef?: string | null;
  suggestions?: Suggestion[];
  tagDefinitions?: Tag[];
}
export interface Candidate extends Draft {
  isCurrent?: boolean;
  isWithdrawnHead?: boolean;
  candidateId: string;
  revision: number;
  contentHash: string;
  status: keyof typeof statuses;
  authors: string[];
}
export interface Diff {
  revision: number;
  changes: { field: string; before: unknown; after: unknown }[];
}
