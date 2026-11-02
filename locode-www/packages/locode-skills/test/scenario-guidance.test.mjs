import assert from 'node:assert/strict';
import test from 'node:test';
import { posix } from 'node:path';
import { readSkillFile } from '../src/index.mjs';
import { validateDocument } from '../../../skills/locode/scripts/document-validation.mjs';

const recipes = [
  'workflow-business-integration',
  'metadata-governance',
  'sql-lineage',
  'quality-job',
  'data-integration',
];

test('scenario routes and their selected node contracts are readable from the actual bundle', () => {
  const workflow = readSkillFile('locode-api', 'references/api-authoring-workflow.md');
  for (const name of recipes) {
    const path = `references/recipes/${name}.md`;
    assert.ok(workflow.includes(`recipes/${name}.md`), `${name} must be discoverable`);
    const recipe = readSkillFile('locode-api', path);
    const links = [...recipe.matchAll(/\]\(([^)]+)\)/g)].map((match) => match[1]);
    assert.ok(links.length > 0, `${name} must select real contracts`);
    for (const link of links) {
      if (link.includes('://') || link.startsWith('#')) continue;
      const target = posix.normalize(posix.join(posix.dirname(path), link.split('#')[0]));
      assert.ok(readSkillFile('locode-api', target).length > 0, `${path}: ${target}`);
    }
  }
});

test('the authored approval example follows native categories, owner and persisted-result topology', () => {
  const example = JSON.parse(
    readSkillFile('locode-flow', 'references/examples/approval-flow.flow.json'),
  );
  assert.deepEqual(validateDocument({ kind: 'flow', content: example }), []);

  const bad = structuredClone(example);
  delete bad.attrs.moduleId;
  const assignment = bad.nodes.find((node) => node.type === 'instance');
  assignment.properties.roleType = 'R';
  const resultEdge = bad.edges.find((edge) =>
    edge.properties?.transCondition?.includes('_approveResult_'),
  );
  assert.ok(resultEdge);
  resultEdge.properties.transCondition = "_approveResult == 'agree'";
  const issues = validateDocument({ kind: 'flow', content: bad });
  assert.ok(issues.some((issue) => issue.target.path === '/attrs/moduleId'));
  assert.ok(issues.some((issue) => issue.code === 'FLOW_ROLE_TYPE'));
  assert.ok(issues.some((issue) => issue.code === 'FLOW_APPROVAL_TRANSIENT'));
});
