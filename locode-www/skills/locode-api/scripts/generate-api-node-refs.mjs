#!/usr/bin/env node
import fs from 'node:fs';
import { appendUsageLink } from '../../../scripts/skill-reference-notes.mjs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const skillDir = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(skillDir, '..', '..');
const schemaRoot = path.join(repoRoot, 'packages', 'schema');
const typeScriptPath = path.join(repoRoot, 'node_modules', 'typescript');
const outputIndex = process.argv.indexOf('--output-dir');
if (
  outputIndex >= 0 &&
  (!process.argv[outputIndex + 1] || process.argv[outputIndex + 1].startsWith('--'))
) {
  throw new Error('--output-dir requires a directory');
}
const nodesRoot =
  outputIndex >= 0
    ? path.resolve(process.argv[outputIndex + 1])
    : path.join(skillDir, 'references', 'nodes');

const ts = require(typeScriptPath);

function walkMarkdownFiles(root, current = root) {
  if (!fs.existsSync(current)) return [];
  return fs.readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(current, entry.name);
    if (entry.isSymbolicLink())
      throw new Error('Symbolic links are not supported in generated references');
    if (entry.isDirectory()) return walkMarkdownFiles(root, fullPath);
    return entry.isFile() && entry.name.endsWith('.md')
      ? [path.relative(root, fullPath).replaceAll('\\', '/')]
      : [];
  });
}

function rmDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function walkTsFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist')
      continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkTsFiles(fullPath));
      continue;
    }
    if (
      entry.isFile() &&
      entry.name.endsWith('.ts') &&
      !entry.name.endsWith('.d.ts') &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      files.push(fullPath);
    }
  }
  return files;
}

function compileGatewayToTemp() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-api-node-contracts-'));
  const sourceDirs = [
    path.join(schemaRoot, 'types'),
    path.join(schemaRoot, 'contracts', 'gateway'),
  ];
  for (const file of sourceDirs.flatMap(walkTsFiles)) {
    const relative = path.relative(schemaRoot, file);
    const output = path.join(tempRoot, relative).replace(/\.ts$/, '.js');
    fs.mkdirSync(path.dirname(output), { recursive: true });
    const source = fs.readFileSync(file, 'utf8');
    const transpiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: file,
    });
    fs.writeFileSync(output, transpiled.outputText, 'utf8');
  }
  return tempRoot;
}

function safeFileName(value) {
  return String(value || 'uncategorized')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function jsonSummary(value) {
  if (value === undefined) return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text === undefined) return '';
  return text.length > 140 ? `${text.slice(0, 137)}...` : text;
}

function enumSummary(values) {
  if (!Array.isArray(values) || values.length === 0) return '';
  return values
    .map((item) => {
      if (item && typeof item === 'object' && 'value' in item) return String(item.value);
      return String(item);
    })
    .slice(0, 24)
    .join(' | ');
}

function setterSummary(setter) {
  if (!setter) return '';
  if (typeof setter === 'string') return setter;
  const parts = [setter.type].filter(Boolean);
  if (Array.isArray(setter.valueKinds)) parts.push(`valueKinds=${setter.valueKinds.join('|')}`);
  if (setter.commandId) parts.push(`command=${setter.commandId}`);
  return parts.join(', ');
}

function dependsOnSummary(dependsOn) {
  if (!dependsOn) return '';
  return jsonSummary(dependsOn);
}

function propLine(entry) {
  const prop = entry.prop ?? {};
  const parts = [`- \`${entry.key}\`: ${prop.type ?? 'any'}`];
  if (prop.required) parts.push('required');
  if (prop.allowExpression) parts.push('expression');
  if (prop.default !== undefined) parts.push(`default=${jsonSummary(prop.default)}`);
  if (prop.enum) parts.push(`enum=${enumSummary(prop.enum)}`);
  const setter = setterSummary(prop.setter);
  if (setter) parts.push(`setter=${setter}`);
  const dependsOn = dependsOnSummary(prop.dependsOn);
  if (dependsOn) parts.push(`dependsOn=${dependsOn}`);
  const meta = parts.join('; ');
  return prop.description ? `${meta} - ${prop.description}` : meta;
}

function portLine(port) {
  const required = port.required ? '; required' : '';
  const description = port.description ? ` - ${port.description}` : '';
  return `- \`${port.id}\`: ${port.label}; ${port.dataType}${required}${description}`;
}

