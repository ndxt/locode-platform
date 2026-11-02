import assert from 'node:assert/strict';
import test from 'node:test';
import {
  projectSubagentRoleModels,
  retainSubagentRoleModels,
  previousSubagentRoleModels,
} from '../src/subagentRoleModels.js';

test('role model migration projects only three active roles and retains user choices as data', () => {
  const stored = {
    explore: 'small',
    writer: 'large',
    review: 'judge',
    test: 'judge',
    plan: 'planner',
  };
  assert.deepEqual(projectSubagentRoleModels(stored), {
    analyze: 'small',
    implement: 'large',
    verify: 'judge',
  });
  assert.deepEqual(retainSubagentRoleModels(stored), stored);
  assert.deepEqual(previousSubagentRoleModels(stored), stored);
});

test('conflicting review and test models inherit rather than picking either silently', () => {
  const stored = { review: 'review-model', test: 'test-model' };
  assert.deepEqual(projectSubagentRoleModels(stored), {});
  assert.deepEqual(previousSubagentRoleModels(stored), stored);
  assert.deepEqual(projectSubagentRoleModels({ ...stored, verify: 'chosen' }), {
    verify: 'chosen',
  });
  assert.deepEqual(projectSubagentRoleModels({ review: 'single' }), { verify: 'single' });
});

test('an explicit inherited model survives old choices and invalid preference data', () => {
  assert.deepEqual(
    projectSubagentRoleModels({ analyze: '', explore: 'old', verify: '', review: 'judge' }),
    {},
  );
  assert.deepEqual(retainSubagentRoleModels({ analyze: '', verify: 3, unused: null }), {
    analyze: '',
  });
  assert.deepEqual(projectSubagentRoleModels(null), {});
});
