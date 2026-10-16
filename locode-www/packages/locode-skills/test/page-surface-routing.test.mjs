import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createSkillsBundle, resolveCanonicalSkillsRoot } from '../src/manifest.mjs';

const skillsRoot = resolveCanonicalSkillsRoot();
const bundle = createSkillsBundle();

function read(skill, path) {
  const resource = bundle.filesBySkill.get(skill).find((file) => file.relativePath === path);
  assert.ok(resource, `missing portable resource: ${skill}/${path}`);
  const text = resource.content.toString('utf8');
  assert.equal(text, readFileSync(join(skillsRoot, skill, path), 'utf8').replaceAll('\r\n', '\n'));
  return text;
}

test('entry routing and portable guidance default unspecified new pages to PC and preserve mobile opt-in', () => {
  const instructions = readFileSync(join(skillsRoot, 'AGENTS.md'), 'utf8');
  assert.match(instructions, /未指定终端时默认生成 PC/);
  assert.match(instructions, /fileType:"page".*surface:"page"/);
  assert.match(instructions, /不必为默认选择另行询问/);
  assert.match(instructions, /明确要求仅移动端.*locode-mobile/);
  assert.match(instructions, /明确要求双端.*独立文档 ID.*分别验收/);
  assert.match(instructions, /修改已有页面保留其终端/);
  assert.match(instructions, /skill:\/\/locode\/references\/business-delivery-workflow\.md/);
  const locode = read('locode', 'SKILL.md');
  assert.match(locode, /without an explicit surface requirement, default to PC/);
  assert.match(locode, /Explicit mobile page or existing mobile target edit[\s\S]+`locode-mobile`/);
});

test('page selection keeps explicit mobile-only and dual-surface delivery independent', () => {
  const workflow = read('locode', 'references/business-delivery-workflow.md');
  assert.match(workflow, /Without an explicit surface requirement, default to PC/);
  assert.match(workflow, /Do not ask merely to confirm the PC default/);
  assert.match(workflow, /only mobile[\s\n]+pages uses `\.mobile\.json`/);
  assert.match(workflow, /PC and mobile are both explicitly requested/);
  assert.match(workflow, /independent[\s\n]+document IDs/);
  assert.match(workflow, /navigation and references bound to the intended surface's actual IDs/);
  assert.match(workflow, /accept each surface separately/);
  assert.match(workflow, /Editing an existing target preserves its surface, identity/);
  assert.match(workflow, /does not convert or regenerate existing pages/);
});

test('both domain skills retain the default, opt-in and existing-target boundaries', () => {
  const pc = read('locode-page', 'SKILL.md');
  const mobile = read('locode-mobile', 'SKILL.md');
  assert.match(pc, /New pages default to PC when no surface is explicitly requested/);
  assert.match(pc, /Explicit mobile-only work follows[\s\n]+`locode-mobile`/);
  assert.match(pc, /separate[\s\n]+document IDs, surface-specific navigation and acceptance/);
  assert.match(
    pc,
    /existing target preserves its surface unless conversion is explicitly requested/,
  );
  assert.match(mobile, /mobile output is explicitly requested or when editing an existing mobile/);
  assert.match(
    mobile,
    /without an explicit surface requirement default to PC through `locode-page`/,
  );
  assert.match(mobile, /Explicit mobile-only scope creates only the requested mobile pages/);
  assert.match(mobile, /does not convert existing mobile pages to PC/);
});

test('planning records the default source and distinct acceptance without inventing confirmation', () => {
  const plan = read('locode', 'references/sop-plan-guidance.md');
  const template = read('locode', 'assets/plan-template.md');
  assert.match(plan, /PC by platform default[\s\n]+when no surface was requested/);
  assert.match(plan, /Do not present the[\s\n]+default as developer confirmation/);
  assert.match(plan, /independent document IDs, navigation and[\s\n]+acceptance/);
  assert.match(plan, /Existing mobile pages alone do not choose[\s\n]+the surface for new pages/);
  assert.match(template, /页面终端与来源：未指定时按平台默认生成 PC/);
  assert.match(template, /双端分别安排独立文档 ID、对应导航及验收/);
  assert.match(template, /不把默认标为开发者确认/);
});

test('requirements distinguish explicit source, platform default and conflicting instructions', () => {
  const requirements = read('locode-requirements', 'references/requirement-document.md');
  const workflow = read('locode', 'references/business-delivery-workflow.md');
  assert.match(
    requirements,
    /source\. If no surface was requested, record PC as the platform default/,
  );
  assert.match(requirements, /not a developer-confirmed[\s\n]+requirement/);
  assert.match(requirements, /do not ask merely to confirm that default/);
  assert.match(requirements, /Explicit conflicting surface choices[\s\n]+need clarification/);
  assert.match(workflow, /Do not infer mobile scope from[\s\n]+employee\/approval use cases/);
  assert.match(workflow, /If explicit sources conflict, clarify the affected output/);
  assert.match(workflow, /verify the actual saved fileType and PageSchema surface on readback/);
});
