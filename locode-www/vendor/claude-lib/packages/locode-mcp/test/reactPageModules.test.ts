import test from 'node:test';
import assert from 'node:assert/strict';
import { validateReactPageProject, buildReactPageDraftPageDefinition, extractReactPageModulesFromDraft } from '../src/reactPageSource.js';
test('React project validates bundled imports and preserves modules through draft', () => {
  const source = "import { Detail } from './panels/detail'; export default Detail;";
  const modules = { './panels/detail.tsx': "import { label } from '../shared'; export const Detail = () => label;", './shared.ts': "export const label = 'catalog';" };
  assert.deepEqual(validateReactPageProject(source, modules), []);
  assert.deepEqual(extractReactPageModulesFromDraft({ pageDefinition: buildReactPageDraftPageDefinition(source, modules) }), modules);
  assert.match(validateReactPageProject(source, {}).join(' '), /Missing local/);
  assert.match(validateReactPageProject(source, { '../escape.ts': 'export const x=1;' }).join(' '), /Invalid/);
});
