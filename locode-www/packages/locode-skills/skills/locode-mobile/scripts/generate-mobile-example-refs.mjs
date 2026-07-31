#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const skillDir = path.resolve(scriptDir, '..');
const componentsIndexPath = path.join(skillDir, 'references', 'components', 'index.md');
const examplesRoot = path.join(skillDir, 'references', 'examples');
const componentsRoot = path.join(skillDir, 'references', 'components');
const componentStatusPath = path.join(skillDir, 'references', 'component-status.md');

const repoBase = 'https://github.com/ant-design/ant-design-mobile/blob/master/src/components';
const rawBase =
  'https://raw.githubusercontent.com/ant-design/ant-design-mobile/master/src/components';

const sourceSlugs = {
  ActionSheet: 'action-sheet',
  AutoCenter: 'auto-center',
  Avatar: 'avatar',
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
  Icon: 'icon',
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

const requestCache = new Map();

function rootComponentName(componentType) {
  return componentType.split('.')[0];
}

function safeFileName(value) {
  return value
    .replace(/\./g, '-')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function parseComponentsIndex() {
  const lines = fs.readFileSync(componentsIndexPath, 'utf8').split(/\r?\n/);
  const entries = [];
  let category = '';
  for (const line of lines) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) {
      category = heading[1];
      continue;
    }
    const match = /^- \[x\] `([^`]+)` -> `([^`]+)` - <([^>]+)>/.exec(line);
    if (!match) continue;
    entries.push({
      category,
      componentType: match[1],
      componentRef: match[2],
      officialDoc: match[3],
    });
  }
  return entries;
}

async function fetchText(url) {
  if (requestCache.has(url)) return requestCache.get(url);
  const promise = fetch(url, {
    headers: {
      'User-Agent': 'locode-mobile-skill-generator',
    },
  }).then(async (response) => {
    if (!response.ok) return '';
    return response.text();
  });
  requestCache.set(url, promise);
  return promise;
}

function extractCodeSources(markdown) {
  const sources = new Set();
  const codeTagPattern = /<code\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g;
  for (const match of markdown.matchAll(codeTagPattern)) {
    sources.add(match[1]);
  }
  return [...sources];
}

