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
const componentsRoot =
  outputIndex >= 0
    ? path.resolve(process.argv[outputIndex + 1])
    : path.join(skillDir, 'references', 'components');

const ts = require(typeScriptPath);

const componentDocSlugs = {
  ActionSheet: 'action-sheet',
  AutoCenter: 'auto-center',
  Badge: 'badge',
  Button: 'button',
  Calendar: 'calendar',
  CalendarPicker: 'calendar-picker',
  CalendarPickerView: 'calendar-picker-view',
  CapsuleTabs: 'capsule-tabs',
  Cascader: 'cascader',
  CascaderView: 'cascader-view',
  CascadePicker: 'picker',
  Card: 'card',
  CheckList: 'check-list',
  Checkbox: 'checkbox',
  Collapse: 'collapse',
  ConfigProvider: 'config-provider',
  DatePicker: 'picker',
  Dialog: 'dialog',
  Divider: 'divider',
  Dropdown: 'dropdown',
  Ellipsis: 'ellipsis',
  Empty: 'empty',
  ErrorBlock: 'error-block',
  FloatingBubble: 'floating-bubble',
  FloatingPanel: 'floating-panel',
  Footer: 'footer',
  Form: 'form',
  Grid: 'grid',
  Image: 'image',
  ImageUploader: 'image-uploader',
  ImageViewer: 'image-viewer',
  IndexBar: 'index-bar',
  InfiniteScroll: 'infinite-scroll',
  Input: 'input',
  JumboTabs: 'jumbo-tabs',
  List: 'list',
  Mask: 'mask',
  Modal: 'modal',
  NavBar: 'nav-bar',
  NoticeBar: 'notice-bar',
  NumberKeyboard: 'number-keyboard',
  PageIndicator: 'page-indicator',
  PasscodeInput: 'passcode-input',
  Picker: 'picker',
  PickerView: 'picker-view',
  Popover: 'popover',
  Popup: 'popup',
  ProgressBar: 'progress-bar',
  ProgressCircle: 'progress-circle',
  PullToRefresh: 'pull-to-refresh',
  Radio: 'radio',
  Rate: 'rate',
  Result: 'result',
  ResultPage: 'result-page',
  SafeArea: 'safe-area',
  SearchBar: 'search-bar',
  Segmented: 'segmented',
  Selector: 'selector',
  SideBar: 'side-bar',
  Skeleton: 'skeleton',
  Slider: 'slider',
  Space: 'space',
  Stepper: 'stepper',
  Steps: 'steps',
  SwipeAction: 'swipe-action',
  Swiper: 'swiper',
  Switch: 'switch',
  TabBar: 'tab-bar',
  Tabs: 'tabs',
  Tag: 'tag',
  TextArea: 'text-area',
  Toast: 'toast',
  TreeSelect: 'tree-select',
  VirtualInput: 'virtual-input',
  WaterMark: 'water-mark',
};

function rmDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function walkTsFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }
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
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-mobile-contracts-'));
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
    .slice(0, 24)
    .join(' | ');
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
  const context =
    event?.params?.length > 1
      ? ` ActionChain event array: ${event.params.map((param, index) => `event[${index}]=${param.name}`).join(', ')}.${event.params[0].name === 'action' ? ' Use event[0].key for the action key, not event.action.key.' : ''}`
      : '';
  return `- \`${name}\`${event?.description ? `: ${event.description}` : ''}${params}${context}`;
}

function childrenLine(children) {
  if (!children) return '- none';
  return `- type: \`${children.type}\`${children.description ? ` - ${children.description}` : ''}`;
}

function rootComponentName(componentType) {
  return componentType.split('.')[0];
}

function docUrl(componentType) {
  const slug =
    componentDocSlugs[rootComponentName(componentType)] ?? slugifyComponent(componentType);
  return `https://mobile.ant.design/zh/components/${slug}/`;
}

