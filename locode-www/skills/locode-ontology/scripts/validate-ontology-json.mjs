#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { validateOntologySources } from './ontology-validation.mjs';

const args = process.argv.slice(2);
try {
  const target = args[0];
  if (!target || args.length !== 1)
    throw new Error('Usage: node validate-ontology-json.mjs <file-or-directory>');
  function filesAt(input) {
    const resolved = path.resolve(input);
    if (fs.statSync(resolved).isFile()) return [resolved];
    return fs
      .readdirSync(resolved, { withFileTypes: true })
      .flatMap((entry) =>
        entry.isDirectory()
          ? filesAt(path.join(resolved, entry.name))
          : entry.name.endsWith('.ontology.json')
            ? [path.join(resolved, entry.name)]
            : [],
      );
  }
  const files = filesAt(target);
  if (!files.length) throw new Error('No .ontology.json files found.');
  const sources = files.map((file) => {
    const raw = fs.readFileSync(file, 'utf8');
    let group = '';
    try {
      group = JSON.parse(raw)['x-ontology-group'] ?? '';
    } catch {
      /* Shared validator reports malformed JSON. */
    }
    return { fileId: file, name: path.basename(file), group, definition: raw };
  });
  const report = validateOntologySources(sources, {
    locale: 'en-US',
  });
  const errors = report.diagnostics.filter((d) => d.severity === 'error');
  const warnings = report.diagnostics.filter((d) => d.severity === 'warning');
  console.log(
    `Ontology document checks completed with shared rules ${report.rulesVersion}; external artifact verification is on demand.`,
  );
  if (errors.length) console.error(`${errors.length} error(s)`);
  if (warnings.length) console.warn(`${warnings.length} warning(s), requires review`);
  for (const d of report.diagnostics) {
    console.error(`  ${d.severity} · ${d.code} · ${d.path}: ${d.message}`);
    for (const detail of d.source?.details ?? []) console.error(`    ${detail}`);
  }
  if (errors.length) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
