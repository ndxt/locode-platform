/** Application page roles have stable builtin IDs or real platform page resource IDs. */
export type ApplicationPageRole = 'login' | 'framework';

export function buildGatewayRunPath(apiId: string, draftPreview = false): string {
  return `/dde/${draftPreview ? 'runDraft' : 'run'}/${apiId}`;
}

export interface ApplicationPageReference {
  source: 'builtin' | 'platform';
  id: string;
}

export interface BuiltinApplicationPage {
  id: string;
  role: ApplicationPageRole;
  nameKey: string;
  descriptionKey: string;
}

export const ASSISTANT_FRAMEWORK_ID = 'framework-assistant';

export const BUILTIN_APPLICATION_PAGES: readonly BuiltinApplicationPage[] = [
  {
    id: 'login-default',
    role: 'login',
    nameKey: 'builtinPages.loginDefault.name',
    descriptionKey: 'builtinPages.loginDefault.description',
  },
  {
    id: 'framework-default',
    role: 'framework',
    nameKey: 'builtinPages.frameworkDefault.name',
    descriptionKey: 'builtinPages.frameworkDefault.description',
  },
  {
    id: ASSISTANT_FRAMEWORK_ID,
    role: 'framework',
    nameKey: 'builtinPages.frameworkAssistant.name',
    descriptionKey: 'builtinPages.frameworkAssistant.description',
  },
];

export const DEFAULT_LOGIN_PAGE_REFERENCE: ApplicationPageReference = {
  source: 'builtin',
  id: 'login-default',
};

export const DEFAULT_FRAMEWORK_PAGE_REFERENCE: ApplicationPageReference = {
  source: 'builtin',
  id: 'framework-default',
};

export function isAssistantFramework(reference: ApplicationPageReference | undefined): boolean {
  return reference?.source === 'builtin' && reference.id === ASSISTANT_FRAMEWORK_ID;
}

export function getBuiltinApplicationPages(
  role: ApplicationPageRole,
): readonly BuiltinApplicationPage[] {
  return BUILTIN_APPLICATION_PAGES.filter((page) => page.role === role);
}

/** Only the current source/id object contract is accepted. */
export function readApplicationPageReference(value: unknown): ApplicationPageReference | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (record.source !== 'builtin' && record.source !== 'platform') return undefined;
  if (typeof record.id !== 'string' || !record.id.trim() || record.id !== record.id.trim()) {
    return undefined;
  }
  if (Object.keys(record).some((key) => key !== 'source' && key !== 'id')) return undefined;
  return { source: record.source, id: record.id };
}

export function isBuiltinApplicationPageReference(
  reference: ApplicationPageReference,
  role: ApplicationPageRole,
): boolean {
  return (
    reference.source === 'builtin' &&
    getBuiltinApplicationPages(role).some((page) => page.id === reference.id)
  );
}
