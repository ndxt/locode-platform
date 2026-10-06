import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ignored = new Set([
  'node_modules',
  'dist',
  'test',
  'tests',
  '__tests__',
  'fixtures',
  'examples',
  'cache',
  '.temp',
  '.cache',
]);

export function sourceFiles(directory) {
  if (!fs.existsSync(directory)) return [];
  if (fs.statSync(directory).isFile()) return [directory];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return ignored.has(entry.name) ? [] : sourceFiles(file);
    return entry.isFile() ? [file] : [];
  });
}

export function flattenResources(resource, prefix = '') {
  const result = {};
  for (const [key, value] of Object.entries(resource)) {
    const name = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenResources(value, name));
    } else {
      result[name] = value;
    }
  }
  return result;
}

function baseKey(key) {
  return key.replace(/_(?:zero|one|two|few|many|other)$/, '');
}

function parameters(text) {
  return [
    ...new Set(
      [...text.matchAll(/\{\{\s*-?\s*([\w.]+)(?:\s*,[^}]*)?\s*\}\}/g)].map((match) => match[1]),
    ),
  ].sort();
}

export function compareResources(zhResource, enResource, allowedEnglish = []) {
  const zh = flattenResources(zhResource);
  const en = flattenResources(enResource);
  const errors = [];
  for (const [locale, resource, other] of [
    ['zh-CN', zh, en],
    ['en-US', en, zh],
  ]) {
    for (const [key, value] of Object.entries(resource)) {
      if (typeof value !== 'string' || !value.trim()) {
        errors.push(`${locale}:${key}: expected a nonempty string`);
        continue;
      }
      const counterparts = Object.entries(other).filter(
        ([candidate]) => baseKey(candidate) === baseKey(key),
      );
      if (!counterparts.length) {
        errors.push(`${locale}:${key}: missing in the other language`);
      } else if (
        !counterparts.some(
          ([, candidate]) =>
            typeof candidate === 'string' &&
            JSON.stringify(parameters(candidate)) === JSON.stringify(parameters(value)),
        )
      ) {
        errors.push(`${locale}:${key}: interpolation parameters differ`);
      }
      if (
        locale === 'en-US' &&
        /[\u3400-\u9fff]/u.test(value) &&
        !allowedEnglish.some(
          (allowed) => allowed.key === key && allowed.value === value && allowed.reason?.trim(),
        )
      )
        errors.push(`${locale}:${key}: unexpected Chinese text`);
    }
  }
  return errors;
}

function literalObject(node, bindings = new Map()) {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node))
    return literalObject(node.expression, bindings);
  if (ts.isIdentifier(node) && bindings.has(node.text)) return bindings.get(node.text);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isObjectLiteralExpression(node)) {
    const result = {};
    for (const prop of node.properties) {
      if (!ts.isPropertyAssignment(prop))
        throw new Error('Inline resources must use literal properties');
      const key = ts.isIdentifier(prop.name) ? prop.name.text : prop.name.text;
      if (Object.hasOwn(result, key)) throw new Error(`Duplicate translation key: ${key}`);
      result[key] = literalObject(prop.initializer, bindings);
    }
    return result;
  }
  throw new Error('Inline resource values must be strings or objects');
}

export function parseTranslationJson(code, file = 'translations.json') {
  const source = ts.parseJsonText(file, code);
  if (source.parseDiagnostics.length) throw new Error(`${file}: invalid translation JSON`);
  const statement = source.statements[0];
  if (!statement || !ts.isExpressionStatement(statement))
    throw new Error(`${file}: expected an object`);
  return literalObject(statement.expression);
}

export function loadTranslationPairs(workspaceRoot = root) {
  const pairs = [];
  const files = ['packages', 'apps', 'vendor/claude-lib/packages'].flatMap((dir) =>
    sourceFiles(path.join(workspaceRoot, dir)),
  );
  for (const file of files) {
    const relative = path.relative(workspaceRoot, file).replaceAll('\\', '/');
    let english;
    if (/\/locales\/zh-CN\/[^/]+\.json$/.test(relative))
      english = file.replace(`${path.sep}zh-CN${path.sep}`, `${path.sep}en-US${path.sep}`);
    if (/\/locales\/zh-CN\.json$/.test(relative))
      english = file.replace('zh-CN.json', 'en-US.json');
    if (english) {
      if (!fs.existsSync(english)) throw new Error(`${relative}: English resources missing`);
      pairs.push({
        name: relative,
        zh: parseTranslationJson(fs.readFileSync(file, 'utf8'), file),
        en: parseTranslationJson(fs.readFileSync(english, 'utf8'), english),
      });
    }
    if (/(?:^|\/)i18n\.ts$/.test(relative)) {
      const source = ts.createSourceFile(
        file,
        fs.readFileSync(file, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
      );
      const bindings = new Map();
      for (const statement of source.statements) {
        if (
          ts.isImportDeclaration(statement) &&
          statement.importClause?.name &&
          ts.isStringLiteral(statement.moduleSpecifier) &&
          statement.moduleSpecifier.text.endsWith('.json')
        ) {
          const imported = path.resolve(path.dirname(file), statement.moduleSpecifier.text);
          bindings.set(
            statement.importClause.name.text,
            parseTranslationJson(fs.readFileSync(imported, 'utf8'), imported),
          );
        }
      }
      const resources = [];
      function visit(node) {
        if (ts.isVariableDeclaration(node) && node.initializer) {
          let initializer = node.initializer;
          while (ts.isAsExpression(initializer) || ts.isSatisfiesExpression(initializer))
            initializer = initializer.expression;
          if (ts.isObjectLiteralExpression(initializer)) {
            const names = initializer.properties
              .filter(ts.isPropertyAssignment)
              .map((property) => property.name.text);
            if (names.includes('zh-CN') || names.includes('en-US')) {
              const resource = literalObject(initializer, bindings);
              if (!resource['zh-CN'] || !resource['en-US'])
                throw new Error(`${relative}:${node.name.getText(source)}: missing a language`);
              resources.push({
                name: `${relative}:${node.name.getText(source)}`,
                zh: resource['zh-CN'],
                en: resource['en-US'],
              });
            }
          }
        }
        ts.forEachChild(node, visit);
      }
      visit(source);
      pairs.push(...resources);
    }
  }
  return pairs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const pairs = loadTranslationPairs();
    const exclusions = JSON.parse(
      fs.readFileSync(path.join(root, 'scripts/i18n-resource-exclusions.json'), 'utf8'),
    );
    const errors = pairs.flatMap((pair) =>
      compareResources(
        pair.zh,
        pair.en,
        exclusions.filter((excluded) => pair.name.startsWith(excluded.sourceDirectory + '/')),
      ).map((error) => `${pair.name}: ${error}`),
    );
    if (errors.length) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log(`UI i18n resources checked: ${pairs.length} bilingual resource sets.`);
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
