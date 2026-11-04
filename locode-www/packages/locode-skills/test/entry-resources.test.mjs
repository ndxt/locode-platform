import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readSkillFile } from '../src/index.mjs';
import { createSkillsBundle, SKILL_NAMES } from '../src/manifest.mjs';

const entrySkills = SKILL_NAMES;

test('authored usage guidance remains reachable from its generated contract as an exact skill resource', () => {
  const bundle = createSkillsBundle();
  const directories = {
    'locode-page': 'components',
    'locode-api': 'nodes',
    'locode-flow': 'nodes',
    'locode-mobile': 'components',
  };
  let visited = 0;
  for (const [skillName, directory] of Object.entries(directories)) {
    const files = bundle.filesBySkill.get(skillName);
    for (const file of files.filter((file) => file.relativePath.startsWith('references/usage/'))) {
      const relative = file.relativePath.slice('references/usage/'.length);
      const contract = assertReadableResource(
        bundle,
        skillName,
        `references/${directory}/${relative}`,
      );
      assert.ok(
        contract.includes(`skill://${skillName}/${file.relativePath}`),
        `${relative} must link its usage rules`,
      );
      const guidance = assertReadableResource(bundle, skillName, file.relativePath);
      assert.ok(guidance.length > 80, `${relative} must preserve substantive guidance`);
      visited++;
    }
  }
  assert.ok(visited > 0);
});

// Representative current domain references must be bundled; obsolete paths are not a compatibility contract.
const domainReferences = {
  'locode-requirements': ['references/source-evidence.md', 'references/requirement-document.md'],
  'locode-mobile': [
    'references/runtime-rules.md',
    'references/list-rules.md',
    'references/form-rules.md',
    'references/overlay-rules.md',
    'references/page-input.md',
    'references/route-workflow.md',
  ],
  'locode-react-page': [
    'references/runtime-bridge.md',
    'references/page-input.md',
    'references/project-modules.md',
    'references/external-assets.md',
    'references/live-workflow.md',
    'references/examples/basic.page.tsx',
  ],
  'locode-db': ['references/offline-workflow.md', 'references/metadata-column-behavior.md'],
  'locode-flow': [
    'references/action-workflow.md',
    'references/definition-workflow.md',
    'references/instance-workflow.md',
  ],
  'locode-ontology': [
    'references/objects-actions.md',
    'references/context-generation.md',
    'references/reviewed-generation.md',
    'references/validation-security.md',
  ],
  locode: [
    'references/business-delivery-workflow.md',
    'references/sop-plan-guidance.md',
    'references/minimal-dsl.md',
    'references/artifact-identity.md',
    'references/cross-domain-acceptance.md',
    'references/durable-task-workflow.md',
    'references/live-mcp-progressive-workflow.md',
    'references/file-relationships.md',
    'references/dictionary-writes.md',
    'references/checklist.md',
    'references/validation-rules.md',
  ],
  'locode-api': [
    'references/api-authoring-workflow.md',
    'references/api-contract-metadata.md',
    'references/api-contract-workflow.md',
    'references/api-gateway-schema.md',
    'references/value-expressions.md',
    'references/metadata-reference-fields.md',
    'references/nodes/index.md',
    'references/recipes/index.md',
    'references/recipes/crud-api-set.md',
    'references/recipes/workflow-business-integration.md',
    'references/recipes/metadata-governance.md',
    'references/recipes/sql-lineage.md',
    'references/recipes/quality-job.md',
    'references/recipes/data-integration.md',
    'references/recipes/page-callgateway-map.md',
    'references/recipes/expression-functions.md',
    'references/checklist.md',
    'references/validation-rules.md',
  ],
  'locode-page': [
    'references/page-schema.md',
    'references/page-patterns.md',
    'references/metadata-reference-fields.md',
    'references/components/index.md',
    'references/components/other/agent-bubble.md',
    'references/recipes/index.md',
    'references/recipes/runtime-context.md',
    'references/recipes/context-schema.md',
    'references/recipes/editable-detail-table.md',
    'references/recipes/agent-bubble.md',
    'references/checklist.md',
    'references/validation-rules.md',
  ],
};

