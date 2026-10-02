import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateReactPageProject,
  buildReactPageDraftPageDefinition,
  extractReactPageModulesFromDraft,
} from '../src/reactPageSource.js';
test('React project validates bundled imports and preserves modules through draft', () => {
  const source = "import { Detail } from './panels/detail'; export default Detail;";
  const modules = {
    './panels/detail.tsx': "import { label } from '../shared'; export const Detail = () => label;",
    './shared.ts': "export const label = 'catalog';",
  };
  assert.deepEqual(validateReactPageProject(source, modules), []);
  assert.deepEqual(
    extractReactPageModulesFromDraft({
      pageDefinition: buildReactPageDraftPageDefinition(source, modules),
    }),
    modules,
  );
  assert.match(validateReactPageProject(source, {}).join(' '), /Missing local/);
  assert.match(
    validateReactPageProject(source, { '../escape.ts': 'export const x=1;' }).join(' '),
    /Invalid/,
  );
});

test('React project resolves nested imports, re-exports and directory indexes', () => {
  const source = "import { Detail } from './panels/detail'; export default Detail;";
  const modules = {
    'panels/detail.tsx': "export { Detail } from './nested/../view';",
    'panels/view.tsx': "import { label } from '../shared'; export const Detail = () => label;",
    'shared/index.ts': "export const label = 'catalog';",
  };
  assert.deepEqual(validateReactPageProject(source, modules), []);
});

test('React project does not resolve imports escaping the bundle root', () => {
  const modules = { 'shared.ts': "export const label = 'catalog';" };
  for (const specifier of ['../shared', './nested/../../shared']) {
    const source = `import { label } from '${specifier}'; export default () => label;`;
    assert.match(
      validateReactPageProject(source, modules).join(' '),
      /Missing local React Page module/,
    );
  }
  assert.match(
    validateReactPageProject("import { Detail } from './panels/detail'; export default Detail;", {
      ...modules,
      'panels/detail.tsx': "export { label as Detail } from '../../shared';",
    }).join(' '),
    /panels\/detail.tsx: Missing local React Page module/,
  );
});
