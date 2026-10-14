/** Explicit private configuration for the historical TestOnt01 acceptance tools. */
function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} explicitly before running acceptance tools`);
  return value;
}

export function acceptanceAccount(role: string): [string, string, string] {
  if (!/^(admin|[A-D])$/.test(role)) throw new Error('Unknown acceptance role');
  const prefix = `LOCODE_ACCEPTANCE_${role.toUpperCase()}`;
  return [role, required(`${prefix}_USERNAME`), required(`${prefix}_PASSWORD`)];
}

export function acceptanceUserCode(role: string): string {
  if (!/^[A-D]$/.test(role)) throw new Error('Unknown acceptance role');
  return required(`LOCODE_ACCEPTANCE_${role}_USER_CODE`);
}

export function acceptanceBaseUrl(): string {
  const url = new URL(required('LOCODE_ACCEPTANCE_BASE_URL'));
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw new Error('LOCODE_ACCEPTANCE_BASE_URL must be an HTTP origin without credentials');
  }
  return url.origin;
}
