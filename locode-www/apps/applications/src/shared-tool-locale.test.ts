import { afterEach, expect, it } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { expressionFunctionGroups } from '../../../packages/expression-tools/src/expression-functions';
import { FORMULA_QUICK_VARIABLES } from '../../../packages/formula-tools/src/formula-constants';

afterEach(() => changeLanguage('zh-CN'));

it('translates expression help while preserving every function key and inserted identifier', async () => {
  await changeLanguage('zh-CN');
  const identifiers = expressionFunctionGroups.flatMap((group) =>
    group.children.map((item) => ({ key: item.key, label: item.label })),
  );
  const title = expressionFunctionGroups[0]!.title;
  await changeLanguage('en-US');
  expect(expressionFunctionGroups[0]!.title).not.toBe(title);
  expect(expressionFunctionGroups[0]!.children[0]!.label).toBe('log');
  expect(expressionFunctionGroups.flatMap((group) =>
    group.children.map((item) => ({ key: item.key, label: item.label })),
  )).toEqual(identifiers);
});

it('translates workflow formula descriptions while preserving their source variable codes', async () => {
  await changeLanguage('zh-CN');
  const variables = FORMULA_QUICK_VARIABLES.map((item) => item.key);
  const description = FORMULA_QUICK_VARIABLES[0]!.description;
  await changeLanguage('en-US');
  expect(FORMULA_QUICK_VARIABLES[0]!.description).not.toBe(description);
  expect(FORMULA_QUICK_VARIABLES.map((item) => item.key)).toEqual(variables);
});
