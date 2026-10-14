// Explicit private acceptance credentials; never extract configuration from Markdown.
export function acceptanceAccount(role = 'admin') {
  const prefix = role === 'admin' ? 'ONTOLOGY_ADMIN' : `ONTOLOGY_${role}`;
  const username = process.env[`${prefix}_USERNAME`];
  const password = process.env[`${prefix}_PASSWORD`];
  if (!username || !password) throw new Error(`Set ${prefix}_USERNAME and ${prefix}_PASSWORD before running acceptance`);
  return [null, username, password];
}