test('entrypoint reference paths are bundled and readable through the skill package', () => {
  const bundle = createSkillsBundle();
  for (const skillName of entrySkills) {
    const entry = assertReadableResource(bundle, skillName, 'SKILL.md');
    const paths = literalReferencePaths(entry);
    const qualified = [...entry.matchAll(/`skill:\/\/([^/`]+)\/(references\/[^`\s]+)`/g)].map(
      (match) => ({ skillName: match[1], path: match[2] }),
    );
    assert.ok(paths.length > 0, `${skillName} must route to concrete references`);
    for (const path of paths) {
      const local = bundle.filesBySkill.get(skillName)?.some((file) => file.relativePath === path);
      // Cross-skill prose may use a relative path alongside its exact qualified
      // Web URI. Resolve that declared owner, rather than guessing from filenames.
      const owners = new Set(
        qualified.filter((item) => item.path === path).map((item) => item.skillName),
      );
      if (!local)
        assert.equal(owners.size, 1, `${skillName}/${path} needs an explicit resource owner`);
      assertReadableResource(bundle, local ? skillName : [...owners][0], path);
    }
    for (const resource of qualified) {
      assertReadableResource(bundle, resource.skillName, resource.path);
    }
  }
});

test('registered entries and current domain references are readable', () => {
  const bundle = createSkillsBundle();
  for (const skillName of SKILL_NAMES) {
    assertReadableResource(bundle, skillName, 'SKILL.md');
  }
  for (const [skillName, paths] of Object.entries(domainReferences)) {
    for (const path of paths) {
      const content = assertReadableResource(bundle, skillName, path);
      for (const match of content.matchAll(/`skill:\/\/([^/`]+)\/(references\/[^`\s]+)`/g)) {
        assertReadableResource(bundle, match[1], match[2]);
      }
    }
  }
});

test('bundled DB tool references resolve to canonical native or editor-host tool names', () => {
  const bundle = createSkillsBundle();
  const definitions = [
    '../../../vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts',
    '../../../vendor/claude-lib/packages/locode-bridge/src/locodeDatabaseMcpTools.ts',
  ].map((path) => readFileSync(new URL(path, import.meta.url), 'utf8'));
  const toolNames = new Set(
    definitions.flatMap((source) =>
      [...source.matchAll(/export const \w+_TOOL_NAME\s*=\s*'(mcp__[a-z0-9_]+)'/g)].map(
        (match) => match[1],
      ),
    ),
  );
  let checked = 0;
  for (const file of bundle.filesBySkill.get('locode-db')) {
    if (!file.relativePath.endsWith('.md')) continue;
    // Include malformed Markdown-emphasis spellings so they cannot silently evade validation.
    for (const match of file.content.toString('utf8').matchAll(/\bmcp(?:__|\*\*)[a-z0-9_*]+/g)) {
      assert.ok(
        toolNames.has(match[0]),
        `locode-db/${file.relativePath} references an unregistered tool: ${match[0]}`,
      );
      checked++;
    }
  }
  assert.ok(checked > 0, 'DB guidance must include discoverable canonical tool references');
});

test('ontology guidance keeps native publication distinct from reviewed-draft generation', () => {
  const bundle = createSkillsBundle();
  const publication = assertReadableResource(
    bundle,
    'locode-ontology',
    'references/validation-security.md',
  );
  const generation = assertReadableResource(
    bundle,
    'locode-ontology',
    'references/reviewed-generation.md',
  );
  assert.ok(publication.includes('mcp__locode_artifact__publish'));
  assert.ok(publication.includes('Model Review panel'));
  assert.ok(generation.includes('not an ontology publication receipt'));
  assert.ok(generation.includes('review status is not a generation prerequisite'));
  assert.ok(publication.includes('optional assistance, not publication or generation gates'));
});

