import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../../', import.meta.url));
const schemaRoot = path.join(root, 'locode-platform-core/src/test/resources/project-version-v2/contracts');
const archiveSchemaPath = path.join(
  root,
  'locode-platform-core/src/main/resources/project-version/manifest-v2.schema.json',
);
const fixtureRoot = path.join(root, 'locode-platform-core/src/test/resources/project-version-v2');
const pnpmRoot = path.join(root, 'locode-www/node_modules/.pnpm');
const ajvEntry = fs.readdirSync(pnpmRoot).find((name) => name.startsWith('ajv@8.'));
assert(ajvEntry, 'Existing frontend Ajv 8 dependency is required; no dependency is installed here.');
const require = createRequire(import.meta.url);
const Ajv = require(path.join(pnpmRoot, ajvEntry, 'node_modules/ajv')).default;
const ajv = new Ajv({ allErrors: true, strict: false });
const readJson = (filename) => JSON.parse(fs.readFileSync(filename, 'utf8'));
const archiveSchema = ajv.compile(readJson(archiveSchemaPath));
const commandSchema = ajv.compile(readJson(path.join(schemaRoot, 'version-command.schema.json')));
const endpointRoutes = {
  snapshotPlan: 'POST /app/git/{applicationId}/snapshot-plans',
  snapshotExecute: 'POST /app/git/{applicationId}/snapshots',
  syncPlan: 'POST /app/git/{applicationId}/sync-plans',
  syncExecute: 'POST /app/git/{applicationId}/syncs',
  manualSyncAbandon: 'POST /app/version/{applicationId}/operations/{operationId}/sync-abandonments',
  objectCommit: 'POST /app/git/{applicationId}/object-commits',
  exportPlan: 'POST /app/version/{applicationId}/export-plans',
  releasePlan: 'POST /app/version/{applicationId}/release-plans',
  releaseExecute: 'POST /app/version/{applicationId}/releases',
  restorePlan: 'POST /app/version/{applicationId}/restore-plans',
  restoreExecute: 'POST /app/version/{applicationId}/restores',
  importSessionCreate: 'POST /app/version/{applicationId}/import-sessions',
  importDesignPlan: 'POST /app/version/{applicationId}/import-sessions/{sessionId}/design-plans',
  importDesignExecute: 'POST /app/version/{applicationId}/import-sessions/{sessionId}/designs',
  importVerification: 'POST /app/version/{applicationId}/import-sessions/{sessionId}/verifications',
  importContentPlan: 'POST /app/version/{applicationId}/import-sessions/{sessionId}/import-plans',
  importContentExecute: 'POST /app/version/{applicationId}/import-sessions/{sessionId}/imports',
  importSessionAbandon: 'POST /app/version/{applicationId}/import-sessions/{sessionId}/abandon',
  operationResolution: 'POST /app/version/{applicationId}/operations/resolutions',
  operationReconciliation: 'POST /app/version/{applicationId}/operations/{operationId}/reconciliations',
  trackingReset: 'POST /app/version/{applicationId}/operations/tracking-resets',
  importSessionTakeover: 'POST /app/version/{applicationId}/import-sessions/{sessionId}/takeovers',
  importSessionDecisions: 'POST /app/version/{applicationId}/import-sessions/{sessionId}/decisions',
  importPublicationRetry: 'POST /app/version/{applicationId}/import-sessions/{sessionId}/publication-retries',
  retry: 'POST /app/version/{applicationId}/operations/{operationId}/retries',
  operationAbandon: 'POST /app/version/{applicationId}/operations/{operationId}/abandon',
};
const endpointSchemas = new Map(Object.keys(endpointRoutes).map((name) =>
  [name, ajv.getSchema(`urn:locode:version-command:v2#/definitions/${name}`)]));
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const normalized = (value) => {
  if (Array.isArray(value)) return value.map(normalized);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, normalized(value[key])]));
  }
  return value;
};
const canonical = (value) => JSON.stringify(normalized(value));
const objectKey = (value) => canonical(value);
const idPath = (id) => {
  const reserved = /^(?:\.|\.\.|\.git|(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.[\s\S]*)?)$/i.test(id);
  return [...id].map((character, index, all) => character.charCodeAt(0) < 32
    || character.charCodeAt(0) === 127 || '%<>:"/\\|?*'.includes(character)
    || reserved && index === 0 || index === all.length - 1 && ['.', ' '].includes(character)
    ? `%${character.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}` : character).join('');
};
const rolePath = (roleCode, name) => `.locode/config/role/${idPath(roleCode)}/${name}.json`;
const ontologyPath = (ontologyId, name, version) =>
  `.locode/ontology/${idPath(ontologyId)}/${name}_${idPath(version)}.json`;
const staticPrefix = '.locode/static/';
const staticMediaType = 'application/octet-stream';
const isStaticFile = (filename) => filename.startsWith(staticPrefix)
  && filename.length > staticPrefix.length;
const businessDigest = (manifest) => sha(Buffer.from(canonical(Object.fromEntries(
  Object.entries(manifest).filter(([key]) => ![
    'contentDigest', 'createdAt', 'createdBy', 'captureRevision',
  ].includes(key)),
)), 'utf8'));
const clone = (value) => structuredClone(value);
const replaceJsonFile = (manifest, files, filename, body) => {
  const bytes = Buffer.from(`${JSON.stringify(body, null, 2)}\n`, 'utf8');
  files.set(filename, bytes);
  const entry = manifest.files.find((item) => item.path === filename);
  Object.assign(entry, { bytes: bytes.length, sha256: sha(bytes) });
};
const validRevision = (value) => typeof value === 'string'
  && /^(0|[1-9][0-9]*)$/.test(value) && BigInt(value) <= 9223372036854775807n;
const checkCommand = ({ requestSchema, endpoint, body }) => endpointRoutes[requestSchema] === endpoint
  && endpointSchemas.get(requestSchema)?.(body)
  && commandSchema(body)
  && ['sourceRevision', 'expectedRevision', 'expectedGeneration', 'expectedSessionRevision', 'configRevision']
    .every((field) => body?.[field] == null || validRevision(body[field]))
  && (requestSchema !== 'importDesignPlan'
    || new Set(body.databaseMappings.map((row) => row.sourceServiceId)).size === body.databaseMappings.length);

function loadPackage(name) {
  const base = path.join(fixtureRoot, name);
  const manifest = readJson(path.join(base, 'manifest.json'));
  const files = new Map();
  function walk(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const filename = path.join(directory, entry.name);
      assert(!entry.isSymbolicLink(), 'Contract fixtures cannot contain symbolic links.');
      if (entry.isDirectory()) walk(filename);
      else if (filename !== path.join(base, 'manifest.json')) {
        files.set(path.relative(base, filename).replaceAll(path.sep, '/'), fs.readFileSync(filename));
      }
    }
  }
  walk(base);
  return { manifest, files };
}

