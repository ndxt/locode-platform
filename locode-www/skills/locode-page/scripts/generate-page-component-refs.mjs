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
const repoRoot = findRepoRoot(skillDir);
const schemaRoot = path.join(repoRoot, 'packages', 'schema');
const typeScriptPath = path.join(repoRoot, 'node_modules', 'typescript');
const outputIndex = process.argv.indexOf('--output-dir');
if (
  outputIndex >= 0 &&
  (!process.argv[outputIndex + 1] || process.argv[outputIndex + 1].startsWith('--'))
) {
  throw new Error('--output-dir requires a directory');
}
const componentsRoot =
  outputIndex >= 0
    ? path.resolve(process.argv[outputIndex + 1])
    : path.join(skillDir, 'references', 'components');

const ts = require(typeScriptPath);
const requestedComponents = readRequestedComponents(process.argv.slice(2));

function findRepoRoot(start) {
  let current = path.resolve(start);
  while (true) {
    if (
      fs.existsSync(path.join(current, 'packages', 'schema')) &&
      fs.existsSync(path.join(current, 'node_modules', 'typescript'))
    ) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      throw new Error(`Cannot locate the Locode repository root from ${start}`);
    }
    current = parent;
  }
}

function readRequestedComponents(argv) {
  const names = new Set();
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] !== '--component') continue;
    const name = argv[index + 1]?.trim();
    if (!name) throw new Error('--component requires a component type');
    names.add(name);
    index += 1;
  }
  return names;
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

function walkMarkdownFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkMarkdownFiles(fullPath));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.md')) files.push(fullPath);
  }
  return files;
}

function compileSchemaToTemp() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-page-contracts-'));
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
  fs.cpSync(
    path.join(schemaRoot, 'contracts', 'display', 'locales'),
    path.join(tempRoot, 'contracts', 'display', 'locales'),
    { recursive: true },
  );
  return tempRoot;
}

