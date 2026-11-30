export const LOCODE_RUNTIME_PREVIEW_QUERY_KEY = '__locodePreview';
export const LOCODE_RUNTIME_DRAFT_PREVIEW_VALUE = 'draft';

export function isLocodeRuntimeDraftPreviewSearch(search: string): boolean {
  return (
    new URLSearchParams(search).get(LOCODE_RUNTIME_PREVIEW_QUERY_KEY) ===
    LOCODE_RUNTIME_DRAFT_PREVIEW_VALUE
  );
}

export function buildLocodeRuntimeDraftPreviewSearch(enabled: boolean): string {
  if (!enabled) {
    return '';
  }
  const params = new URLSearchParams();
  params.set(LOCODE_RUNTIME_PREVIEW_QUERY_KEY, LOCODE_RUNTIME_DRAFT_PREVIEW_VALUE);
  return `?${params.toString()}`;
}

export function appendLocodeRuntimeDraftPreviewParam(
  params: URLSearchParams,
  enabled: boolean,
): void {
  if (enabled) {
    params.set(LOCODE_RUNTIME_PREVIEW_QUERY_KEY, LOCODE_RUNTIME_DRAFT_PREVIEW_VALUE);
  }
}
