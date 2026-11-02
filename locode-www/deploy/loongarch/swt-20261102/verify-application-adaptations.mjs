import fs from 'node:fs';
import { createHash } from 'node:crypto';

const recipe = JSON.parse(fs.readFileSync(new URL('./application-adaptations.json', import.meta.url)));
const canonical = value => JSON.stringify(value, (_key, item) =>
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const hash = value => createHash('sha256').update(canonical(value)).digest('hex');
const read = (value, pointer) => pointer.split('/').slice(1)
  .reduce((item, key) => item?.[key.replace(/~1/g, '/').replace(/~0/g, '~')], value);

// This entry point only reads. The recipe records exact scope and before/after hashes;
// normal native draft/publication controls remain responsible for any future writes.
const [mode, argument] = process.argv.slice(2);
let failures = 0;
if (mode === '--offline-baselines') {
  const baselines = JSON.parse(fs.readFileSync(argument, 'utf8'));
  for (const artifact of recipe.artifacts) {
    const source = baselines.find(item => item.kind === artifact.kind && item.id === artifact.id);
    if (!source) throw new Error(`Missing baseline ${artifact.id}`);
    for (const change of artifact.changes) {
      const before = read(source.before, change.path);
      let after = before;
      if (hash(before) !== change.beforeSHA256) throw new Error(`Baseline mismatch ${artifact.id}${change.path}`);
      if (change.kind === 'text') {
        for (const splice of [...change.splices].reverse()) {
          after = after.slice(0, splice.atUtf16) + splice.insert + after.slice(splice.atUtf16 + splice.deleteUtf16);
        }
      } else after = change.after;
      if (hash(after) !== change.afterSHA256 || hash(read(source.after, change.path)) !== change.afterSHA256)
        throw new Error(`Recorded transformation mismatch ${artifact.id}${change.path}`);
    }
  }
  console.log(JSON.stringify({ artifacts: recipe.artifacts.length, transformationsVerified: true, writes: false }));
} else {
  const origin = new URL(mode);
  if (origin.protocol !== 'https:' || origin.hostname !== '192.168.137.12')
    throw new Error('Use the verified native HTTPS origin 192.168.137.12.');
  const cookie = fs.readFileSync(argument, 'utf8').trim();
  for (const artifact of recipe.artifacts) {
    const route = artifact.kind === 'api' ? '/dde/info/draft/' : '/page/info/draft/';
    const response = await fetch(origin.origin + '/locode2/api' + route + artifact.id, {
      headers: { cookie }, signal: AbortSignal.timeout(30000),
    });
    const envelope = await response.json();
    if (!response.ok || envelope.code !== 0) throw new Error(`Read failed ${artifact.id}: ${envelope.code}`);
    const data = envelope.data;
    if (data.applicationId !== recipe.applicationId || data.topUnit !== recipe.topUnit)
      throw new Error(`Scope mismatch ${artifact.id}`);
    const mismatches = artifact.changes.filter(change => hash(read(data, change.path)) !== change.afterSHA256).length;
    failures += mismatches;
    console.log(JSON.stringify({ kind: artifact.kind, id: artifact.id, checkedLeaves: artifact.changes.length, mismatches }));
  }
  console.log(JSON.stringify({ artifacts: recipe.artifacts.length, mismatches: failures, writes: false }));
  if (failures) process.exitCode = 1;
}
