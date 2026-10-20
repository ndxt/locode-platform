#!/usr/bin/env node

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join, normalize, relative } from 'node:path';

const root = process.argv[2] ?? 'skills';
const normalizedRoot = normalize(root);

const textExtensions = new Set(['.md', '.json']);
const allowedNegativeWords = [
  'do not',
  "don't",
  'never',
  'not ',
  'no ',
  'invalid',
  'forbid',
  '禁止',
  '不要',
  '不能',
  '不得',
  '不应',
  '无 ',
  'only when',
  'explicit',
  '显式',
  '明确',
];

const explicitBatchFiles = [/batch-selection\.md$/i];
const componentContractFiles = [/references[\\/]+components[\\/]/i];
const pageActionExpressionFiles = [/page-callgateway-map\.md$/i];
const pageEventContractFiles = [/page-schema\.md$/i, /runtime-context\.md$/i];

function walk(dir) {
  const entries = [];
  for (const name of readdirSync(dir)) {
    const fullPath = join(dir, name);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      entries.push(...walk(fullPath));
    } else if (textExtensions.has(extname(name))) {
      entries.push(fullPath);
    }
  }
  return entries;
}

function rel(file) {
  return relative(normalizedRoot, file).replace(/\\/g, '/');
}

function isNegativeLine(line) {
  const lower = line.toLowerCase();
  return allowedNegativeWords.some((word) => lower.includes(word));
}

function isNegativeContext(lines, index) {
  return isNegativeLine(
    [lines[index - 1] ?? '', lines[index] ?? '', lines[index + 1] ?? ''].join(' '),
  );
}

function isApiContext(file) {
  const path = rel(file);
  return (
    path.startsWith('locode-api/') || /\.api\.json$/i.test(path) || /api-crud\.md$/i.test(path)
  );
}

function isExampleJson(file) {
  const path = rel(file);
  return /references\/examples\/.+\.json$/i.test(path);
}

function isDetailContext(file) {
  const path = rel(file);
  return /(detail|get)(?:-[^/]*)?\.(?:api\.json|page\.json|json|md)$/i.test(path);
}

function allowBatchTerms(file, line) {
  const path = rel(file);
  return (
    explicitBatchFiles.some((pattern) => pattern.test(path)) ||
    componentContractFiles.some((pattern) => pattern.test(path)) ||
    pageEventContractFiles.some((pattern) => pattern.test(path)) ||
    isNegativeLine(line)
  );
}

function addIssue(issues, file, lineNumber, message, line) {
  issues.push({
    file: rel(file),
    lineNumber,
    message,
    line: line.trim(),
  });
}

const issues = [];

for (const file of walk(normalizedRoot)) {
  const path = rel(file);
  if (basename(file) === 'validate-skill-content.mjs') continue;
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);

  lines.forEach((line, index) => {
    const lineNumber = index + 1;

    if (/\bmcp__locode_(?:progress__\w+|plan__(?:read|stage)|plan_host__bind_plan)\b/.test(line)) {
      addIssue(
        issues,
        file,
        lineNumber,
        'retired plan execution tool appears in active skill content',
        line,
      );
    }

    if (/^\s*```(?:locode-progress|task-requirements)\b/.test(line)) {
      addIssue(
        issues,
        file,
        lineNumber,
        'plan examples must use ordinary Markdown instead of embedded execution JSON',
        line,
      );
    }

    if (/\b(?:requirementSource|requirementIds|requirementAllocations)\b/.test(line)) {
      addIssue(
        issues,
        file,
        lineNumber,
        'retired machine requirement control appears in active skill content',
        line,
      );
    }

    if (/TodoWrite[^\n]*\bcheckpoint\b|\bcheckpoint\b[^\n]*TodoWrite|"checkpoint"\s*:/.test(line)) {
      addIssue(
        issues,
        file,
        lineNumber,
        'retired model stopping control appears in active skill content',
        line,
      );
    }

    if (/\brequest\.(body|query)\b/.test(line) && !isNegativeContext(lines, index)) {
      addIssue(
        issues,
        file,
        lineNumber,
        'legacy request.body/request.query appears in positive skill content',
        line,
      );
    }

    if (
      /userName_like|propertyName_like|\b_like\b/.test(line) &&
      !isNegativeContext(lines, index)
    ) {
      addIssue(issues, file, lineNumber, 'legacy _like suffix appears in positive content', line);
    }

    if (
      isApiContext(file) &&
      !pageActionExpressionFiles.some((pattern) => pattern.test(path)) &&
      /\{\{[^}]+}}/.test(line) &&
      !isNegativeContext(lines, index)
    ) {
      addIssue(issues, file, lineNumber, 'API examples/rules must not use {{ ... }} values', line);
    }

    if (
      isDetailContext(file) &&
      /\b(?:id|userCode)_eq\b/.test(line) &&
      !isNegativeContext(lines, index)
    ) {
      addIssue(
        issues,
        file,
        lineNumber,
        'detail/get examples must not use metadata list filter suffix keys',
        line,
      );
    }

    if (
      /(?:node_[A-Za-z0-9_]+|node-[A-Za-z0-9_-]+)\.result\b/.test(line) &&
      !isNegativeContext(lines, index)
    ) {
      addIssue(issues, file, lineNumber, 'End return examples must use node id, not .result', line);
    }

    if (isExampleJson(file) && /\bparams\.id\b|\{\s*id\s*:/.test(line)) {
      addIssue(
        issues,
        file,
        lineNumber,
        'golden page examples must use real primary key params',
        line,
      );
    }

    if (
      /(批量删除|rowSelection|selectedRowKeys|selectedRows|handleBatchDelete)/.test(line) &&
      !allowBatchTerms(file, line) &&
      !isNegativeContext(lines, index)
    ) {
      addIssue(
        issues,
        file,
        lineNumber,
        'batch-selection terms must be opt-in or negative guidance only',
        line,
      );
    }
  });
}

if (issues.length > 0) {
  console.error(`Skill content validation failed: ${issues.length} issue(s).`);
  for (const issue of issues) {
    console.error(`${issue.file}:${issue.lineNumber}: ${issue.message}`);
    console.error(`  ${issue.line}`);
  }
  process.exit(1);
}

console.log(`Skill content validation passed for ${normalizedRoot}`);
