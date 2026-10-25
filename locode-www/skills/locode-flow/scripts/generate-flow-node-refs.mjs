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

function compileActionContractsToTemp() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-flow-node-contracts-'));
  const sourceDirs = [path.join(schemaRoot, 'types'), path.join(schemaRoot, 'contracts')];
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

function paramLine(param) {
  const parts = [`- \`${param.name}\`: ${param.type ?? 'any'}`];
  if (param.required) parts.push('required');
  if (param.allowExpression) parts.push('expression');
  if (param.default !== undefined) parts.push(`default=${jsonSummary(param.default)}`);
  if (param.enum) parts.push(`enum=${enumSummary(param.enum)}`);
  const meta = parts.join('; ');
  return param.description ? `${meta} - ${param.description}` : meta;
}

function subChainLine(subChain) {
  const injections =
    Array.isArray(subChain.contextInjections) && subChain.contextInjections.length > 0
      ? ` Context: ${subChain.contextInjections.map((item) => `${item.name}:${item.type}`).join(', ')}.`
      : '';
  return `- \`${subChain.name}\`${subChain.description ? `: ${subChain.description}` : ''}${injections}`;
}

function writeNodeFile(contract) {
  const group = safeFileName(contract.group);
  const fileName = `${safeFileName(contract.type)}.md`;
  const relative = path.join(group, fileName).replace(/\\/g, '/');
  const output = path.join(nodesRoot, relative);
  fs.mkdirSync(path.dirname(output), { recursive: true });

  const lines = [];
  lines.push(`# ${contract.displayName || contract.type}`);
  lines.push('');
  lines.push('Source: `packages/schema/contracts/action-contracts.ts`');
  lines.push('');
  lines.push(`- type: \`${contract.type}\``);
  lines.push(`- group: \`${contract.group}\``);
  lines.push(`- displayNameEn: ${contract.displayNameEn}`);
  lines.push(`- async: ${contract.async ? 'true' : 'false'}`);
  if (contract.description) lines.push(`- description: ${contract.description}`);
  appendUsageLink(lines, skillDir, relative);
  lines.push('');
  lines.push('## Params');
  lines.push('');
  const params = Object.values(contract.params ?? {});
  if (params.length > 0) {
    for (const param of params) lines.push(paramLine(param));
  } else {
    lines.push('- none');
  }
  lines.push('');
  lines.push('## Sub-Chains');
  lines.push('');
  if (Array.isArray(contract.subChains) && contract.subChains.length > 0) {
    for (const subChain of contract.subChains) lines.push(subChainLine(subChain));
  } else {
    lines.push('- none');
  }
  lines.push('');
  lines.push('## Default Template');
  lines.push('');
  lines.push('```json');
  lines.push(JSON.stringify(contract.defaultTemplate ?? { type: contract.type }, null, 2));
  lines.push('```');
  lines.push('');
  fs.writeFileSync(output, `${lines.join('\n').replace(/\n+$/, '')}\n`, 'utf8');
  return relative;
}

function writeIndex(contracts, fileByType) {
  const byGroup = new Map();
  for (const contract of contracts) {
    const group = contract.group || 'uncategorized';
    if (!byGroup.has(group)) byGroup.set(group, []);
    byGroup.get(group).push(contract);
  }

  const groupNames = {
    state: 'State & Invocation',
    data: 'Data Loading',
    nav: 'Navigation',
    feedback: 'Feedback',
    overlay: 'Overlays',
    form: 'Form Controls',
    flow: 'Flow Control',
    advanced: 'Advanced',
  };
  const groupOrder = ['state', 'data', 'nav', 'feedback', 'overlay', 'form', 'flow', 'advanced'];
  const sortedGroups = [...byGroup.keys()].sort((a, b) => {
    const ai = groupOrder.indexOf(a);
    const bi = groupOrder.indexOf(b);
    if (ai !== -1 || bi !== -1) return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    return a.localeCompare(b);
  });

  const lines = [];
  lines.push('# Flow Action Node Index');
  lines.push('');
  lines.push(
    'Use this catalog to locate an unknown contract. Reuse sufficient current recipe/context; no index-first or per-contract reading checklist is required.',
  );
  lines.push('');
  lines.push(
    `Generated from \`packages/schema/contracts/action-contracts.ts\`. Total action contracts: ${contracts.length}.`,
  );
  lines.push('');
  for (const group of sortedGroups) {
    const groupContracts = byGroup.get(group) ?? [];
    lines.push(`## ${group} - ${groupNames[group] ?? group}`);
    lines.push('');
    for (const contract of groupContracts.sort((a, b) => a.type.localeCompare(b.type))) {
      const file = fileByType.get(contract.type);
      const subChains =
        Array.isArray(contract.subChains) && contract.subChains.length > 0
          ? `; subChains: ${contract.subChains.map((item) => item.name).join(', ')}`
          : '';
      const async = contract.async ? '; async' : '';
      lines.push(
        `- \`${contract.type}\` -> \`${file}\` - ${contract.description}${async}${subChains}`,
      );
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
  const tempRoot = compileActionContractsToTemp();
  try {
    const actionContracts = require(path.join(tempRoot, 'contracts', 'action-contracts.js'));
    const contracts = Object.values(actionContracts.ACTION_CONTRACTS).filter(
      (contract) => contract?.type,
    );
    fs.mkdirSync(nodesRoot, { recursive: true });
    const staleFiles = new Set(walkMarkdownFiles(nodesRoot));
    const fileByType = new Map();
    for (const contract of contracts.sort((a, b) => a.type.localeCompare(b.type))) {
      fileByType.set(contract.type, writeNodeFile(contract));
    }
    writeIndex(contracts, fileByType);
    for (const file of staleFiles) {
      if (file === 'index.md' || [...fileByType.values()].includes(file)) continue;
      fs.rmSync(path.join(nodesRoot, file), { force: true });
    }
    console.log(`Generated ${contracts.length} Flow action node references in ${nodesRoot}`);
  } finally {
    rmDir(tempRoot);
  }
}

main();