function writeMarkdown(filePath, lines) {
  const trimmedLines = [...lines];
  while (trimmedLines.length > 0 && trimmedLines[trimmedLines.length - 1] === '') {
    trimmedLines.pop();
  }
  const content = `${trimmedLines.join('\n')}\n`;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function writeContractFile(contract) {
  const category = safeFileName(contract.category || 'uncategorized');
  const fileName = `${slugifyComponent(contract.componentType)}.md`;
  const relative = path.join(category, fileName).replace(/\\/g, '/');
  const output = path.join(componentsRoot, relative);
  if (contract.componentType === 'FileUpload') {
    writeMarkdown(output, [
      '# FileUpload',
      '',
      'Bind a named mobile `Form.Item` to receive a `fileId` (single file) or `fileId[]` (multiple files).',
      `Both surfaces use the [same FileUpload contract](skill://locode-page/references/components/${relative}).`,
    ]);
    return relative;
  }

  const activeProps = Array.isArray(contract.props)
    ? contract.props.filter((entry) => entry?.prop?.deprecated !== true)
    : [];
  const deprecatedProps = Array.isArray(contract.props)
    ? contract.props.filter((entry) => entry?.prop?.deprecated === true)
    : [];
  const events = Object.entries(contract.events ?? {});

  const lines = [];
  lines.push(`# ${contract.componentType}`);
  lines.push('');
  lines.push('- status: `已完成`');
  lines.push('- source: `packages/schema/contracts/mobile`');
  lines.push(`- officialDoc: <${docUrl(contract.componentType)}>`);
  lines.push(`- category: \`${contract.category || 'uncategorized'}\``);
  if (contract.runtimeType) lines.push(`- runtimeType: \`${contract.runtimeType}\``);
  if (contract.usageScenario) lines.push(`- usageScenario: ${contract.usageScenario}`);
  if (contract.description) lines.push(`- description: ${contract.description}`);
  appendUsageLink(lines, skillDir, relative);
  lines.push('');
  lines.push('## Progressive Usage');
  lines.push('');
  lines.push('- Read this file only when the generated mobile page actually uses this component.');
  lines.push(
    '- For detailed API examples, open the official document link above and inspect its Demos/API sections on demand.',
  );
  lines.push(
    '- Use `events` and ActionChains for declared events. Only contract-declared function props may bind page methods; do not invent callback props or events.',
  );
  lines.push('');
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
  if (events.length > 0) {
    for (const event of events) lines.push(eventLine(event));
  } else {
    lines.push('- none');
  }
  lines.push('');
  lines.push('## Children');
  lines.push('');
  lines.push(childrenLine(contract.children));
  lines.push('');
  lines.push('## Example Index');
  lines.push('');
  const examplePath = path.join(skillDir, 'references', 'examples', relative);
  if (fs.existsSync(examplePath)) {
    lines.push(`- Local progressive example index: \`../../examples/${relative}\`.`);
  }
  lines.push(`- Official demos/API: <${docUrl(contract.componentType)}>.`);
  lines.push(
    '- Locode node shape: use `component`, stable `id`, `props`, `events`, and `children` only.',
  );
  lines.push(
    '- Open examples only when the requested behavior needs a concrete API shape not already covered by the contract summary.',
  );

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
  lines.push('# Mobile Component Index');
  lines.push('');
  lines.push(
    'Use this catalog to locate an unknown contract. Reuse sufficient current recipe/context; no index-first or per-contract reading checklist is required.',
  );
  lines.push('');
  lines.push(
    'Every listed component reference is marked `已完成`; contract components are generated from current mobile contracts, and resource-only entries are explicitly labeled.',
  );
  lines.push('');
  lines.push(
    `Generated from \`packages/schema/contracts/mobile\` plus resource-only catalog entries. Total components: ${contracts.length + 1}.`,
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
      const officialDoc = contract.runtimeType?.startsWith('antdMobile.')
        ? ` - <${docUrl(contract.componentType)}>`
        : '';
      lines.push(
        `- [x] \`${contract.componentType}\` -> \`${file}\`${officialDoc}${summary ? ` - ${summary}` : ''}`,
      );
    }
    if (category === 'general') {
      lines.push(
        '- [x] `Icon` -> `general/icon.md` - <https://mobile.ant.design/zh/components/icon/> - 图标资源能力，不作为第一版可拖拽 SchemaNode 组件契约。',
      );
    }
    lines.push('');
  }
  writeMarkdown(path.join(componentsRoot, 'index.md'), lines);
}

function writeIconResourceFile() {
  writeMarkdown(path.join(componentsRoot, 'general', 'icon.md'), [
    '# Icon',
    '',
    '- status: `已完成`',
    '- source: Ant Design Mobile icon resource capability; no standalone mobile component contract yet',
    '- officialDoc: <https://mobile.ant.design/zh/components/icon/>',
    '- category: `general`',
    '- runtimeType: `antdMobileIcons.*`',
    '- usageScenario: 需要在按钮、导航、列表、空状态、反馈提示等位置表达动作或状态时使用。',
    '- description: 图标资源能力，不作为第一版可拖拽 SchemaNode 组件契约。',
    '',
    '## Progressive Usage',
    '',
    '- Read this file only when a mobile component needs an icon prop, prefix, extra, or visual state.',
    '- Prefer existing icon selector/resource wiring when available; do not invent a fake `Icon` component node unless the schema later adds a real mobile `Icon` contract.',
    '- For exact icon names and imports, open the official document link above on demand.',
    '',
    '## Props',
    '',
    '- none for standalone SchemaNode usage in the current contract set.',
    '',
    '## Events',
    '',
    '- none',
    '',
    '## Children',
    '',
    '- type: `none`',
    '',
    '## Example Index',
    '',
    '- Local progressive example index: `../../examples/general/icon.md`.',
    '- Official icon docs and icon names: <https://mobile.ant.design/zh/components/icon/>.',
    '- Use icons through component props such as `Button.props.loadingIcon`, `List.Item.props.prefix`, `NavBar.props.backIcon`, or contract-specific icon fields when supported.',
  ]);
}

function main() {
  const tempRoot = compileSchemaToTemp();
  try {
    const contractsIndex = require(path.join(tempRoot, 'contracts', 'index.js'));
    const contracts = [...contractsIndex.mobileBuiltinContracts].filter(
      (contract) => contract?.componentType,
    );
    fs.mkdirSync(componentsRoot, { recursive: true });
    const staleFiles = new Set(
      walkMarkdownFiles(componentsRoot).map((file) =>
        path.relative(componentsRoot, file).replace(/\\/g, '/'),
      ),
    );
    const fileByComponent = new Map();
    for (const contract of contracts.sort((a, b) =>
      a.componentType.localeCompare(b.componentType),
    )) {
      const relative = writeContractFile(contract);
      fileByComponent.set(contract.componentType, relative);
      staleFiles.delete(relative);
    }
    writeIconResourceFile();
    staleFiles.delete('general/icon.md');
    writeIndex(contracts, fileByComponent);
    staleFiles.delete('index.md');
    for (const relative of staleFiles)
      fs.rmSync(path.join(componentsRoot, relative), { force: true });
    console.log(
      `Generated ${contracts.length + 1} mobile component references in ${componentsRoot}`,
    );
  } finally {
    rmDir(tempRoot);
  }
}

main();