function writeNodeFile(contract) {
  const category = safeFileName(contract.category);
  const fileName = `${safeFileName(contract.kind ?? contract.nodeType)}.md`;
  const relative = path.join(category, fileName).replace(/\\/g, '/');
  const output = path.join(nodesRoot, relative);
  fs.mkdirSync(path.dirname(output), { recursive: true });

  const lines = [];
  lines.push(`# ${contract.displayNameKey || contract.componentType}`);
  lines.push('');
  lines.push('Source: `packages/schema/contracts/gateway`');
  lines.push('');
  lines.push(`- componentType: \`${contract.componentType}\``);
  lines.push(`- kind: \`${contract.kind ?? contract.nodeType}\``);
  lines.push(`- nodeType: \`${contract.nodeType}\``);
  lines.push(`- category: \`${contract.category || 'uncategorized'}\``);
  if (contract.description) lines.push(`- description: ${contract.description}`);
  if (contract.maxInstances !== undefined) lines.push(`- maxInstances: ${contract.maxInstances}`);
  appendUsageLink(lines, skillDir, relative);
  lines.push('');
  lines.push('## Config Props');
  lines.push('');
  if (Array.isArray(contract.props) && contract.props.length > 0) {
    for (const entry of contract.props) lines.push(propLine(entry));
  } else {
    lines.push('- none');
  }
  lines.push('');
  lines.push('## Ports');
  lines.push('');
  lines.push('### Inputs');
  lines.push('');
  const inputs = contract.ports?.inputs ?? [];
  if (inputs.length > 0) {
    for (const port of inputs) lines.push(portLine(port));
  } else {
    lines.push('- none');
  }
  lines.push('');
  lines.push('### Outputs');
  lines.push('');
  const outputs = contract.ports?.outputs ?? [];
  if (outputs.length > 0) {
    for (const port of outputs) lines.push(portLine(port));
  } else {
    lines.push('- none');
  }
  lines.push('');
  fs.writeFileSync(output, `${lines.join('\n').replace(/\n+$/, '')}\n`, 'utf8');
  return relative;
}

function writeIndex(contracts, fileByKind) {
  const byCategory = new Map();
  for (const contract of contracts) {
    const category = contract.category || 'uncategorized';
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category).push(contract);
  }

  const lines = [];
  lines.push('# Gateway Node Index');
  lines.push('');
  lines.push(
    'Use this catalog to locate an unknown contract. Reuse sufficient current recipe/context; no index-first or per-contract reading checklist is required.',
  );
  lines.push('');
  lines.push(
    `Generated from \`packages/schema/contracts/gateway\`. Total node contracts: ${contracts.length}.`,
  );
  lines.push('');
  for (const [category, categoryContracts] of [...byCategory.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    lines.push(`## ${category}`);
    lines.push('');
    for (const contract of categoryContracts.sort((a, b) =>
      String(a.kind).localeCompare(String(b.kind)),
    )) {
      const kind = contract.kind ?? contract.nodeType;
      const file = fileByKind.get(kind);
      const ports = [
        ...(contract.ports?.inputs ?? []).map((port) => `${port.id}:in:${port.dataType}`),
        ...(contract.ports?.outputs ?? []).map((port) => `${port.id}:out:${port.dataType}`),
      ].join(', ');
      const summary = contract.description || contract.componentType;
      lines.push(`- \`${kind}\` -> \`${file}\` - ${summary}${ports ? `; ports: ${ports}` : ''}`);
    }
    lines.push('');
  }
  fs.writeFileSync(
    path.join(nodesRoot, 'index.md'),
    `${lines.join('\n').replace(/\n+$/, '')}\n`,
    'utf8',
  );
}

function main() {
  const tempRoot = compileGatewayToTemp();
  try {
    const gatewayIndex = require(path.join(tempRoot, 'contracts', 'gateway', 'index.js'));
    const contracts = [...gatewayIndex.gatewayContracts].filter(
      (contract) => contract?.componentType,
    );
    fs.mkdirSync(nodesRoot, { recursive: true });
    const staleFiles = new Set(walkMarkdownFiles(nodesRoot));
    const fileByKind = new Map();
    for (const contract of contracts.sort((a, b) => String(a.kind).localeCompare(String(b.kind)))) {
      const kind = contract.kind ?? contract.nodeType;
      fileByKind.set(kind, writeNodeFile(contract));
    }
    writeIndex(contracts, fileByKind);
    for (const file of staleFiles) {
      if (file === 'index.md' || [...fileByKind.values()].includes(file)) continue;
      fs.rmSync(path.join(nodesRoot, file), { force: true });
    }
    console.log(`Generated ${contracts.length} Gateway node references in ${nodesRoot}`);
  } finally {
    rmDir(tempRoot);
  }
}

main();