function checkArchive(manifest, files) {
  const failures = new Set();
  if (!archiveSchema(manifest)) return new Set(['SCHEMA']);
  if (!validRevision(manifest.captureRevision)) failures.add('REVISION_RANGE');
  const objects = new Map();
  const listed = new Set();
  const directories = new Set();
  const folded = new Set();
  const owners = new Map();
  for (const entry of manifest.files) {
    const segments = entry.path.split('/');
    if (entry.path.startsWith('/') || entry.path.includes('\\') || entry.path.includes(':')
      || segments.some((part) => ['', '.', '..'].includes(part))) failures.add('PATH');
    const foldedPath = entry.path.toLowerCase();
    if (`${foldedPath}/` === staticPrefix
      || foldedPath.startsWith(staticPrefix) && !isStaticFile(entry.path)) failures.add('PATH');
    if (entry.mediaType !== (isStaticFile(entry.path) ? staticMediaType : 'JSON')) failures.add('MEDIA_TYPE');
    if (folded.has(foldedPath)) failures.add('DUPLICATE_PATH');
    folded.add(foldedPath);
    for (let index = 1; index < segments.length; index++) {
      directories.add(segments.slice(0, index).join('/'));
    }
    listed.add(entry.path);
    const bytes = files.get(entry.path);
    if (!bytes || bytes.length !== entry.bytes || sha(bytes) !== entry.sha256) failures.add('FILE_DIGEST');
  }
  for (const directory of directories) {
    const foldedPath = directory.toLowerCase();
    if (folded.has(foldedPath)) failures.add('DUPLICATE_PATH');
    folded.add(foldedPath);
  }
  if ([...files.keys()].some((filename) => !listed.has(filename))) failures.add('EXTRA_FILE');
  for (const item of manifest.objects) {
    const key = objectKey(item.objectKey);
    if (objects.has(key)) failures.add('DUPLICATE_OBJECT');
    objects.set(key, item);
    if (item.objectKey.portableKey.startsWith('sha256:')
      && item.objectKey.portableKey !== `sha256:${sha(Buffer.from(canonical({
        kind: item.objectKey.kind, sourceKey: item.sourceKey,
      }), 'utf8'))}`) failures.add('COMPOSITE_KEY');
    const definitions = new Set();
    for (const definition of item.definitions) {
      const identity = canonical([definition.state, definition.version]);
      if (definitions.has(identity)) failures.add('DUPLICATE_DEFINITION');
      definitions.add(identity);
      if (item.objectKey.kind === 'ontology') {
        if (manifest.snapshotType !== 'RELEASE') failures.add('ONTOLOGY_SOURCE');
        const infoPath = ontologyPath(item.sourceKey.ontologyId, 'info', definition.version);
        const dependencyPath = ontologyPath(item.sourceKey.ontologyId, 'dependency', definition.version);
        if (definition.locations.length !== 2 || !definition.locations.some((location) =>
          location.role === 'BODY' && location.path === infoPath && location.pointer == null)
          || !definition.locations.some((location) => location.role === 'DEPENDENCIES'
            && location.path === dependencyPath && location.pointer == null)) failures.add('ONTOLOGY_LAYOUT');
        if (files.has(infoPath) && files.has(dependencyPath)) {
          try {
            const info = JSON.parse(files.get(infoPath).toString('utf8'));
            const dependencies = JSON.parse(files.get(dependencyPath).toString('utf8'));
            if (info === null || typeof info !== 'object' || Array.isArray(info)
              || info.ontologyId !== item.sourceKey.ontologyId || !Number.isInteger(info.version)
              || String(info.version) !== definition.version || Object.hasOwn(info, 'dependencyEvidence')
              || info.definitionJson != null && (typeof info.definitionJson !== 'object'
                || Array.isArray(info.definitionJson))) failures.add('ONTOLOGY_BODY');
            const dependencyKeys = new Set();
            if (!Array.isArray(dependencies)) failures.add('ONTOLOGY_DEPENDENCIES');
            else for (const dependency of dependencies) {
              const fields = ['fromType', 'fromId', 'toType', 'toId', 'dependencyKind'];
              if (dependency === null || typeof dependency !== 'object' || Array.isArray(dependency)
                || dependency.ontologyId !== info.ontologyId || !Number.isInteger(dependency.version)
                || dependency.version !== info.version || fields.some((field) =>
                  typeof dependency[field] !== 'string' || !dependency[field].trim())) {
                failures.add('ONTOLOGY_DEPENDENCIES');
                continue;
              }
              const key = canonical(fields.map((field) => dependency[field]));
              if (dependencyKeys.has(key)) failures.add('ONTOLOGY_DEPENDENCIES');
              dependencyKeys.add(key);
            }
          } catch { failures.add('INVALID_JSON'); }
        }
      }
      if (item.objectKey.kind === 'document') {
        for (const location of definition.locations) {
          if (!files.has(location.path)) continue;
          let body;
          try { body = JSON.parse(files.get(location.path).toString('utf8')); }
          catch { continue; }
          if (body?.docType !== 'ontology') continue;
          if (manifest.snapshotType !== 'DRAFT') failures.add('ONTOLOGY_SOURCE');
          if (definition.state !== 'CURRENT' || definition.version !== '0'
            || definition.locations.length !== 1 || location.role !== 'BODY'
            || location.pointer != null || location.path !== ontologyPath(item.sourceKey.docId, 'info', '0'))
            failures.add('ONTOLOGY_DRAFT_LAYOUT');
          if (body.docId !== item.sourceKey.docId) failures.add('ONTOLOGY_DRAFT_BODY');
        }
      }
      for (const location of definition.locations) {
        if (!listed.has(location.path)) failures.add('UNLISTED_LOCATION');
        if (isStaticFile(location.path)) { failures.add('STATIC_LOCATION'); continue; }
        if (!owners.has(location.path)) owners.set(location.path, []);
        owners.get(location.path).push({ object: item, location });
        if (location.pointer != null && files.has(location.path)) {
          try {
            let located = JSON.parse(files.get(location.path).toString('utf8'));
            if (location.pointer !== '') {
              for (const segment of location.pointer.slice(1).split('/')) {
                const field = segment.replaceAll('~1', '/').replaceAll('~0', '~');
                if (located == null || !Object.hasOwn(located, field)) throw new Error('Missing pointer');
                located = located[field];
              }
            }
          } catch { failures.add('INVALID_POINTER'); }
        }
      }
    }
  }
  for (const filename of listed) {
    if (isStaticFile(filename) || ['.locode/workspace.json', '.locode/application.json', '.locode/workspace-nodes.json']
      .includes(filename)) continue;
    let body;
    try { body = JSON.parse(files.get(filename).toString('utf8')); }
    catch { failures.add('INVALID_JSON'); continue; }
    const records = owners.get(filename) ?? [];
    if (records.length === 1 && records[0].object.objectKey.kind === 'ontology'
      && records[0].location.role === 'DEPENDENCIES') continue;
    const emptyRolePowers = Array.isArray(body) && body.length === 0
      && manifest.objects.some((item) => item.objectKey.kind === 'role'
        && !Object.hasOwn(item.sourceKey, 'optApiId')
        && filename === rolePath(item.sourceKey.roleCode, 'rolepower')
        && item.definitions.some((definition) => definition.locations.some((location) =>
          location.path === rolePath(item.sourceKey.roleCode, 'roleinfo') && location.pointer == null)));
    const missingRoleInfo = body === null && manifest.objects.some((item) =>
      item.objectKey.kind === 'role' && Object.hasOwn(item.sourceKey, 'optApiId')
      && filename === rolePath(item.sourceKey.roleCode, 'roleinfo')
      && item.definitions.some((definition) => definition.locations.some((location) =>
        location.path === rolePath(item.sourceKey.roleCode, 'rolepower') && /^\/(0|[1-9][0-9]*)$/.test(location.pointer))));
    if (!records.length && !emptyRolePowers && !missingRoleInfo) failures.add('UNOWNED_FILE');
    if (Array.isArray(body) && body.length) {
      const counts = new Array(body.length).fill(0);
      for (const { location } of records) {
        if (!/^\/(0|[1-9][0-9]*)$/.test(location.pointer)) failures.add('ARRAY_OWNERSHIP');
        else {
          const index = Number(location.pointer.slice(1));
          if (index >= body.length) failures.add('ARRAY_OWNERSHIP');
          else counts[index]++;
        }
      }
      if (counts.some((count) => count !== 1)) failures.add('ARRAY_OWNERSHIP');
    }
  }
  for (const ref of manifest.dependencies) {
    if (!objects.has(objectKey(ref.fromObjectKey))) failures.add('DANGLING_SOURCE');
    if ((ref.dependencyType === 'EXTERNAL_FILE') !== (ref.toObjectKey.kind === 'external-file')) {
      failures.add('REFERENCE_TYPE');
    }
    // Native source storage preserves declarations. Import separately proves targets and exact versions.
  }
  const included = new Set(manifest.coverage.included.map(objectKey));
  if (included.size !== objects.size || [...objects.keys()].some((key) => !included.has(key))) {
    failures.add('COVERAGE');
  }
  if (manifest.coverage.excluded.some((item) => objects.has(objectKey(item.objectKey)))) {
    failures.add('COVERAGE');
  }
  if (manifest.selection.requiredObjectKeys.some((key) => !objects.has(objectKey(key)))) {
    failures.add('SELECTION');
  }
  if (businessDigest(manifest) !== manifest.contentDigest) failures.add('CONTENT_DIGEST');
  return failures;
}

