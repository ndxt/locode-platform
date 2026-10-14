import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as prettier from 'prettier';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../..');
const manifestPath = path.join(
  repoRoot,
  'locode-www/packages/schema/contracts/gateway/operator-manifest.json',
);

const backendRegisterFiles = [
  [
    'data',
    'locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/data/ADataOperationRegister.java',
  ],
  [
    'logic',
    'locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/logic/ALogicOperationRegister.java',
  ],
  [
    'file',
    'locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/file/AFileOperationRegister.java',
  ],
  [
    'system',
    'locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/system/ASystemOperationRegister.java',
  ],
  [
    'workflow',
    'locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/workflow/AWorkflowOperationRegister.java',
  ],
  [
    'hub',
    'locode-platform-core/src/main/java/net/locode/platform/dde/engine/bizopt/hub/AHubOperationRegister.java',
  ],
];

const constantValuePath =
  'locode-platform-adaptor/src/main/java/net/locode/platform/dde/utils/ConstantValue.java';
const enginePath =
  'locode-platform-core/src/main/java/net/locode/platform/dde/engine/impl/BizOptFlowImpl.java';
const controlDefinitions = [
  'OPT_TYPE_START',
  'OPT_TYPE_RETURN_RESULT',
  'OPT_TYPE_BRANCH',
  'OPT_TYPE_CYCLE',
  'OPT_TYPE_JUMP_OUT_CYCLE',
  'OPT_TYPE_FINISH_CYCLE',
  'OPT_TYPE_CALL_MODULE',
];

const gatewayContractsDir = 'locode-www/packages/schema/contracts/gateway/nodes';
const gatewayContractsIndex = `${gatewayContractsDir}/index.ts`;
const gatewayFixturesDir = 'locode-www/packages/schema/contracts/gateway/fixtures/nodeCallParams';
const promptPath = 'locode-www/packages/schema/contracts/gateway/operator-prompt-descriptors.json';

function read(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function relativeToRepo(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join('/');
}

function listFiles(relativeDir, extension) {
  const dir = path.join(repoRoot, relativeDir);
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(extension))
    .map((entry) => path.join(dir, entry.name))
    .sort();
}

