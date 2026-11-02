#!/usr/bin/env node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { validateDocument } from './document-validation.mjs';

const root = process.argv[2];
if (!root) {
  console.error('Usage: node validate-locode-json.mjs <file-or-directory>');
  process.exit(1);
}

function jsonFiles(target) {
  const stat = statSync(target);
  if (stat.isFile()) return target.endsWith('.json') ? [target] : [];
  if (!stat.isDirectory()) return [];
  return readdirSync(target, { withFileTypes: true }).flatMap((entry) => {
    if (
      entry.name.startsWith('.') ||
      ['node_modules', 'dist', 'build', 'coverage'].includes(entry.name)
    )
      return [];
    return jsonFiles(path.join(target, entry.name));
  });
}

function documentKind(file, content) {
  if (file.endsWith('.api.json') || content?.type === 'api-gateway') return 'api';
  if (file.endsWith('.flow.json') || content?.type === 'workflow-flow') return 'flow';
  if (file.endsWith('.mobile.json') || content?.surface === 'mobile') return 'mobile';
  if (
    file.endsWith('.page.json') ||
    (content !== null && typeof content === 'object' && 'body' in content)
  )
    return 'page';
  return undefined;
}

try {
  const reports = [];
  const failures = [];
  for (const file of jsonFiles(path.resolve(root))) {
    try {
      const content = JSON.parse(readFileSync(file, 'utf8'));
      const kind = documentKind(file, content);
      if (kind) reports.push({ file, kind, issues: validateDocument({ kind, content }) });
    } catch (error) {
      failures.push({ file, message: error instanceof Error ? error.message : String(error) });
    }
  }
  console.log(
    JSON.stringify(
      {
        files: reports.length,
        issueCount: reports.reduce((sum, report) => sum + report.issues.length, 0),
        reports,
        failures,
      },
      null,
      2,
    ),
  );
  // Diagnostics are reminders. Only inability to read/parse/check the input is a command failure.
  if (failures.length) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