const full = loadPackage('full-package');
const partial = loadPackage('partial-package');
const release = loadPackage('release-package');
const expected = readJson(path.join(fixtureRoot, 'expectations.json'));
let positive = 0;
let negative = 0;
function pass(label, condition) {
  assert(condition, label);
  positive++;
}
function failArchive(label, mutate, expectedFailure, source = full) {
  const manifest = clone(source.manifest);
  const files = new Map(source.files);
  mutate(manifest, files);
  manifest.contentDigest = businessDigest(manifest);
  assert(checkArchive(manifest, files).has(expectedFailure), label);
  negative++;
}
pass('FULL archive', checkArchive(full.manifest, full.files).size === 0);
pass('PARTIAL archive', checkArchive(partial.manifest, partial.files).size === 0);
pass('RELEASE archive', checkArchive(release.manifest, release.files).size === 0);
const staticPath = `${staticPrefix}templates/asset.json`;
const staticBytes = Buffer.from([0, 255, 13, 10]);
const withStaticAsset = {
  manifest: clone(full.manifest),
  files: new Map(full.files).set(staticPath, staticBytes),
};
withStaticAsset.manifest.files.push({
  path: staticPath, bytes: staticBytes.length, mediaType: staticMediaType, sha256: sha(staticBytes),
});
withStaticAsset.manifest.contentDigest = businessDigest(withStaticAsset.manifest);
pass('Static files are opaque bytes covered by the manifest',
  checkArchive(withStaticAsset.manifest, withStaticAsset.files).size === 0);
failArchive('Static files require the binary media type', (m) => {
  m.files.find((entry) => entry.path === staticPath).mediaType = 'JSON';
}, 'MEDIA_TYPE', withStaticAsset);
failArchive('Static files cannot be native definition locations', (m) => {
  m.objects[0].definitions[0].locations[0].path = staticPath;
}, 'STATIC_LOCATION', withStaticAsset);
pass('Fixture native objects and manifests are multiline JSON',
  [['full-package', full], ['partial-package', partial], ['release-package', release]].every(([name, packet]) =>
  [...packet.files.values()].every((bytes) => bytes.toString('utf8').includes('\n'))
  && fs.readFileSync(path.join(fixtureRoot, name, 'manifest.json'), 'utf8').includes('\n')));
pass('DRAFT FULL and PARTIAL keep native ontology documents in info_0 without dependencies',
  [full, partial].every((packet) => {
    const body = JSON.parse(packet.files.get(ontologyPath('doc-ontology', 'info', '0')).toString('utf8'));
    const node = JSON.parse(packet.files.get('.locode/workspace-nodes.json').toString('utf8'))
      .find((item) => item.remoteId === body.docId);
    return body.docType === 'ontology' && body.docContent.ontologyId === 'leave'
      && node?.docType === 'ontology' && node.parentId === 'dir-doc'
      && !packet.manifest.objects.some((item) => item.objectKey.kind === 'ontology')
      && [...packet.files.keys()].filter((filename) => filename.startsWith('.locode/ontology/'))
        .every((filename) => filename.endsWith('/info_0.json'));
  }));
{
  const body = JSON.parse(release.files.get(ontologyPath('ontology-project', 'info', '1')).toString('utf8'));
  const dependencies = JSON.parse(release.files.get(ontologyPath('ontology-project', 'dependency', '1')).toString('utf8'));
  pass('RELEASE ontology records embed JSON objects and store dependencies separately',
    body.definitionJson !== null && typeof body.definitionJson === 'object'
    && !Array.isArray(body.definitionJson) && !Object.hasOwn(body, 'dependencyEvidence')
    && dependencies.length === 1 && dependencies[0].ontologyId === body.ontologyId
    && dependencies[0].version === body.version && dependencies[0].requiredVersion === null);
}
{
  const packet = { manifest: clone(release.manifest), files: new Map(release.files) };
  replaceJsonFile(packet.manifest, packet.files, ontologyPath('ontology-project', 'dependency', '1'), []);
  packet.manifest.contentDigest = businessDigest(packet.manifest);
  pass('An ontology without dependency rows keeps its paired empty dependency file',
    checkArchive(packet.manifest, packet.files).size === 0);
}
const closure = new Set(expected.partialSeeds.map(objectKey));
for (let changed = true; changed;) {
  changed = false;
  for (const ref of full.manifest.dependencies) {
    const target = objectKey(ref.toObjectKey);
    if (ref.required && ref.dependencyType !== 'EXTERNAL_FILE'
      && closure.has(objectKey(ref.fromObjectKey)) && !closure.has(target)) {
      closure.add(target);
      changed = true;
    }
  }
}
pass('Forward dependency closure including a cycle', canonical([...closure].sort())
  === canonical(expected.partialIncluded.map(objectKey).sort()));
