// Maintainer helper: compile schema first, then collect explicit presentation paths.
// This never edits canonical contracts, defaults, templates or AI prompt metadata.
const fs = require('node:fs');
const path = require('node:path');
const schemaRoot = path.resolve(__dirname, '../..');
const schema = require(path.join(schemaRoot, 'dist/types/index.js'));
const directory = path.join(__dirname, 'locales');
const existingEnglish = {};
for (const domain of ['page', 'mobile', 'gateway', 'action']) {
  const filePath = path.join(directory, 'en-US', `${domain}.json`);
  if (fs.existsSync(filePath))
    Object.assign(existingEnglish, JSON.parse(fs.readFileSync(filePath, 'utf8')));
}
const bilingual = new Map();

function addPairs(chinese, english) {
  if (
    typeof chinese === 'string' &&
    typeof english === 'string' &&
    english &&
    !/[\p{Script=Han}]/u.test(english)
  ) {
    const translations = bilingual.get(chinese) ?? new Set();
    translations.add(english);
    bilingual.set(chinese, translations);
  } else if (chinese && english && typeof chinese === 'object' && typeof english === 'object') {
    for (const key of Object.keys(chinese)) addPairs(chinese[key], english[key]);
  }
}

function readPairs(directoryPath) {
  for (const entry of fs.readdirSync(directoryPath, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'test', 'tests', '__snapshots__', 'fixtures'].includes(entry.name))
      continue;
    const fullPath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) readPairs(fullPath);
    if (entry.isFile() && entry.name === 'zh-CN.json') {
      const englishPath = path.join(directoryPath, 'en-US.json');
      if (fs.existsSync(englishPath))
        addPairs(
          JSON.parse(fs.readFileSync(fullPath, 'utf8')),
          JSON.parse(fs.readFileSync(englishPath, 'utf8')),
        );
    }
    if (entry.isFile() && directoryPath.endsWith('zh-CN')) {
      const englishPath = path.join(path.dirname(directoryPath), 'en-US', entry.name);
      if (fs.existsSync(englishPath))
        addPairs(
          JSON.parse(fs.readFileSync(fullPath, 'utf8')),
          JSON.parse(fs.readFileSync(englishPath, 'utf8')),
        );
    }
  }
}
readPairs(path.dirname(schemaRoot));

const chinese = {};
const english = {};
const pending = {};
const translate = (source) => {
  if (!/[\p{Script=Han}]/u.test(source)) return source;
  const matches = bilingual.get(source);
  return matches?.size === 1 ? [...matches][0] : source;
};
for (const [domain, contracts] of [
  ['page', schema.builtinContracts],
  ['mobile', schema.mobileBuiltinContracts],
  ['gateway', schema.gatewayContracts],
]) {
  for (const contract of contracts) {
    const id = `${domain}/${contract.componentType}`;
    chinese[id] = schema.collectContractPresentationTexts(contract);
    english[id] = Object.fromEntries(
      Object.entries(chinese[id]).map(([key, source]) => [
        key,
        existingEnglish[id]?.[key] && existingEnglish[id][key] !== source
          ? existingEnglish[id][key]
          : translate(source),
      ]),
    );
  }
}

function englishAction(value) {
  if (Array.isArray(value)) return value.map(englishAction);
  if (!value || typeof value !== 'object') return value;
  const result = { ...value };
  for (const [key, item] of Object.entries(value)) {
    if (['default', 'defaultTemplate'].includes(key)) continue;
    if (key === 'description' && typeof value.descriptionEn === 'string')
      result[key] = value.descriptionEn;
    else if (key === 'displayName' && typeof value.displayNameEn === 'string')
      result[key] = value.displayNameEn;
    else if (key === 'label' && typeof item === 'string') result[key] = translate(item);
    else if (typeof item === 'object') result[key] = englishAction(item);
  }
  return result;
}
for (const contract of Object.values(schema.ACTION_CONTRACTS)) {
  const id = `action/${contract.type}`;
  chinese[id] = schema.collectActionPresentationTexts(contract);
  english[id] = schema.collectActionPresentationTexts(englishAction(contract));
  for (const [key, source] of Object.entries(chinese[id])) {
    if (existingEnglish[id]?.[key] && existingEnglish[id][key] !== source)
      english[id][key] = existingEnglish[id][key];
  }
}

for (const [id, fields] of Object.entries(english)) {
  for (const [key, text] of Object.entries(fields)) {
    if (/[\p{Script=Han}]/u.test(text)) (pending[text] ??= []).push(`${id}#${key}`);
  }
}
for (const domain of ['page', 'mobile', 'gateway', 'action']) {
  for (const [locale, catalog] of [
    ['zh-CN', chinese],
    ['en-US', english],
  ]) {
    const domainCatalog = Object.fromEntries(
      Object.entries(catalog).filter(([id]) => id.startsWith(`${domain}/`)),
    );
    fs.mkdirSync(path.join(directory, locale), { recursive: true });
    fs.writeFileSync(
      path.join(directory, locale, `${domain}.json`),
      `${JSON.stringify(domainCatalog, null, 2)}\n`,
    );
  }
  const domainPending = Object.fromEntries(
    Object.entries(pending)
      .map(([text, paths]) => [text, paths.filter((path) => path.startsWith(`${domain}/`))])
      .filter(([, paths]) => paths.length),
  );
  fs.writeFileSync(
    path.join(__dirname, `inventory-${domain}.json`),
    `${JSON.stringify(domainPending, null, 2)}\n`,
  );
}
console.log(
  JSON.stringify({
    contracts: Object.keys(chinese).length,
    fields: Object.values(chinese).reduce((sum, fields) => sum + Object.keys(fields).length, 0),
    pendingUnique: Object.keys(pending).length,
    pendingPaths: Object.values(pending).flat().length,
  }),
);
