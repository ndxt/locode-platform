import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createSkillsBundle, resolveCanonicalSkillsRoot } from '../src/manifest.mjs';

const skillsRoot = resolveCanonicalSkillsRoot();
const validator = join(skillsRoot, 'locode/scripts/validate-skill-content.mjs');

function validateFixture(source) {
  const root = mkdtempSync(join(tmpdir(), 'locode-plan-contract-'));
  try {
    const skill = join(root, 'locode');
    mkdirSync(skill);
    writeFileSync(join(skill, 'SKILL.md'), source);
    const result = spawnSync(process.execPath, [validator, root], { encoding: 'utf8' });
    assert.equal(result.error, undefined);
    return { status: result.status, output: result.stdout + result.stderr };
  } finally {
    // Delete only the unique fixture directory created above.
    rmSync(root, { recursive: true, force: true });
  }
}

test('plan content checker rejects retired tool callers and execution blocks', () => {
  for (const source of [
    'Read mcp__locode_progress__read, then stage progress.\n',
    '```locode-progress\n{"targets":[]}\n```\n',
    '```task-requirements\n{"requirements":[]}\n```\n',
  ]) {
    const result = validateFixture(source);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /retired structured plan|embedded execution JSON/);
  }
});

test('plan content checker accepts ordinary Markdown and current plan tool workflow', () => {
  const result = validateFixture(
    '# 模块计划\n\n### T01 采购审批\n- 完成条件：审批规则符合需求\n' +
      '- 核对：T01-A01 金额分支选择预期审批人\n\n' +
      'Use mcp__locode_plan__read and mcp__locode_plan__stage.\n' +
      'Do not introduce locode-progress or task-requirements JSON into the plan.\n',
  );
  assert.equal(result.status, 0, result.output);
});

test('portable bundle includes the editable plan asset and conditional SOP guidance', () => {
  const bundle = createSkillsBundle();
  const locode = bundle.filesBySkill.get('locode');
  for (const path of ['assets/plan-template.md', 'references/sop-plan-guidance.md']) {
    const file = locode.find((candidate) => candidate.relativePath === path);
    assert.ok(file, `missing portable plan resource: ${path}`);
    assert.equal(
      file.content.toString('utf8'),
      readFileSync(join(skillsRoot, 'locode', path), 'utf8'),
    );
  }
  const result = spawnSync(process.execPath, [validator, skillsRoot], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
