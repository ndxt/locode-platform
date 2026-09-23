/** Summaries never authorize execution or represent a verified business completion. */
export function workItemStatus(value: unknown, policyDigest: string, now: string): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'history';
  const work = value as Record<string, any>;
  const form = work.form;
  const busy =
    typeof work.turnLeaseUntil === 'string' && Date.parse(work.turnLeaseUntil) > Date.parse(now);
  // An unresolved dispatch must remain visible even after expiry or a policy change.
  if (form?.executionStatus === 'unknown') return 'unknown';
  if (form?.executionStatus === 'submitting') return busy ? 'submitting' : 'unknown';
  if (work.policyDigest && work.policyDigest !== policyDigest) return 'configuration_changed';
  if (busy) return 'responding';
  if (form?.executionStatus === 'received') {
    if (typeof form.resultCode !== 'number') return 'unknown';
    if (form.resultCode !== 0) return 'rejected';
    return form.asyncRun === true ? 'accepted' : 'receipt';
  }
  if (form) {
    if (
      !Number.isFinite(Date.parse(form.expiresAt)) ||
      Date.parse(form.expiresAt) <= Date.parse(now)
    )
      return 'expired';
    return form.parameterStatus === 'ready'
      ? 'ready'
      : form.parameterStatus === 'needs_input'
        ? 'needs_input'
        : 'draft';
  }
  return work.turnLeaseUntil ? 'interrupted' : 'conversation';
}
