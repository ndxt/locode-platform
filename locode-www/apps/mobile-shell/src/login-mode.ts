import type { LdapDirectoryOption, LoginMode } from './api';

/** An available enterprise directory is the default; only an explicit current-page choice overrides it. */
export function resolveLoginMode(
  directories: readonly LdapDirectoryOption[],
  selected: LoginMode = 'ldap',
): LoginMode {
  return directories.length > 0 && selected === 'ldap' ? 'ldap' : 'password';
}
