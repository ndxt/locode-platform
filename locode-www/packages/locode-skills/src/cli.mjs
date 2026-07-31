#!/usr/bin/env node
import { inspectInstallation, installSkills, loadManifest, removeSkills } from './index.mjs';

const [command = 'status', ...args] = process.argv.slice(2);
const valueAfter = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const client = valueAfter('--client') ?? 'codex';
const json = args.includes('--json');
const migrateKnownLegacy = args.includes('--migrate-known-legacy');
try {
  if (command === 'install' || command === 'update') {
    console.log(JSON.stringify(await installSkills({ client, migrateKnownLegacy }), null, 2));
  } else if (command === 'status' || command === 'doctor') {
    const result = await inspectInstallation({ client });
    if (json) console.log(JSON.stringify(result, null, 2));
    else {
      if (client === 'all') {
        console.log(
          `${result.ok ? 'ok' : 'failed'}  @locode2/skills ${loadManifest().bundleVersion} (all)`,
        );
        for (const item of result.results)
          console.log(`${item.ok ? 'ok' : 'failed'}  ${item.client} -> ${item.target}`);
      } else {
        console.log(
          `${result.ok ? 'ok' : 'failed'}  @locode2/skills ${loadManifest().bundleVersion} (${client})`,
        );
        console.log(`target  ${result.target}`);
        for (const skill of result.installed)
          console.log(
            `${skill.current ? 'ok' : skill.present ? 'stale' : 'missing'}  ${skill.name}`,
          );
        for (const conflict of result.conflicts) console.log(`conflict  ${conflict.path}`);
      }
    }
    if (command === 'doctor' && !result.ok) process.exitCode = 1;
  } else if (command === 'remove') {
    console.log(JSON.stringify(await removeSkills({ client }), null, 2));
  } else {
    throw new Error(
      '用法：install|update|status|doctor|remove --client codex|opencode|claude-code|all',
    );
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
