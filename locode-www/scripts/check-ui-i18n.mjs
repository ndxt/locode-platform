import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { sourceFiles } from './check-i18n-resources.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const uiProperties = new Set([
  'label',
  'title',
  'placeholder',
  'description',
  'tooltip',
  'help',
  'okText',
  'cancelText',
  'emptyText',
  'addLabel',
  'emptyLabel',
  'keyLabel',
  'valueLabel',
  'resourceLabel',
  'buttonText',
  'aria-label',
  'accessibilityLabel',
  'tip',
]);
const technicalText =
  /^(?:Locode|API|SQL|JSON|Git|MCP|React|TypeScript|UTF-8|ID|URL|CSS|HTML|Markdown|DDL|GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS|OpenAPI|Swagger|HTTP|HTTPS|XML|LF|CRLF)$/;

export function findVisibleTextCandidates(file, code) {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const candidates = [];
  function visit(node) {
    const isLiteral =
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isJsxText(node) ||
      ts.isTemplateExpression(node);
    const sourceText = ts.isTemplateExpression(node)
      ? node.getText(source).slice(1, -1)
      : node.text;
    const displayParts = ts.isTemplateExpression(node)
      ? node.head.text + node.templateSpans.map((span) => span.literal.text).join('')
      : sourceText;
    if (isLiteral && sourceText.trim()) {
      const text = sourceText.trim();
      const parent = node.parent;
      if (
        ts.isBinaryExpression(parent) &&
        [
          ts.SyntaxKind.EqualsEqualsToken,
          ts.SyntaxKind.EqualsEqualsEqualsToken,
          ts.SyntaxKind.ExclamationEqualsToken,
          ts.SyntaxKind.ExclamationEqualsEqualsToken,
        ].includes(parent.operatorToken.kind)
      )
        return;
      let visible = ts.isJsxText(node);
      let translated = false;
      for (let ancestor = parent; ancestor; ancestor = ancestor.parent) {
        if (ts.isJsxAttribute(ancestor)) {
          visible = uiProperties.has(ancestor.name.getText(source));
          break;
        }
        if (ts.isPropertyAssignment(ancestor))
          visible ||= uiProperties.has(ancestor.name.getText(source).replace(/^['"]|['"]$/g, ''));
        if (
          ts.isJsxExpression(ancestor) &&
          (ts.isJsxElement(ancestor.parent) || ts.isJsxFragment(ancestor.parent))
        )
          visible = true;
        if (ts.isGetAccessorDeclaration(ancestor))
          visible ||= uiProperties.has(ancestor.name.getText(source));
        if (ts.isCallExpression(ancestor))
          visible ||= /(?:message\w*|notifications?)\??\.(?:success|error|warning|info)\??\.$/.test(
            ancestor.expression.getText(source) + '.',
          );
        if (ts.isNewExpression(ancestor) && /Error$/.test(ancestor.expression.getText(source)))
          visible = true;
        if (ts.isObjectLiteralExpression(ancestor)) {
          const names = ancestor.properties
            .filter(ts.isPropertyAssignment)
            .map((property) => property.name.text);
          if (names.includes('zh-CN') && names.includes('en-US')) {
            translated = true;
            break;
          }
        }
        if (
          ts.isCallExpression(ancestor) &&
          /(?:^|\.)(?:t|\w+T|\w+Text|\w+Message|translate\w*)$/.test(
            ancestor.expression.getText(source),
          )
        ) {
          translated = true;
          break;
        }
        if (ts.isFunctionLike(ancestor) && !ts.isGetAccessorDeclaration(ancestor)) break;
      }
      if (
        visible &&
        !translated &&
        !technicalText.test(text) &&
        !/^(?:Ctrl|⌘|Alt|Shift)(?:[+/\s]+(?:Ctrl|⌘|Alt|Shift|[A-Z0-9]))+$/.test(text) &&
        /[\p{L}]/u.test(displayParts)
      ) {
        const position = source.getLineAndCharacterOfPosition(node.getStart(source));
        candidates.push({ file, line: position.line + 1, text });
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return candidates;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const scope = JSON.parse(fs.readFileSync(path.join(root, 'scripts/ui-i18n-scope.json'), 'utf8'));
  const audit = process.argv.includes('--inventory');
  const directories = audit
    ? [
        'apps',
        'packages',
        'vendor/claude-lib/packages/web-ui/src',
        'vendor/claude-lib/packages/locode-bridge/src',
      ]
    : scope.completedDirectories;
  const candidates = directories
    .flatMap((dir) => sourceFiles(path.join(root, dir)))
    .filter((file) => /\.[jt]sx?$/.test(file) && !/(?:\.test\.|\.spec\.|\.d\.ts$)/.test(file))
    .flatMap((file) =>
      findVisibleTextCandidates(
        path.relative(root, file).replaceAll('\\', '/'),
        fs.readFileSync(file, 'utf8'),
      ),
    );
  const exclusions = scope.excludedText;
  const remaining = candidates.filter(
    (candidate) =>
      !exclusions.some(
        (excluded) =>
          excluded.file === candidate.file &&
          excluded.text === candidate.text &&
          excluded.reason?.trim(),
      ),
  );
  if (audit) {
    const counts = {};
    for (const candidate of remaining) {
      const group = candidate.file.startsWith('packages/editor-plugins/')
        ? candidate.file.split('/').slice(0, 3).join('/')
        : candidate.file.split('/').slice(0, 2).join('/');
      counts[group] = (counts[group] ?? 0) + 1;
    }
    console.log(JSON.stringify(counts, null, 2));
    console.log(
      `Static UI candidates: ${remaining.length}. Manual source classification is required.`,
    );
  } else {
    for (const candidate of remaining)
      console.error(
        `${candidate.file}:${candidate.line}: unclassified UI text ${JSON.stringify(candidate.text)}`,
      );
    if (remaining.length) process.exitCode = 1;
    else
      console.log(
        `UI text check: ${directories.length} completed directories; ${exclusions.length} explicit source exclusions. Manual source boundaries are recorded in the inventory.`,
      );
  }
}