pass('PARTIAL includes precisely the closed objects', canonical(partial.manifest.objects
  .map((item) => objectKey(item.objectKey)).sort()) === canonical([...closure].sort()));
pass('Reverse callers and unrelated configuration remain excluded', expected.mustNotSelect
  .every((key) => !closure.has(objectKey(key))));
const permissions = JSON.parse(full.files.get('.locode/config/role/role-main/rolepower.json').toString('utf8'));
const rolePower = (id) => full.manifest.objects.find((item) => item.objectKey.kind === 'role'
  && item.sourceKey.roleCode === 'role-main' && item.sourceKey.optApiId === id);
pass('Configuration and resources use compact owned lists with two files per role', [
  '.locode/config/modules.json', '.locode/config/data-scope.json',
  '.locode/config/role/role-main/roleinfo.json', '.locode/config/role/role-main/rolepower.json',
  '.locode/config/flow-role/business.json', '.locode/config/flow-organize/business.json',
  '.locode/config/flow-stage/business.json', '.locode/config/flow-variable/business.json',
  '.locode/config/i18n.json', '.locode/resources/services.json',
  '.locode/resources/dictionaries/status.json', '.locode/resources/rules.json', '.locode/resources/formulas.json',
  '.locode/design/relations.json', '.locode/design/tables/draft/table-category.json',
  '.locode/design/tables/metadata/table-category.json',
  ontologyPath('doc-ontology', 'info', '0'),
].every((filename) => full.files.has(filename))
  && [...full.files].filter(([filename]) => filename.startsWith('.locode/config/'))
    .every(([filename, bytes]) => filename.endsWith('/roleinfo.json')
      || Array.isArray(JSON.parse(bytes.toString('utf8')))));
pass('Partial selection rewrites aggregate pointers and excludes unselected module rows',
  JSON.parse(partial.files.get('.locode/config/modules.json').toString('utf8')).length === 1
  && JSON.parse(partial.files.get('.locode/config/modules.json').toString('utf8'))[0].moduleId === 'business'
  && partial.manifest.objects.find((item) => item.objectKey.kind === 'module')
    .definitions[0].locations[0].pointer === '/0');
pass('A dictionary with its embedded item collection remains a separate native object file',
  !Array.isArray(JSON.parse(full.files.get('.locode/resources/dictionaries/status.json').toString('utf8')))
  && full.manifest.objects.find((item) => item.objectKey.kind === 'catalog')
    .definitions[0].locations[0].pointer == null);
pass('RolePower A and M are separate owned native objects and typed targets', permissions[0].powerType === 'A'
  && permissions[1].powerType === 'M'
  && full.manifest.dependencies.some((ref) => ref.referencePath === '$.optApiId'
    && objectKey(ref.fromObjectKey) === objectKey(rolePower('api-query').objectKey)
    && ref.toObjectKey.kind === 'api')
  && full.manifest.dependencies.some((ref) => ref.referencePath === '$.optApiId'
    && objectKey(ref.fromObjectKey) === objectKey(rolePower('business').objectKey)
    && ref.toObjectKey.kind === 'module'));
pass('Special scope constant all is not a mapped object', permissions[0].optScopeCodes.endsWith(',all')
  && !full.manifest.objects.some((item) => item.objectKey.kind === 'data-scope'
    && item.objectKey.portableKey === 'all'));
for (const emptyPowers of [true, false]) {
  const packet = { manifest: clone(full.manifest), files: new Map(full.files) };
  const removed = new Set(packet.manifest.objects.filter((item) => item.objectKey.kind === 'role'
    && Object.hasOwn(item.sourceKey, 'optApiId') === emptyPowers).map((item) => objectKey(item.objectKey)));
  packet.manifest.objects = packet.manifest.objects.filter((item) => !removed.has(objectKey(item.objectKey)));
  packet.manifest.coverage.included = packet.manifest.coverage.included.filter((key) => !removed.has(objectKey(key)));
  packet.manifest.dependencies = packet.manifest.dependencies.filter((item) => !removed.has(objectKey(item.fromObjectKey)));
  replaceJsonFile(packet.manifest, packet.files,
    rolePath('role-main', emptyPowers ? 'rolepower' : 'roleinfo'), emptyPowers ? [] : null);
  packet.manifest.contentDigest = businessDigest(packet.manifest);
  pass(emptyPowers ? 'A real role owns its empty permission list' : 'Real permissions allow a missing role-info null marker',
    checkArchive(packet.manifest, packet.files).size === 0);
}
const page = JSON.parse(full.files.get('请假类别/类别.page.json').toString('utf8'));
pass('Plain text and local component IDs contain source tokens unchanged', page.pageDefinition.text
  === expected.preservedText[0] && page.pageDefinition.componentId === expected.preservedText[1]);
const workspaceDocument = JSON.parse(full.files.get('.locode/workspace.json').toString('utf8'));
pass('JSON-backed workspace docContent is a structured object for archive formatting',
  workspaceDocument.docContent !== null && typeof workspaceDocument.docContent === 'object'
  && !Array.isArray(workspaceDocument.docContent));
pass('Markdown plan docContent remains its original string', typeof JSON.parse(
  full.files.get('资料/计划.md.json').toString('utf8')).docContent === 'string');
const workspace = workspaceDocument.docContent.fileTree;
const selectedNodes = JSON.parse(partial.files.get('.locode/workspace-nodes.json').toString('utf8'));
pass('Full empty directory and valid extension survive', workspace.nodes
  .some((node) => node.id === 'dir-empty') && workspace.extensionFixture.preserveMe);
pass('Partial context carries only selected nodes and no full native workspace document',
  !partial.files.has('.locode/workspace.json') && !selectedNodes.some((node) => node.id === 'node-flow'));
pass('No runtime object kind enters the package', full.manifest.objects.every((item) => ![
  'user', 'user-role', 'flow-instance', 'flow-task', 'file-record', 'business-row',
].includes(item.objectKey.kind)));
pass('External file references contain no file-record object or bytes', full.manifest.dependencies
  .some((ref) => ref.dependencyType === 'EXTERNAL_FILE' && ref.toObjectKey.kind === 'external-file')
  && !full.manifest.objects.some((item) => item.objectKey.kind === 'external-file'));
