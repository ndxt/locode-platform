import assert from 'node:assert/strict';
import test from 'node:test';
import { findVisibleTextCandidates } from './check-ui-i18n.mjs';

test('finds both English and Chinese JSX and contribution text', () => {
  const code = `const item = {label: 'Issues', id: 'issues'}; const view = <button title="保存">Open</button>;`;
  assert.deepEqual(
    findVisibleTextCandidates('sample.tsx', code).map((item) => item.text),
    ['Issues', '保存', 'Open'],
  );
});

test('does not classify translated defaults, technical values or external content as fixed UI', () => {
  const code = `const label = t('title', {defaultValue: '标题'}); const view = <button>{user.name}</button>; const item = {label: 'SQL', id: 'Issues'};`;
  assert.deepEqual(findVisibleTextCandidates('sample.tsx', code), []);
});

test('finds conditional JSX, interpolated attributes, getter labels and local error text', () => {
  const code =
    "const item = {get label() { return '任务'; }}; const view = <button title={`Delete ${name}?`}>{busy ? 'Saving' : 'Save'}</button>; throw new Error('本地验证失败'); messageApi.warning('Blocked');";
  assert.deepEqual(
    findVisibleTextCandidates('sample.tsx', code).map((item) => item.text),
    ['任务', 'Delete ${name}?', 'Saving', 'Save', '本地验证失败', 'Blocked'],
  );
});

test('does not classify translated interpolation values or canonical business fields', () => {
  const code =
    "const item = {get label() { return pageText('title', { name: '业务名称' }); }, value: '业务值'}; const view = <button>{pageText('count', { count })}</button>;";
  assert.deepEqual(findVisibleTextCandidates('sample.tsx', code), []);
});

test('keeps conditional CSS, identifiers, and semantic message keys outside UI text', () => {
  const code =
    "const view = <>{open && <button className={active ? 'active button' : 'button'} data-testid={'submit-control'}>{erMessage('validation.localFailure')}{state === 'open' ? user.name : `${user.name} (${user.code})`}</button>}</>;";
  assert.deepEqual(findVisibleTextCandidates('sample.tsx', code), []);
});