test('bundled ontology editing and review routes match the supported tools and actual UI labels', () => {
  const bundle = createSkillsBundle();
  const entry = assertReadableResource(bundle, 'locode-ontology', 'SKILL.md');
  const editing = assertReadableResource(
    bundle,
    'locode-ontology',
    'references/objects-actions.md',
  );
  const review = assertReadableResource(
    bundle,
    'locode-ontology',
    'references/validation-security.md',
  );
  for (const content of [entry, editing]) {
    assert.ok(content.includes('mcp__locode_file__read'));
    assert.ok(content.includes('Read') && content.includes('Edit'));
    assert.match(
      content,
      /artifact batch tools do not accept ontology|batch schemas do not accept\s+ontology/,
    );
  }
  assert.match(editing, /file_read.*does not satisfy/);
  assert.match(editing, /Matching native content needs no additional artifact commit/);
  const definitions = readFileSync(
    new URL(
      '../../../vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts',
      import.meta.url,
    ),
    'utf8',
  );
  const batch = definitions.slice(definitions.indexOf('function artifactBatchInputSchema()'));
  const docTypeEnum = batch.match(/docType:\s*\{\s*type:\s*'string',\s*enum:\s*\[([^\]]+)\]/);
  assert.ok(docTypeEnum, 'artifact batch inputs must declare the supported docType values');
  const types = [...docTypeEnum[1].matchAll(/'([^']+)'/g)].map((item) => item[1]);
  for (const type of ['tableDesign', 'requirement', 'plan', 'ontoCandidate']) {
    assert.ok(types.includes(type), `artifact batch inputs must support ${type}`);
  }
  assert.ok(!types.includes('ontology'), 'guidance must not invent a generic ontology stage route');
  const labels = JSON.parse(
    readFileSync(
      new URL('../../editor-plugins/ontology/src/locales/zh-CN.json', import.meta.url),
      'utf8',
    ),
  );
  const panel =
    labels[
      'plugin.createOntologyStudioPlugin.contributes.bottomPanelTabs.label.validationAndPublication'
    ];
  const more = labels['modelGraph.ModelGraph.aria-label.moreActions'];
  for (const content of [entry, review]) {
    assert.ok(content.includes(panel));
    assert.ok(content.includes('Ctrl+J'));
  }
  assert.ok(review.includes(more));
  assert.match(review, /edits require fresh source evidence/);
  assert.match(
    review,
    /Neither Browser nor stdio currently exposes a native ontology publication tool/,
  );
});

test('ontology live diagnostics discover exact supported tools and do not substitute schema reads', () => {
  const bundle = createSkillsBundle();
  const entry = assertReadableResource(bundle, 'locode-ontology', 'SKILL.md');
  const review = assertReadableResource(
    bundle,
    'locode-ontology',
    'references/validation-security.md',
  );
  const discovery = JSON.parse(review.match(/```json\s*([\s\S]*?)```/)[1]);
  assert.deepEqual(discovery.names, [
    'mcp__locode_ontology__validate',
    'mcp__locode_ontology__drift',
  ]);
  assert.equal(typeof discovery.query, 'string');
  const definitions = readFileSync(
    new URL(
      '../../../vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.ts',
      import.meta.url,
    ),
    'utf8',
  );
  for (const name of discovery.names) {
    assert.ok(definitions.includes(`'${name}'`), `${name} must be a canonical runtime tool`);
    assert.ok(entry.includes(name));
  }
  assert.match(review, /discovery starts again for each new user run/);
  assert.match(review, /schema`\s+only reads JSON Schema and cannot substitute/);
  assert.match(review, /required tool unavailable/);
});

function literalReferencePaths(content) {
  const paths = [
    ...content.matchAll(/`(references\/[^`\s]+)`/g),
    ...content.matchAll(/\]\((references\/[^)\s]+)\)/g),
  ].map((match) => match[1]);
  // A notation placeholder or example glob is not a literal resource URI.
  return [...new Set(paths.filter((path) => path !== 'references/...' && !path.includes('*')))];
}

function assertReadableResource(bundle, skillName, path) {
  const webUri = `skill://${skillName}/${path}`;
  assert.ok(
    path === 'SKILL.md' || path.startsWith('references/'),
    `${webUri} is outside the Web sidecar's published resource directories`,
  );
  assert.ok(!/[?#]/.test(path), `${webUri} must identify a whole resource file`);
  assert.ok(
    !path.split('/').some((segment) => !segment || segment === '.' || segment === '..'),
    `${webUri} must use a complete relative path`,
  );
  const file = bundle.filesBySkill.get(skillName)?.find((item) => item.relativePath === path);
  assert.ok(file, `${webUri} is missing from the portable skill bundle`);
  const content = readSkillFile(skillName, path);
  assert.equal(content, file.content.toString('utf8'), `${webUri} differs from bundled source`);
  assert.ok(content.trim().length > 0, `${webUri} must not be empty`);
  return content;
}