pass('Composite identity preserves long source fields through a stable digest', full.manifest.objects
  .some((item) => item.objectKey.kind === 'flow-variable'
    && item.objectKey.portableKey.startsWith('sha256:')
    && canonical(item.sourceKey).length > 128));
pass('A legal 160-character node ID survives without truncation', full.manifest.objects
  .some((item) => item.objectKey.kind === 'directory'
    && item.sourceKey.id === expected.longNodeId
    && item.sourceKey.id.length === 160
    && item.objectKey.portableKey.length === 71));
const react = JSON.parse(full.files.get('React/sample.page.tsx.json').toString('utf8'));
pass('Original React module source ID text is preserved inside the native field',
  react.pageDefinition.config.modules['main.tsx'].includes("'api-query'"));
pass('Native JSON retains React source and its IDE path without codec sidecars',
  workspace.nodes.some((node) => node.id === 'node-react' && node.docType === 'react-page')
  && typeof react.pageDefinition.config.source === 'string'
  && !full.files.has('.locode/artifact-index.json')
  && !full.files.has('React/sample.modules/main.tsx'));
const vectors = expected.mappingVectors;
pass('Shared DB occupies the source keys; B/C mapping vector IDs are disjoint',
  vectors.sourceKeysOccupiedInSharedDatabase === true && Object.values(vectors.targets.TargetB)
  .every((id) => !Object.values(vectors.targets.TargetC).includes(id)));
pass('Different source projects retain distinct typed identity lookup keys', canonical([
  vectors.sourceA, 'page', 'page-main',
]) !== canonical([vectors.sourceD, 'page', 'page-main']));
const lineage = expected.sourceIdVectors;
pass('Null native SOURCE_ID exports its own scalar ID; existing lineage is retained',
  lineage.export.every((item) => item.expectedSourceId === (item.sourceId ?? item.nativeId))
  && Object.keys(lineage.nativeIdFields).every((kind) => lineage.export.some((item) =>
    item.kind === kind && item.sourceId === null)));
for (const [label, packet] of [['FULL', full], ['PARTIAL', partial]]) {
  pass(`${label} native project BODY carries sourceId without changing its source PK`,
    packet.manifest.objects.filter((item) => Object.hasOwn(lineage.nativeIdFields,
      item.objectKey.kind)).every((item) => item.definitions.every((definition) =>
      definition.locations.every((location) => {
        let body = JSON.parse(packet.files.get(location.path).toString('utf8'));
        if (location.pointer) {
          for (const segment of location.pointer.slice(1).split('/')) {
            body = body[segment.replaceAll('~1', '/').replaceAll('~0', '~')];
          }
        }
        const nativeField = lineage.nativeIdFields[item.objectKey.kind];
        return body[nativeField] === item.sourceKey[nativeField]
          && body.sourceId === item.sourceKey[nativeField];
      }))));
}
const sourceIdCases = lineage.import;
const matching = sourceIdCases.matchedInTarget;
pass('Unique target-scoped lineage reuses its ID despite an occupied original ID',
  canonical(matching.targetScope) === canonical(matching.matchedScope)
  && matching.sourceId === matching.actualTargetSourceId
  && matching.originalIdOccupied === true
  && matching.expectedTargetId === matching.existingTargetId);
const free = sourceIdCases.originalIdFree;
pass('No lineage match and globally free original ID preserve the source ID',
  free.matchedExisting === false && free.originalIdOccupied === false
  && free.expectedTargetId === free.sourceKey.pageId);
const occupied = sourceIdCases.originalIdOccupied;
pass('No lineage match and globally occupied original ID use an independent target ID',
  occupied.matchedExisting === false && occupied.originalIdOccupied === true
  && occupied.expectedTargetId !== occupied.sourceKey.pageId);
const outsideProject = sourceIdCases.outsideTargetProject;
const outsideTenant = sourceIdCases.outsideTargetTenant;
pass('SOURCE_ID candidates outside the actual target project or tenant are not matches',
  outsideProject.targetScope.topUnit === outsideProject.candidateScope.topUnit
  && outsideProject.targetScope.applicationId !== outsideProject.candidateScope.applicationId
  && outsideTenant.targetScope.topUnit !== outsideTenant.candidateScope.topUnit
  && outsideProject.matchedExisting === false && outsideTenant.matchedExisting === false);
pass('Every applicable import decision retains the source lineage value',
  Object.values(sourceIdCases).every((item) => item.expectedImportedSourceId === item.sourceId));
const alias = lineage.lineageAlias;
pass('Verified lineage alias keeps separate source tuples and explicit update confirmation',
  canonical(alias.sourceLookupTuples[0]) !== canonical(alias.sourceLookupTuples[1])
  && alias.sourceIds.every((id) => id === alias.actualTargetSourceId)
  && alias.expectedTargetIds[0] === alias.expectedTargetIds[1]
  && alias.requiresVerifiedTargetLineage === true
  && alias.updateRequiresExplicitConfirmation === true);
const captured = clone(full.manifest);
captured.createdAt = '2030-01-01T00:00:00Z'; captured.createdBy = 'different-author';
captured.captureRevision = '9007199254740994';
pass('Capture envelope does not change the business digest', businessDigest(captured) === full.manifest.contentDigest);