function titleFromDemoSource(fileName, source) {
  const titles = new Set();
  const patterns = [
    /<DemoBlock[^>]*\btitle=(?:{['"`]([^'"`]+)['"`]}|['"]([^'"]+)['"])/g,
    /<DemoDescription[^>]*\btitle=(?:{['"`]([^'"`]+)['"`]}|['"]([^'"]+)['"])/g,
    /\b(?:title|header|label)=(?:{['"`]([^'"`]+)['"`]}|['"]([^'"]+)['"])/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const title = (match[1] || match[2] || '').trim();
      if (title) titles.add(title);
    }
  }
  if (titles.size > 0) return [...titles].slice(0, 8).join(' / ');
  return fileName.replace(/\.[^.]+$/, '');
}

function extractHeadings(markdown) {
  return markdown
    .split(/\r?\n/)
    .map((line) => /^#{2,4}\s+(.+)$/.exec(line)?.[1]?.trim())
    .filter(Boolean)
    .filter((heading) => !['示例', '属性', 'CSS 变量', 'Ref', '方法'].includes(heading));
}

function relativeExamplePath(entry) {
  return path.join(entry.category, `${safeFileName(entry.componentType)}.md`).replace(/\\/g, '/');
}

function writeMarkdown(filePath, lines) {
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${lines.join(os.EOL)}${os.EOL}`, 'utf8');
}

async function buildExample(entry) {
  const rootName = rootComponentName(entry.componentType);
  const slug = sourceSlugs[rootName] ?? safeFileName(rootName);
  const docRawUrl = `${rawBase}/${slug}/index.zh.md`;
  const docSourceUrl = `${repoBase}/${slug}/index.zh.md`;
  const demosDirUrl = `${repoBase}/${slug}/demos`;
  const markdown = await fetchText(docRawUrl);
  const demoSources = extractCodeSources(markdown);
  const headings = extractHeadings(markdown);
  const demos = [];

  for (const demoSource of demoSources) {
    const cleanSource = demoSource.replace(/^\.\//, '');
    const rawDemoUrl = `${rawBase}/${slug}/${cleanSource}`;
    const sourceUrl = `${repoBase}/${slug}/${cleanSource}`;
    const demoText = await fetchText(rawDemoUrl);
    demos.push({
      source: cleanSource,
      sourceUrl,
      rawDemoUrl,
      title: titleFromDemoSource(path.basename(cleanSource), demoText),
    });
  }

  return {
    slug,
    docRawUrl,
    docSourceUrl,
    demosDirUrl,
    headings,
    demos,
    hasDoc: markdown.trim().length > 0,
  };
}

function updateComponentFile(entry, exampleRelative) {
  const filePath = path.join(componentsRoot, entry.componentRef);
  if (!fs.existsSync(filePath)) return;
  const relFromComponent = path
    .relative(path.dirname(filePath), path.join(examplesRoot, exampleRelative))
    .replace(/\\/g, '/');
  let content = fs.readFileSync(filePath, 'utf8');
  const exampleLine = `- Local progressive example index: \`${relFromComponent}\`.`;
  if (content.includes('Local progressive example index:')) {
    content = content.replace(/- Local progressive example index: `[^`]+`\./, exampleLine);
  } else {
    content = content.replace(
      /## Example Index\r?\n\r?\n/,
      `## Example Index${os.EOL}${os.EOL}${exampleLine}${os.EOL}`,
    );
  }
  fs.writeFileSync(filePath, content, 'utf8');
}

function writeExampleFile(entry, info) {
  const relative = relativeExamplePath(entry);
  const filePath = path.join(examplesRoot, relative);
  const lines = [];
  lines.push(`# ${entry.componentType} Examples`);
  lines.push('');
  lines.push('- status: `已完成`');
  lines.push(`- componentRef: \`../components/${entry.componentRef}\``);
  lines.push(`- officialDoc: <${entry.officialDoc}>`);
  lines.push(`- officialSource: <${info.docSourceUrl}>`);
  lines.push(`- demosSourceDir: <${info.demosDirUrl}>`);
  lines.push('');
  lines.push('## Progressive Rule');
  lines.push('');
  lines.push('- Read this file only after the component contract is selected for the page.');
  lines.push('- Use the demo titles to choose the smallest official example to inspect.');
  lines.push('- Open the linked source only when the local contract summary is not enough.');
  lines.push(
    '- Do not copy React callback functions into Locode JSON; translate behavior into `events` ActionChains.',
  );
  lines.push('');
  lines.push('## Official Demo Index');
  lines.push('');
  if (info.demos.length > 0) {
    for (const demo of info.demos) {
      lines.push(`- \`${demo.source}\` - ${demo.title} - <${demo.sourceUrl}>`);
    }
  } else if (info.hasDoc) {
    lines.push(
      '- No standalone demo source was declared in the official markdown; use the official document/API sections on demand.',
    );
  } else {
    lines.push(
      '- Official source markdown was not available at generation time; use the official document link on demand.',
    );
  }
  lines.push('');
  lines.push('## Official Section Index');
  lines.push('');
  if (info.headings.length > 0) {
    for (const heading of info.headings) lines.push(`- ${heading}`);
  } else {
    lines.push('- none detected');
  }
  writeMarkdown(filePath, lines);
  updateComponentFile(entry, relative);
  return relative;
}

function writeExamplesIndex(entries, exampleByComponent) {
  const byCategory = new Map();
  for (const entry of entries) {
    if (!byCategory.has(entry.category)) byCategory.set(entry.category, []);
    byCategory.get(entry.category).push(entry);
  }

  const lines = [];
  lines.push('# Mobile Example Index');
  lines.push('');
  lines.push(
    'Read this index only when a component needs official Ant Design Mobile demo guidance beyond its local contract summary.',
  );
  lines.push('');
  lines.push(`Total components/resources with example references: ${entries.length}.`);
  lines.push('');
  for (const [category, categoryEntries] of [...byCategory.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    lines.push(`## ${category}`);
    lines.push('');
    for (const entry of categoryEntries.sort((a, b) =>
      a.componentType.localeCompare(b.componentType),
    )) {
      const exampleFile = exampleByComponent.get(entry.componentType);
      lines.push(`- [x] \`${entry.componentType}\` -> \`${exampleFile}\` - <${entry.officialDoc}>`);
    }
    lines.push('');
  }
  writeMarkdown(path.join(examplesRoot, 'index.md'), lines);
}

function updateStatusFile(entries) {
  if (!fs.existsSync(componentStatusPath)) return;
  let content = fs.readFileSync(componentStatusPath, 'utf8');
  const block = [
    '## Example Coverage',
    '',
    `- total: ${entries.length}`,
    '- status: `已完成`',
    '- source index: `references/examples/index.md`',
    '- mode: progressive example indexes with official demo/source links',
    '',
  ].join(os.EOL);
  if (content.includes('## Example Coverage')) {
    content = content.replace(/## Example Coverage[\s\S]*?(?=\r?\n## |$)/, block.trimEnd());
  } else {
    content = `${content.trimEnd()}${os.EOL}${os.EOL}${block.trimEnd()}${os.EOL}`;
  }
  fs.writeFileSync(componentStatusPath, content, 'utf8');
}

async function main() {
  const entries = parseComponentsIndex();
  fs.rmSync(examplesRoot, { recursive: true, force: true });
  fs.mkdirSync(examplesRoot, { recursive: true });
  const exampleByComponent = new Map();

  for (const entry of entries) {
    const info = await buildExample(entry);
    const relative = writeExampleFile(entry, info);
    exampleByComponent.set(entry.componentType, relative);
  }

  writeExamplesIndex(entries, exampleByComponent);
  updateStatusFile(entries);
  console.log(`Generated ${entries.length} mobile example references in ${examplesRoot}`);
}

main();
