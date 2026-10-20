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
    'Read mcp__locode_plan__read before work.\n',
    'Save mcp__locode_plan__stage after every tool.\n',
    'Use mcp__locode_plan_host__bind_plan before execution.\n',
    '```locode-progress\n{"targets":[]}\n```\n',
    '```task-requirements\n{"requirements":[]}\n```\n',
    'Register batch.requirementSource from the Markdown plan.\n',
    'Allocate requirementIds and requirementAllocations before work.\n',
    'Use TodoWrite.checkpoint after each batch.\n',
    'TodoWrite {"checkpoint":{"reason":"pause"}}\n',
  ]) {
    const result = validateFixture(source);
    assert.equal(result.status, 1, result.output);
    assert.match(
      result.output,
      /retired plan execution tool|embedded execution JSON|retired machine requirement control|retired model stopping control/,
    );
  }
});

test('plan content checker accepts ordinary Markdown and explicit creation with normal file IO', () => {
  const result = validateFixture(
    '# 模块计划\n\n### T01 采购审批\n- 完成条件：审批规则符合需求\n' +
      '- 核对：T01-A01 金额分支选择预期审批人\n\n' +
      'Use mcp__locode_plan_host__create_plan only for a requested new plan.\n' +
      'Read/Edit the ordinary file and use native file_read for saved evidence.\n' +
      'Use optional headings for the assigned scope, review, tests and progress.\n' +
      'Use actual target checks and dependencies; recording progress and internal persistence do not stop the run.\n',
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

test('planning with ontology remains discoverable and routes to the same portable SOP guidance', () => {
  const bundle = createSkillsBundle();
  const planner = bundle.manifest.skills.find((skill) => skill.name === 'locode');
  // The runtime shows at most 250 description characters before a Skill is loaded.
  assert.ok(planner.description.slice(0, 250).includes('研发框架'));
  const uri = 'skill://locode/references/sop-plan-guidance.md';
  const instructions = readFileSync(join(skillsRoot, 'AGENTS.md'), 'utf8');
  const ontology = bundle.filesBySkill
    .get('locode-ontology')
    .find((file) => file.relativePath === 'SKILL.md')
    .content.toString('utf8');
  for (const entry of [instructions, ontology]) assert.ok(entry.includes(uri));
  const [owner, ...path] = uri.slice('skill://'.length).split('/');
  const guidance = bundle.filesBySkill
    .get(owner)
    .find((file) => file.relativePath === path.join('/'));
  assert.ok(guidance, 'the planning route must resolve to a distributed resource');
  const text = guidance.content.toString('utf8');
  assert.ok(text.includes('mcp__locode_plan_host__create_plan'));
  assert.ok(text.includes('expectedAbsent:true'));
  assert.ok(text.includes('ordinary file reading/editing/saving'));
  assert.ok(text.includes('development, review and tests'));
  assert.doesNotMatch(text, /mcp__locode_plan__(?:read|stage)|mcp__locode_plan_host__bind_plan/);
});