failArchive('Legacy format rejected', (m) => { m.formatVersion = 1; }, 'SCHEMA');
failArchive('Native SOURCE_ID is not a source PK field', (m) => {
  m.objects.find((item) => item.objectKey.kind === 'module').sourceKey.sourceId = 'business';
}, 'SCHEMA');
failArchive('Empty SELECTED rejected', (m) => {
  m.packageScope = 'PARTIAL'; m.selection.mode = 'SELECTED';
}, 'SCHEMA');
failArchive('Numeric revision rejected', (m) => { m.captureRevision = 9007199254740992; }, 'SCHEMA');
failArchive('Project revision overflow rejected', (m) => {
  m.captureRevision = '9223372036854775808';
}, 'REVISION_RANGE');
failArchive('Composite identity mismatch rejected', (m) => {
  const item = m.objects.find((candidate) => candidate.objectKey.kind === 'flow-variable');
  item.sourceKey.varName += 'changed';
}, 'COMPOSITE_KEY');
failArchive('Overlong portable key rejected', (m) => {
  m.objects[0].objectKey.portableKey = 'x'.repeat(129);
}, 'SCHEMA');
failArchive('Missing JSON location pointer rejected', (m) => {
  m.objects.find((item) => item.objectKey.kind === 'module').definitions[0].locations[0].pointer = '/999';
}, 'INVALID_POINTER');
failArchive('External file cannot masquerade as a project dependency', (m) => {
  m.dependencies.find((ref) => ref.dependencyType === 'EXTERNAL_FILE').dependencyType = 'PROJECT';
}, 'REFERENCE_TYPE');
failArchive('Duplicate typed key rejected', (m) => { m.objects.push(clone(m.objects[0])); }, 'DUPLICATE_OBJECT');
failArchive('Duplicate definition rejected', (m) => {
  m.objects[0].definitions.push(clone(m.objects[0].definitions[0]));
}, 'DUPLICATE_DEFINITION');
failArchive('Traversal path rejected', (m) => { m.files[0].path = '../outside'; }, 'PATH');
failArchive('Case-colliding path rejected', (m) => {
  m.files.push({ ...m.files[0], path: m.files[0].path.toUpperCase() });
}, 'DUPLICATE_PATH');
failArchive('Changed body rejected', (m, files) => { files.set(m.files[0].path, Buffer.from('changed')); }, 'FILE_DIGEST');
failArchive('Ontology requires both record and dependency locations', (m) => {
  m.objects.find((item) => item.objectKey.kind === 'ontology').definitions[0].locations.pop();
}, 'SCHEMA', release);
failArchive('Ontology cannot declare two BODY locations', (m) => {
  m.objects.find((item) => item.objectKey.kind === 'ontology').definitions[0].locations[1].role = 'BODY';
}, 'SCHEMA', release);
failArchive('Only ontology may declare a dependency location', (m) => {
  m.objects.find((item) => item.objectKey.kind === 'module').definitions[0].locations[0].role = 'DEPENDENCIES';
}, 'SCHEMA');
failArchive('Ontology record cannot retain embedded dependencyEvidence', (m, files) => {
  const filename = ontologyPath('ontology-project', 'info', '1');
  const body = JSON.parse(files.get(filename).toString('utf8'));
  body.dependencyEvidence = [];
  replaceJsonFile(m, files, filename, body);
}, 'ONTOLOGY_BODY', release);
failArchive('Ontology definitionJson cannot be an escaped JSON string', (m, files) => {
  const filename = ontologyPath('ontology-project', 'info', '1');
  const body = JSON.parse(files.get(filename).toString('utf8'));
  body.definitionJson = JSON.stringify(body.definitionJson);
  replaceJsonFile(m, files, filename, body);
}, 'ONTOLOGY_BODY', release);
failArchive('Ontology dependencies must be a native array', (m, files) => {
  replaceJsonFile(m, files, ontologyPath('ontology-project', 'dependency', '1'), {});
}, 'ONTOLOGY_DEPENDENCIES', release);
for (const [field, value] of [['ontologyId', 'other-ontology'], ['version', 2],
  ['version', '1'], ['fromId', '']]) {
  failArchive(`Ontology dependency ${field}=${JSON.stringify(value)} rejected`, (m, files) => {
    const filename = ontologyPath('ontology-project', 'dependency', '1');
    const rows = JSON.parse(files.get(filename).toString('utf8'));
    rows[0][field] = value;
    replaceJsonFile(m, files, filename, rows);
  }, 'ONTOLOGY_DEPENDENCIES', release);
}
failArchive('Ontology dependency compound keys must be unique', (m, files) => {
  const filename = ontologyPath('ontology-project', 'dependency', '1');
  const rows = JSON.parse(files.get(filename).toString('utf8'));
  rows.push(clone(rows[0]));
  replaceJsonFile(m, files, filename, rows);
}, 'ONTOLOGY_DEPENDENCIES', release);
failArchive('Development snapshots cannot carry a formal ontology record', (m) => {
  m.snapshotType = 'DRAFT';
}, 'SCHEMA', release);
failArchive('Released snapshots cannot carry an ontology draft document', (m) => {
  m.snapshotType = 'RELEASE';
}, 'ONTOLOGY_SOURCE');
failArchive('Ontology draft must use the native document ID info_0 path', (m, files) => {
  const entry = m.objects.find((item) => item.sourceKey.docId === 'doc-ontology');
  const oldPath = entry.definitions[0].locations[0].path;
  const newPath = '.locode/ontology/ontology-project/info_0.json';
  entry.definitions[0].locations[0].path = newPath;
  m.files.find((item) => item.path === oldPath).path = newPath;
  files.set(newPath, files.get(oldPath));
  files.delete(oldPath);
}, 'ONTOLOGY_DRAFT_LAYOUT');
failArchive('Ontology draft version is always zero', (m) => {
  m.objects.find((item) => item.sourceKey.docId === 'doc-ontology').definitions[0].version = '1';
}, 'ONTOLOGY_DRAFT_LAYOUT');
failArchive('Ontology draft native document identity must match its manifest key', (m, files) => {
  const filename = ontologyPath('doc-ontology', 'info', '0');
  const body = JSON.parse(files.get(filename).toString('utf8'));
  body.docId = 'different-document';
  replaceJsonFile(m, files, filename, body);
}, 'ONTOLOGY_DRAFT_BODY');
failArchive('Extra unlisted file rejected', (m, files) => { files.set('extra.json', Buffer.from('{}')); }, 'EXTRA_FILE');
failArchive('Unowned config aggregate has no context-file exemption', (m, files) => {
  const filename = '.locode/config/permissions.json';
  const bytes = Buffer.from('[]\n');
  files.set(filename, bytes);
  m.files.push({ path: filename, bytes: bytes.length, mediaType: 'JSON', sha256: sha(bytes) });
}, 'UNOWNED_FILE');
failArchive('Unlisted row inside an owned aggregate is rejected', (m, files) => {
  const filename = '.locode/config/modules.json';
  const values = JSON.parse(files.get(filename).toString('utf8'));
  values.push({ moduleId: 'undeclared' });
  replaceJsonFile(m, files, filename, values);
}, 'ARRAY_OWNERSHIP');
failArchive('Two definitions cannot claim one aggregate row', (m) => {
  const modules = m.objects.filter((item) => item.objectKey.kind === 'module');
  modules[1].definitions[0].locations[0].pointer = modules[0].definitions[0].locations[0].pointer;
}, 'ARRAY_OWNERSHIP');
failArchive('An aggregate BODY must locate a complete row', (m) => {
  m.objects.find((item) => item.objectKey.kind === 'module').definitions[0].locations[0].pointer = '/0/moduleId';
}, 'ARRAY_OWNERSHIP');
failArchive('An empty role-power list needs its actual role-info owner', (m, files) => {
  const filename = rolePath('unowned-role', 'rolepower');
  const bytes = Buffer.from('[]\n');
  files.set(filename, bytes);
  m.files.push({ path: filename, bytes: bytes.length, mediaType: 'JSON', sha256: sha(bytes) });
}, 'UNOWNED_FILE');
failArchive('A null role-info marker needs its actual permission owner', (m, files) => {
  const filename = rolePath('unowned-role', 'roleinfo');
  const bytes = Buffer.from('null\n');
  files.set(filename, bytes);
  m.files.push({ path: filename, bytes: bytes.length, mediaType: 'JSON', sha256: sha(bytes) });
}, 'UNOWNED_FILE');
failArchive('Missing declared location rejected', (m) => {
  m.objects[0].definitions[0].locations[0].path = '.locode/missing.json';
}, 'UNLISTED_LOCATION');
const incompleteReferences = clone(full.manifest);
incompleteReferences.dependencies[0].toObjectKey = { kind: 'api', portableKey: 'missing-api' };
incompleteReferences.dependencies.push({ fromObjectKey: { kind: 'api', portableKey: 'api-query' },
  toObjectKey: { kind: 'flow', portableKey: 'flow-main' }, referencePath: '/normalizedBindings/flow',
  dependencyType: 'PROJECT', required: true });