function slugifyComponent(componentType) {
  return componentType
    .replace(/\./g, '-')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

function safeFileName(value) {
  return value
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
    .slice(0, 20)
    .join(' | ');
}

function isDeprecatedPropEntry(entry) {
  return entry?.prop?.deprecated === true;
}

function propLine(entry, { deprecated = false } = {}) {
  const prop = entry.prop ?? {};
  const parts = [`- \`${entry.key}\`: ${prop.type ?? 'any'}`];
  if (prop.required) parts.push('required');
  if (prop.allowExpression) parts.push('expression');
  if (prop.default !== undefined) parts.push(`default=${jsonSummary(prop.default)}`);
  if (prop.enum) parts.push(`enum=${enumSummary(prop.enum)}`);
  if (deprecated) parts.push('deprecated');
  if (deprecated && prop.deprecatedMessage) parts.push(prop.deprecatedMessage);
  const meta = parts.join('; ');
  return prop.description ? `${meta} - ${prop.description}` : meta;
}

function eventLine([name, event]) {
  const params =
    Array.isArray(event?.params) && event.params.length > 0
      ? ` Params: ${event.params.map((param) => `${param.name}:${param.type}`).join(', ')}.`
      : '';
  return `- \`${name}\`${event?.description ? `: ${event.description}` : ''}${params}`;
}

function customEventLines(contract) {
  if (contract.componentType !== 'Model') return [];
  return [
    '- custom `onXxx`: Child page `emit("xxx", payload)` triggers parent `Model.events.onXxx`.',
    '- Model custom events are notification-style and are not awaited; use `callModuleMethod` for awaited child submit methods.',
    '- `callModuleMethod.moduleNodeId` must target a same-page mounted `Model.id` / `data-shenbi-node-id`.',
    '- Do not call hidden, conditional, unopened-dialog, or inactive-tab sibling Models from a child Model event; bubble with `emit("saved")` and let the parent refresh mounted areas.',
  ];
}

function childrenLine(children) {
  if (!children) return '- none';
  return `- type: \`${children.type}\`${children.description ? ` - ${children.description}` : ''}`;
}

function writeMarkdown(filePath, lines) {
  const trimmedLines = [...lines];
  while (trimmedLines.length > 0 && trimmedLines[trimmedLines.length - 1] === '') {
    trimmedLines.pop();
  }
  const content = `${trimmedLines.join('\n')}\n`;
  if (fs.existsSync(filePath) && fs.readFileSync(filePath, 'utf8') === content) return;
  fs.writeFileSync(filePath, content, 'utf8');
}

function writeContractFile(contract) {
  const category = safeFileName(contract.category || 'uncategorized');
  const fileName = `${slugifyComponent(contract.componentType)}.md`;
  const relative = path.join(category, fileName).replace(/\\/g, '/');
  const output = path.join(componentsRoot, relative);
  fs.mkdirSync(path.dirname(output), { recursive: true });

  const lines = [];
  lines.push(`# ${contract.componentType}`);
  lines.push('');
  lines.push(`Source: \`packages/schema/contracts/page\``);
  lines.push('');
  lines.push(`- category: \`${contract.category || 'uncategorized'}\``);
  if (contract.runtimeType) lines.push(`- runtimeType: \`${contract.runtimeType}\``);
  if (contract.usageScenario) lines.push(`- usageScenario: ${contract.usageScenario}`);
  if (contract.description) lines.push(`- description: ${contract.description}`);
  appendUsageLink(lines, skillDir, relative);
  lines.push('');
  const propEntries = Array.isArray(contract.props) ? contract.props : [];
  const activeProps = propEntries.filter((entry) => !isDeprecatedPropEntry(entry));
  const deprecatedProps = propEntries.filter(isDeprecatedPropEntry);

  lines.push('## Props');
  lines.push('');
  if (activeProps.length > 0) {
    for (const entry of activeProps) lines.push(propLine(entry));
  } else {
    lines.push('- none');
  }
  if (deprecatedProps.length > 0) {
    lines.push('');
    lines.push('## Deprecated Props');
    lines.push('');
    lines.push(
      'Do not generate these props in new JSON. They are listed only for migrating existing JSON.',
    );
    lines.push('');
    for (const entry of deprecatedProps) lines.push(propLine(entry, { deprecated: true }));
  }
  lines.push('');
  lines.push('## Events');
  lines.push('');
  const events = Object.entries(contract.events ?? {});
  const customEvents = customEventLines(contract);
  if (events.length > 0) {
    for (const event of events) lines.push(eventLine(event));
  } else if (customEvents.length > 0) {
    lines.push(...customEvents);
  } else {
    lines.push('- none');
  }
  lines.push('');
  lines.push('## Children');
  lines.push('');
  lines.push(childrenLine(contract.children));
  writeMarkdown(output, lines);
  return relative;
}

function writeIndex(contracts, fileByComponent) {
  const byCategory = new Map();
  for (const contract of contracts) {
    const category = contract.category || 'uncategorized';
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category).push(contract);
  }

  const lines = [];
  lines.push('# Page Component Index');
  lines.push('');
  lines.push(
    'Use this catalog to locate an unknown contract. Reuse sufficient current recipe/context; no index-first or per-contract reading checklist is required.',
  );
  lines.push('');
  lines.push(
    `Generated from \`packages/schema/contracts/page\`. Total components: ${contracts.length}.`,
  );
  lines.push('');
  for (const [category, categoryContracts] of [...byCategory.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    lines.push(`## ${category}`);
    lines.push('');
    for (const contract of categoryContracts.sort((a, b) =>
      a.componentType.localeCompare(b.componentType),
    )) {
      const file = fileByComponent.get(contract.componentType);
      const summary = contract.usageScenario || contract.description || contract.runtimeType || '';
      lines.push(`- \`${contract.componentType}\` -> \`${file}\`${summary ? ` - ${summary}` : ''}`);
    }
    lines.push('');
  }
  writeMarkdown(path.join(componentsRoot, 'index.md'), lines);
}

function main() {
  const tempRoot = compileSchemaToTemp();
  try {
    const contractsIndex = require(path.join(tempRoot, 'contracts', 'index.js'));
    const allContracts = [...contractsIndex.builtinContracts].filter(
      (contract) => contract?.componentType,
    );
    const contracts =
      requestedComponents.size > 0
        ? allContracts.filter((contract) => requestedComponents.has(contract.componentType))
        : allContracts;
    if (requestedComponents.size > 0 && contracts.length !== requestedComponents.size) {
      const found = new Set(contracts.map((contract) => contract.componentType));
      const missing = [...requestedComponents].filter((name) => !found.has(name));
      throw new Error(`Unknown component contract: ${missing.join(', ')}`);
    }
    fs.mkdirSync(componentsRoot, { recursive: true });
    const staleFiles =
      requestedComponents.size === 0
        ? new Set(
            walkMarkdownFiles(componentsRoot).map((file) =>
              path.relative(componentsRoot, file).replace(/\\/g, '/'),
            ),
          )
        : new Set();
    const fileByComponent = new Map();
    for (const contract of contracts.sort((a, b) =>
      a.componentType.localeCompare(b.componentType),
    )) {
      const relative = writeContractFile(contract);
      fileByComponent.set(contract.componentType, relative);
      staleFiles.delete(relative);
    }
    if (requestedComponents.size === 0) {
      writeIndex(contracts, fileByComponent);
      staleFiles.delete('index.md');
    }
    for (const relative of staleFiles)
      fs.rmSync(path.join(componentsRoot, relative), { force: true });
    console.log(`Generated ${contracts.length} component reference(s) in ${componentsRoot}`);
  } finally {
    rmDir(tempRoot);
  }
}

main();