function kebabToCamel(value) {
  return value.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

function gatewayNodeTypeToBackendType(nodeType) {
  const aliases = {
    end: 'results',
    'loop-start': 'cycle',
    'loop-end': 'finishCycle',
    'loop-break': 'jumpCycle',
    'loop-continue': 'jumpCycle',
  };
  return aliases[nodeType] ?? kebabToCamel(nodeType);
}

function parseBackendOperations() {
  const entries = [];
  const duplicateTypes = [];
  const seen = new Map();

  for (const [group, relativePath] of backendRegisterFiles) {
    const source = read(relativePath);
    for (const match of source.matchAll(/registerOperation\("([^"]+)"/g)) {
      const type = match[1];
      if (seen.has(type)) {
        duplicateTypes.push(type);
      }
      seen.set(type, { group, source: relativePath });
      entries.push({ type, group, source: relativePath });
    }
  }

  return { entries, duplicateTypes };
}

function parseControlTypes() {
  const source = read(constantValuePath);
  return controlDefinitions.map((constant) => {
    const pattern = new RegExp(
      `public\\s+static\\s+final\\s+String\\s+${constant}\\s*=\\s*"([^"]+)"`,
    );
    const match = source.match(pattern);
    if (!match) {
      throw new Error(`Missing DDE control constant ${constant} in ${constantValuePath}`);
    }
    return {
      type: match[1],
      constant,
      source: constantValuePath,
      executionSource: enginePath,
    };
  });
}

function parseGatewayContracts() {
  const declaredContracts = listFiles(gatewayContractsDir, '.ts')
    .map((filePath) => {
      const source = fs.readFileSync(filePath, 'utf8');
      const nodeTypeMatch = source.match(/nodeType:\s*['"]([^'"]+)['"]/);
      const componentTypeMatch = source.match(/componentType:\s*['"]([^'"]+)['"]/);
      const exportNameMatch = source.match(
        /export\s+const\s+(\w+Contract)\s*:\s*GatewayNodeContract/,
      );
      if (!nodeTypeMatch || !componentTypeMatch || !exportNameMatch) {
        return null;
      }
      return {
        exportName: exportNameMatch[1],
        type: gatewayNodeTypeToBackendType(nodeTypeMatch[1]),
        nodeType: nodeTypeMatch[1],
        componentType: componentTypeMatch[1],
        file: relativeToRepo(filePath),
      };
    })
    .filter(Boolean)
    .sort((left, right) =>
      `${left.type}:${left.componentType}:${left.file}`.localeCompare(
        `${right.type}:${right.componentType}:${right.file}`,
      ),
    );

  const indexSource = read(gatewayContractsIndex);
  const arrayMatch = indexSource.match(
    /export\s+const\s+gatewayNodeContracts[^=]*=\s*\[([\s\S]*?)\];/,
  );
  if (!arrayMatch) {
    throw new Error(`Missing gatewayNodeContracts array in ${gatewayContractsIndex}`);
  }
  const activeExportNames = [...arrayMatch[1].matchAll(/\b(\w+Contract)\s*,/g)].map(
    (match) => match[1],
  );
  const declaredByExportName = new Map(
    declaredContracts.map((contract) => [contract.exportName, contract]),
  );
  const activeContracts = activeExportNames
    .map((exportName) => declaredByExportName.get(exportName))
    .filter(Boolean)
    .sort((left, right) =>
      `${left.type}:${left.componentType}:${left.file}`.localeCompare(
        `${right.type}:${right.componentType}:${right.file}`,
      ),
    );

  return {
    declaredContracts,
    activeContracts,
    inactiveContractFiles: declaredContracts
      .filter((contract) => !activeExportNames.includes(contract.exportName))
      .map((contract) => contract.file),
    missingContractExports: activeExportNames.filter(
      (exportName) => !declaredByExportName.has(exportName),
    ),
  };
}

function parsePromptDescriptors() {
  const prompt = JSON.parse(read(promptPath));
  return Object.entries(prompt)
    .map(([type, descriptor]) => {
      if (
        typeof descriptor !== 'object' ||
        descriptor === null ||
        typeof descriptor.returnData !== 'boolean' ||
        typeof descriptor.describe !== 'string'
      ) {
        throw new Error(`Invalid prompt descriptor for ${type} in ${promptPath}`);
      }
      return {
        type,
        returnData: descriptor.returnData,
      };
    })
    .sort((left, right) => left.type.localeCompare(right.type));
}

function parseFixtures() {
  return listFiles(gatewayFixturesDir, '.json')
    .map((filePath) => {
      const type = path.basename(filePath, '.json');
      const fixture = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (
        typeof fixture !== 'object' ||
        fixture === null ||
        typeof fixture[type] !== 'string' ||
        typeof fixture.callParams !== 'object' ||
        fixture.callParams === null
      ) {
        throw new Error(`Invalid DDE fixture shape in ${relativeToRepo(filePath)}`);
      }
      return {
        type,
        file: relativeToRepo(filePath),
      };
    })
    .sort((left, right) => left.type.localeCompare(right.type));
}

function uniqueSorted(values) {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

function buildManifest() {
  const backend = parseBackendOperations();
  const backendEntries = backend.entries;
  const backendMap = new Map(backendEntries.map((entry) => [entry.type, entry]));
  const controlTypes = parseControlTypes();
  const controlMap = new Map(controlTypes.map((entry) => [entry.type, entry]));
  const runtimeTypes = uniqueSorted([...backendMap.keys(), ...controlMap.keys()]);
  const gateway = parseGatewayContracts();
  const gatewayContracts = gateway.activeContracts;
  const gatewayByType = new Map();
  for (const contract of gatewayContracts) {
    const contracts = gatewayByType.get(contract.type) ?? [];
    contracts.push(contract);
    gatewayByType.set(contract.type, contracts);
  }
  const fixtures = parseFixtures();
  const fixtureByType = new Map(fixtures.map((fixture) => [fixture.type, fixture]));
  const promptDescriptors = parsePromptDescriptors();
  const promptByType = new Map(
    promptDescriptors.map((descriptor) => [descriptor.type, descriptor]),
  );

  const entries = runtimeTypes.map((type) => {
    const backendEntry = backendMap.get(type);
    const controlEntry = controlMap.get(type);
    const prompt = promptByType.get(type);
    return {
      type,
      role: controlEntry ? 'control' : 'concrete',
      backend: backendEntry
        ? { registered: true, group: backendEntry.group, source: backendEntry.source }
        : controlEntry
          ? { registered: true, group: 'control', source: controlEntry.source }
          : { registered: false },
      gatewayContracts: gatewayByType.get(type) ?? [],
      fixture: fixtureByType.get(type) ?? null,
      prompt: prompt ? { present: true, returnData: prompt.returnData } : { present: false },
    };
  });

  const backendConcreteTypes = uniqueSorted(backendEntries.map((entry) => entry.type));
  const controlTypeNames = uniqueSorted(controlTypes.map((entry) => entry.type));
  const gatewayTypes = uniqueSorted(gatewayContracts.map((entry) => entry.type));
  const fixtureTypes = uniqueSorted(fixtures.map((entry) => entry.type));
  const promptTypes = uniqueSorted(promptDescriptors.map((entry) => entry.type));

  const drift = {
    backendMissingPrompt: runtimeTypes.filter((type) => !promptByType.has(type)),
    promptUnknownType: promptTypes.filter((type) => !runtimeTypes.includes(type)),
    backendMissingGateway: runtimeTypes.filter((type) => !gatewayByType.has(type)),
    gatewayUnknownType: gatewayTypes.filter((type) => !runtimeTypes.includes(type)),
    backendMissingFixture: runtimeTypes.filter((type) => !fixtureByType.has(type)),
    fixtureUnknownType: fixtureTypes.filter((type) => !runtimeTypes.includes(type)),
    duplicateBackendRegistration: uniqueSorted(backend.duplicateTypes),
    inactiveGatewayContractFiles: gateway.inactiveContractFiles,
    missingGatewayContractExports: gateway.missingContractExports,
  };

  return {
    schemaVersion: 1,
    generatedBy: 'locode-www/scripts/check-dde-operator-manifest.mjs',
    sources: {
      backendRegisters: backendRegisterFiles.map(([, relativePath]) => relativePath),
      controlTypes: controlTypes.map((entry) => entry),
      gatewayContracts: gatewayContractsDir,
      gatewayContractsIndex,
      gatewayFixtures: gatewayFixturesDir,
      promptDescriptors: promptPath,
    },
    counts: {
      backendConcrete: backendConcreteTypes.length,
      controlTypes: controlTypeNames.length,
      backendRuntime: runtimeTypes.length,
      gatewayContractFiles: gateway.declaredContracts.length,
      gatewayContractRecords: gatewayContracts.length,
      gatewayUniqueTypes: gatewayTypes.length,
      fixtures: fixtures.length,
      promptDescriptors: promptDescriptors.length,
    },
    drift,
    entries,
  };
}

async function formatManifest(manifest) {
  const prettierConfig =
    (await prettier.resolveConfig(path.join(repoRoot, 'locode-www/package.json'))) ?? {};
  return prettier.format(JSON.stringify(manifest), {
    ...prettierConfig,
    parser: 'json',
  });
}

function printSummary(manifest) {
  const { counts, drift } = manifest;
  console.log(
    `DDE operator manifest: backend=${counts.backendConcrete}, controls=${counts.controlTypes}, ` +
      `runtime=${counts.backendRuntime}, gatewayContracts=${counts.gatewayContractRecords}, ` +
      `fixtures=${counts.fixtures}, prompt=${counts.promptDescriptors}`,
  );
  for (const [name, values] of Object.entries(drift)) {
    if (values.length > 0) {
      console.log(`${name}: ${values.join(', ')}`);
    }
  }
}

const manifest = buildManifest();
const formattedManifest = await formatManifest(manifest);
const shouldWrite = process.argv.includes('--write');

if (shouldWrite) {
  fs.writeFileSync(manifestPath, formattedManifest, 'utf8');
  printSummary(manifest);
  console.log(`Wrote ${relativeToRepo(manifestPath)}`);
  process.exit(0);
}

if (!fs.existsSync(manifestPath)) {
  console.error(`Missing ${relativeToRepo(manifestPath)}. Run: pnpm dde:operators:manifest`);
  process.exit(1);
}

const committedManifest = fs.readFileSync(manifestPath, 'utf8');
if (committedManifest !== formattedManifest) {
  console.error(`DDE operator manifest is stale: ${relativeToRepo(manifestPath)}`);
  printSummary(manifest);
  console.error('Run: pnpm dde:operators:manifest');
  process.exit(1);
}

printSummary(manifest);
console.log('DDE operator manifest is up to date.');