incompleteReferences.contentDigest = businessDigest(incompleteReferences);
pass('Source storage preserves unresolved application identities for strict import preflight',
  checkArchive(incompleteReferences, full.files).size === 0);
failArchive('Dependency versions are not part of the identity-only transport contract', (m) => { m.dependencies[0].version = '999'; }, 'SCHEMA');
failArchive('Excluded record kind rejected', (m) => { m.objects[0].objectKey.kind = 'user-role'; }, 'SCHEMA');
failArchive('Partial cannot claim FULL selection contract', (m) => { m.packageScope = 'FULL'; }, 'SCHEMA', partial);
failArchive('Coverage cannot silently omit an object', (m) => { m.coverage.included.pop(); }, 'COVERAGE');

const commands = readJson(path.join(fixtureRoot, 'commands.json')).valid;
for (const [requestSchema, body] of [
  ['syncPlan', { skippedRefs: 'refs/tags/v1' }],
  ['syncPlan', { skippedRefs: ['refs/tags/v1', 'refs/tags/v1'] }],
  ['syncPlan', { force: true }],
  ['manualSyncAbandon', { expectedState: 'RUNNING', expectedPhase: 'PREPARED', confirmStopSync: true }],
  ['manualSyncAbandon', { expectedState: 'FAILED', expectedPhase: 'DB_APPLIED', confirmStopSync: true }],
  ['manualSyncAbandon', { expectedState: 'FAILED', expectedPhase: 'PREPARED', confirmStopSync: false }],
]) {
  assert(!checkCommand({ requestSchema, endpoint: endpointRoutes[requestSchema], body }), `${requestSchema} rejects unsafe sync input`);
  negative++;
}
const frozenSync = commands.find((item) => item.requestSchema === 'syncExecute');
for (const mutate of [(body) => { body.expectedHead = null; }, (body) => { body.expectedGeneration = 3; }, (body) => { delete body.configRevision; }]) {
  const invalid = clone(frozenSync); mutate(invalid.body); assert(!checkCommand(invalid), 'Sync execution preserves the strict frozen six-field contract'); negative++;
}
for (const command of commands) pass(`Request ${command.endpoint} (${command.requestSchema})`,
  checkCommand(command));
for (const requestSchema of ['importSessionDecisions', 'importPublicationRetry']) {
  for (const mutate of [
    (body) => { delete body.expectedSessionRevision; },
    (body) => { body.expectedSessionRevision = 4; },
    (body) => { body.expectedSessionRevision = '9223372036854775808'; },
    (body) => { body.topUnit = 'forged'; },
  ]) {
    const command = clone(commands.find((item) => item.requestSchema === requestSchema));
    mutate(command.body);
    assert(!checkCommand(command), `${requestSchema} preserves session revision and route scope`);
    negative++;
  }
}
for (const [label, mutate, index] of [
  ['No namespace/copy switch', (c) => { c.importNamespace = 'copy'; }, 2],
  ['No client topUnit', (c) => { c.topUnit = 'forged'; }, 2],
  ['No resource creation switch', (c) => { c.createResource = true; }, 2],
  ['No SOURCE_ID command envelope', (c) => { c.sourceId = 'origin-page'; }, 2],
  ['No empty command selection', (c) => { c.selection.nodeIds = []; }, 0],
  ['No numeric generation', (c) => { c.expectedGeneration = 3; }, 3],
  ['No generation overflow', (c) => { c.expectedGeneration = '9223372036854775808'; }, 3],
  ['No source ambiguity', (c) => { c.versionId = 'release-01'; }, 0],
  ['No missing expected head', (c) => { delete c.expectedHead; }, 4],
  ['No commandType discriminator', (c) => { c.commandType = 'EXPORT_PLAN'; }, 0],
  ['No generic EXECUTE discriminator', (c) => { c.commandType = 'EXECUTE'; c.operationType = 'IMPORT'; }, 3],
  ['Import has no Git head echo', (c) => { c.expectedHead = null; }, 3],
  ['Export has no target revision', (c) => { c.expectedRevision = '0'; }, 0],
  ['A development snapshot does not accept a release version', (c) => { c.versionLabel = '1.0.0'; }, 4],
  ['Release confirmation requires a version', (c) => { delete c.versionLabel; }, 6],
  ['No invalid SHA head', (c) => { c.expectedHead = 'master'; }, 4],
]) {
  const command = clone(commands[index]); mutate(command.body);
  assert(!checkCommand(command), label); negative++;
}
for (const requestSchema of ['snapshotPlan', 'releasePlan', 'retry']) {
  const command = clone(commands.find((item) => item.requestSchema === requestSchema));
  command.body = {};
  assert(!checkCommand(command), `No body accepted by ${command.endpoint}`); negative++;
}
const releaseCommand = commands.find((item) => item.requestSchema === 'releaseExecute').body;
const resolveRelease = {
  requestSchema: 'operationResolution',
  endpoint: endpointRoutes.operationResolution,
  body: { kind: 'release', command: releaseCommand },
};
pass('An uncertain release resolves using its original label and note', checkCommand(resolveRelease));
assert(!checkCommand({ requestSchema: 'restoreExecute', endpoint: endpointRoutes.restoreExecute, body: {} }), 'Restore requires the complete frozen execution request'); negative++;
const restorePlan = commands.find((item) => item.requestSchema === 'restorePlan');
const releaseRestorePlan = commands.find((item) => item.requestSchema === 'restorePlan' && item.body.versionId);
const restoreExecute = commands.find((item) => item.requestSchema === 'restoreExecute');
for (const [label, original, mutate] of [
  ['Restore source is a fixed full SHA', restorePlan, (c) => { c.sourceCommitId = 'master'; }],
  ['Restore release identity is a platform version ID', releaseRestorePlan, (c) => { c.versionId = 'v1.0.0'; }],
  ['Restore chooses one source', releaseRestorePlan, (c) => { c.sourceCommitId = 'f'.repeat(40); }],
  ['Restore requires a source', restorePlan, (c) => { delete c.sourceCommitId; }],
  ['Restore does not accept partial selection', restorePlan, (c) => { c.selection = { mode: 'SELECTED', nodeIds: ['dir-category'], objectKeys: [] }; }],
  ['Restore requires original expected head', restoreExecute, (c) => { delete c.expectedHead; }],
  ['Restore requires original config revision', restoreExecute, (c) => { delete c.configRevision; }],
  ['Restore rejects numeric generation', restoreExecute, (c) => { c.expectedGeneration = 3; }],
  ['Restore rejects revision overflow', restoreExecute, (c) => { c.expectedRevision = '9223372036854775808'; }],
  ['Restore does not accept caller-supplied changes', restoreExecute, (c) => { c.changes = []; }],
]) {
  const command = clone(original); mutate(command.body);
  assert(!checkCommand(command), label); negative++;
}
const identityBindingPlan = commands.find((item) => item.requestSchema === 'importContentPlan');
for (const [field, kind, target] of [
  ['moduleBindings', 'module', { moduleId: 'target-module' }],
  ['resourceBindings', 'flow', { flowCode: 'target-flow' }],
]) {
  const command = clone(identityBindingPlan);
  command.body[field] = [{ source: { kind, portableKey: 'source-object' }, target }];
  pass('Binding choices contain only native identities', checkCommand(command));
  command.body[field][0].exactVersions = { '1': '2' };
  assert(!checkCommand(command), 'Obsolete version-binding input is rejected'); negative++;
}
const designPlan = commands.find((item) => item.requestSchema === 'importDesignPlan');
const sourceChoicePlan = clone(designPlan);
sourceChoicePlan.body.tableChoices = [{ targetServiceId: 'target-db', tableName: 'ORDERS', sourceTableId: 'source-table-a' }];
pass('Same-name table groups carry an explicit chosen source', checkCommand(sourceChoicePlan));
pass('Distinct source databases may explicitly map to the same target database',
  checkCommand(designPlan) && designPlan.body.databaseMappings.length === 2
  && new Set(designPlan.body.databaseMappings.map((row) => row.targetServiceId)).size === 1);
