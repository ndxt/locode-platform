import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import ts from 'typescript';

const nlsIndex = JSON.parse(fs.readFileSync(new URL('./nls-index.json', import.meta.url), 'utf8'));
const runtimePath = fileURLToPath(new URL('./src/monaco-nls.ts', import.meta.url)).replaceAll('\\', '/');
const factory = ts.factory;
const runtimeIdentifier = (name) => factory.createIdentifier(name);
const arrow = (expression) => factory.createArrowFunction(undefined, undefined, [], undefined,
  factory.createToken(ts.SyntaxKind.EqualsGreaterThanToken), expression);

export function transformMonacoLocale(source, id) {
  const normalized = id.replaceAll('\\', '/').split('?')[0];
  const marker = '/monaco-editor/esm/';
  const at = normalized.lastIndexOf(marker);
  if (at < 0 || !normalized.endsWith('.js')) return;
  const scope = normalized.slice(at + marker.length, -3);
  if (scope === 'vs/nls') return `export { localize, getConfiguredDefaultLocale } from ${JSON.stringify(runtimePath)};`;
  const sf = ts.createSourceFile(id, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const lazyNames = new Set();
  const isLocalize = (node) => ts.isCallExpression(node) &&
    ((ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'localize') ||
      (ts.isIdentifier(node.expression) && node.expression.text === 'localize'));
  for (const statement of sf.statements) {
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.initializer && isLocalize(declaration.initializer)) lazyNames.add(declaration.name.text);
    }
    if (ts.isImportDeclaration(statement) && statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)) {
      for (const imported of statement.importClause.namedBindings.elements) if (imported.name.text.startsWith('NLS_')) lazyNames.add(imported.name.text);
    }
  }
  let usedBindings = false;
  const hasLocalizedValue = (node) => {
    let found = false;
    const scan = (child) => {
      if (isLocalize(child) || ts.isIdentifier(child) && lazyNames.has(child.text)) found = true;
      else if (!ts.isObjectLiteralExpression(child) && !ts.isArrayLiteralExpression(child) &&
        !ts.isNewExpression(child) && !ts.isArrowFunction(child) && !ts.isFunctionExpression(child)) ts.forEachChild(child, scan);
    };
    scan(node); return found;
  };
  const transform = (context) => {
    const visit = (node) => {
      if (isLocalize(node)) {
        const keyNode = node.arguments[0];
        const key = ts.isStringLiteral(keyNode) ? keyNode.text : ts.isObjectLiteralExpression(keyNode) ? keyNode.properties.find((p) => p.name?.getText(sf) === 'key')?.initializer?.text : undefined;
        const candidates = nlsIndex[scope]?.[key];
        if (!candidates?.length) throw new Error(`Missing Monaco NLS resource: ${scope}#${key}`);
        const message = node.arguments[1];
        const selected = candidates.find((candidate) => candidate.message === message?.text);
        if (!selected) throw new Error(`Ambiguous Monaco NLS resource: ${scope}#${key}`);
        return factory.updateCallExpression(node, node.expression, node.typeArguments,
          [factory.createStringLiteral(selected.key), ...node.arguments.slice(1).map((arg) => ts.visitNode(arg, visit))]);
      }
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && lazyNames.has(node.name.text) && node.initializer) {
        return factory.updateVariableDeclaration(node, node.name, node.exclamationToken, node.type, arrow(ts.visitNode(node.initializer, visit)));
      }
      if (ts.isIdentifier(node) && lazyNames.has(node.text)) {
        const parent = node.parent;
        if (!(ts.isVariableDeclaration(parent) && parent.name === node) && !ts.isImportSpecifier(parent) && !ts.isExportSpecifier(parent) && !(ts.isPropertyAccessExpression(parent) && parent.name === node)) {
          return factory.createCallExpression(node, undefined, []);
        }
      }
      if (ts.isObjectLiteralExpression(node)) {
        let localized = false;
        const properties = node.properties.map((property) => {
          if (ts.isPropertyAssignment(property) && (hasLocalizedValue(property.initializer) ||
            ['label', 'title', 'ariaLabel', 'placeholder', 'tooltip'].includes(property.name.getText(sf)) &&
            ts.isPropertyAccessExpression(property.initializer))) {
            localized = true;
            return factory.updatePropertyAssignment(property, property.name,
              factory.createCallExpression(runtimeIdentifier('monacoLocalizedValue'), undefined, [arrow(ts.visitNode(property.initializer, visit))]));
          }
          return ts.visitNode(property, visit);
        });
        const object = factory.updateObjectLiteralExpression(node, properties);
        if (localized) { usedBindings = true; return factory.createCallExpression(runtimeIdentifier('monacoLocalizedObject'), undefined, [object]); }
        return object;
      }
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'setAttribute' &&
        ts.isStringLiteral(node.arguments[0]) && ['title', 'aria-label', 'placeholder'].includes(node.arguments[0].text) && node.arguments.length === 2) {
        usedBindings = true;
        return factory.createCallExpression(runtimeIdentifier('bindMonacoAttribute'), undefined,
          [ts.visitNode(node.expression.expression, visit), node.arguments[0], arrow(ts.visitNode(node.arguments[1], visit))]);
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left) &&
        !node.right.getText(sf).includes(node.left.getText(sf)) &&
        (['title', 'textContent', 'innerText', 'ariaLabel'].includes(node.left.name.text) || hasLocalizedValue(node.right))) {
        usedBindings = true;
        return factory.createCallExpression(runtimeIdentifier('bindMonacoProperty'), undefined,
          [ts.visitNode(node.left.expression, visit), factory.createStringLiteral(node.left.name.text), arrow(ts.visitNode(node.right, visit))]);
      }
      return ts.visitEachChild(node, visit, context);
    };
    return (root) => ts.visitNode(root, visit);
  };
  const result = ts.transform(sf, [transform]);
  let code = ts.createPrinter().printFile(result.transformed[0]);
  result.dispose();
  if (scope === 'vs/editor/browser/editorExtensions') {
    code = code.replace('this.label = opts.label;', 'Object.defineProperty(this, "label", { get: () => opts.label });')
      .replace('item.title = opts.label;', 'Object.defineProperty(item, "title", { configurable: true, get: () => opts.label });');
  }
  if (scope === 'vs/base/browser/ui/findinput/findInput' || scope === 'vs/base/browser/ui/findinput/replaceInput') {
    code = code.replace(/this\.label = (.+);/, 'Object.defineProperty(this, "label", { get: () => $1 });');
    code = code.replace(/this\.placeholder = (.+);/, 'Object.defineProperty(this, "placeholder", { get: () => $1 });');
  }
  if (scope === 'vs/editor/browser/widget/codeEditorWidget') code = code.replace('new InternalEditorAction(action.id, action.label,', 'new InternalEditorAction(action.id, () => action.label,');
  if (scope === 'vs/editor/common/editorAction') code = code.replace('this.label = label;', 'Object.defineProperty(this, "label", { get: () => typeof label === "function" ? label() : label });');
  if (scope === 'vs/platform/actions/common/actions') {
    code = code.replace('this.label = MenuItemAction.label(item, options);', 'Object.defineProperty(this, "label", { configurable: true, get: () => this._localizedToggledTitle ? this._localizedToggledTitle() : MenuItemAction.label(item, options) });')
      .replace("this.label = typeof toggled.title === 'string' ? toggled.title : toggled.title.value;", "this._localizedToggledTitle = () => typeof toggled.title === 'string' ? toggled.title : toggled.title.value;");
    code = code.replace("super(`submenuitem.${item.submenu.id}`, typeof item.title === 'string' ? item.title : item.title.value,", "super(`submenuitem.${item.submenu.id}`, () => typeof item.title === 'string' ? item.title : item.title.value,");
  }
  if (scope === 'vs/base/common/actions') {
    code = code.replace('return this._label;', 'return typeof this._label === "function" ? this._label() : this._label;');
    code = code.replace('this.label = label;', 'Object.defineProperty(this, "label", { get: () => typeof label === "function" ? label() : label });');
  }
  if (scope === 'vs/editor/contrib/contextmenu/browser/contextmenu') {
    code = code.replace('new SubmenuAction(action.id, action.label,', 'new SubmenuAction(action.id, () => action.label,');
  }
  if (scope === 'vs/editor/standalone/browser/standaloneCodeEditor') {
    usedBindings = true;
    code = code.replace('createAriaDomNode(options.ariaContainerElement);', 'createAriaDomNode(options.ariaContainerElement); bindMonacoRefresh(this, target => { if (target.getModel()) target.updateOptions({ ariaLabel: (_options.ariaLabel || StandaloneCodeEditorNLS.editorViewAccessibleLabel) + ";" + StandaloneCodeEditorNLS.accessibilityHelpMessage }); });');
  }
  if (scope === 'vs/base/browser/ui/actionbar/actionViewItems') {
    usedBindings = true;
    code = code.replace('this._action = action;', 'this._action = action; bindMonacoRefresh(this, target => { if (target.element) target.handleActionChangeEvent({ label: true, tooltip: true }); });');
  }
  if (scope === 'vs/editor/contrib/find/browser/findWidget') {
    usedBindings = true;
    code = code.replace('this._state = state;', 'this._state = state; bindMonacoRefresh(this, target => { if (target._isVisible) { target._findInput.inputBox.setPlaceHolder(NLS_FIND_INPUT_PLACEHOLDER()); target._replaceInput.inputBox.setPlaceHolder(NLS_REPLACE_INPUT_PLACEHOLDER()); target._updateMatchesCount(); } });');
  }
  if (usedBindings) code = `import { bindMonacoProperty, bindMonacoAttribute, bindMonacoRefresh, monacoLocalizedObject, monacoLocalizedValue } from ${JSON.stringify(runtimePath)};\n` + code;
  return code;
}

export function monacoLocalePlugin() {
  const require = createRequire(import.meta.url);
  const installed = JSON.parse(fs.readFileSync(require.resolve('monaco-editor/package.json'), 'utf8'));
  if (installed.version !== '0.38.0') throw new Error(`Monaco NLS adapter requires reviewed 0.38.0 resources; found ${installed.version}`);
  return {
    name: 'locode-monaco-locale', enforce: 'pre',
    config: () => ({ optimizeDeps: { exclude: ['monaco-editor'] } }),
    transform: transformMonacoLocale,
  };
}