for (const [label, requestSchema, mutate] of [
  ['Session creation needs its original idempotency key', 'importSessionCreate', (c) => { delete c.idempotencyKey; }],
  ['Session source selection is frozen at creation', 'importContentPlan', (c) => { c.selection = { mode: 'ALL', nodeIds: [], objectKeys: [] }; }],
  ['Session content planning does not trust another upload', 'importContentPlan', (c) => { c.uploadId = 'another-upload'; }],
  ['Design mapping names the source database', 'importDesignPlan', (c) => { delete c.databaseMappings[0].sourceServiceId; }],
  ['Each source database has one mapping', 'importDesignPlan', (c) => { c.databaseMappings[1].sourceServiceId = c.databaseMappings[0].sourceServiceId; }],
  ['Design plan requires session revision', 'importDesignPlan', (c) => { delete c.expectedSessionRevision; }],
  ['Design plan rejects the removed ER target selector', 'importDesignPlan', (c) => { c.designTargets = []; }],
  ['Table source choice needs the source identity', 'importDesignPlan', (c) => { c.tableChoices = [{ targetServiceId: 'target-db', tableName: 'ORDERS' }]; }],
  ['Skipped objects require portable keys', 'importContentPlan', (c) => { c.skippedObjectKeys = [{ kind: 'role', sourceKey: { roleCode: 'role-a' } }]; }],
  ['Resolution keeps the original counter as a string', 'operationResolution', (c) => { c.command.expectedGeneration = 2; }],
  ['Resolution rejects invented operation types', 'operationResolution', (c) => { c.kind = 'replace'; }],
  ['Reconciliation freezes the original phase', 'operationReconciliation', (c) => { delete c.expectedPhase; }],
  ['Tracking reset requires evidence SHA256', 'trackingReset', (c) => { c.evidenceDigest = 'not-a-digest'; }],
  ['Session takeover requires a reason', 'importSessionTakeover', (c) => { c.reason = ''; }],
  ['Design plan rejects session revision overflow', 'importDesignPlan', (c) => { c.expectedSessionRevision = '9223372036854775808'; }],
  ['Design execution requires a frozen plan', 'importDesignExecute', (c) => { delete c.planId; }],
  ['Verification does not accept manufactured metadata IDs', 'importVerification', (c) => { c.targetMetadataTableId = 'fake'; }],
  ['Abandon requires current session revision', 'importSessionAbandon', (c) => { delete c.expectedSessionRevision; }],
  ['Abandon rejects session revision overflow', 'importSessionAbandon', (c) => { c.expectedSessionRevision = '9223372036854775808'; }],
  ['Abandon cannot forge a failed operation receipt', 'importSessionAbandon', (c) => { c.abandonmentVerified = true; }],
]) {
  const command = clone(commands.find((item) => item.requestSchema === requestSchema)); mutate(command.body);
  assert(!checkCommand(command), label); negative++;
}
for (const [requestSchema, endpoint] of [
  ['importContentPlan', 'POST /app/version/{applicationId}/import-plans'],
  ['importContentExecute', 'POST /app/version/{applicationId}/imports'],
]) {
  const command = clone(commands.find((item) => item.requestSchema === requestSchema)); command.endpoint = endpoint;
  assert(!checkCommand(command), `Removed direct import endpoint ${endpoint}`); negative++;
}
const stopGitSync = commands.find((item) => item.requestSchema === 'operationAbandon');
for (const [label, mutate] of [
  ['Stopping Git sync requires explicit confirmation', (c) => { delete c.confirmStopGitSync; }],
  ['Stopping Git sync rejects false confirmation', (c) => { c.confirmStopGitSync = false; }],
  ['Stopping Git sync rejects a string confirmation', (c) => { c.confirmStopGitSync = 'true'; }],
  ['Stopping Git sync requires original state', (c) => { delete c.expectedState; }],
  ['Stopping Git sync requires original phase', (c) => { delete c.expectedPhase; }],
  ['Running operation cannot stop Git sync', (c) => { c.expectedState = 'RUNNING'; }],
  ['Successful operation cannot be relabeled abandoned', (c) => { c.expectedState = 'SUCCEEDED'; }],
  ['Caller cannot supply terminal abandoned state', (c) => { c.expectedState = 'ABANDONED'; }],
  ['Prepared operation has no stop-eligible original effects', (c) => { c.expectedPhase = 'PREPARED'; }],
  ['Stopping Git sync does not accept completed phase', (c) => { c.expectedPhase = 'COMPLETED'; }],
  ['Caller does not select operation type', (c) => { c.operationType = 'RESTORE'; }],
  ['Caller cannot manufacture DB applied proof', (c) => { c.dbApplied = true; }],
  ['Stopping Git sync preserves the original operation facts', (c) => { c.expectedRevision = '99'; }],
]) {
  const command = clone(stopGitSync); mutate(command.body);
  assert(!checkCommand(command), label); negative++;
}
console.log(`S01 contract vectors: ${positive} positive assertions and ${negative} rejection assertions passed.`);
console.log('Schema and fixture validation only. No collector/reader/importer, DB, remote Git or TestDB was exercised.');
