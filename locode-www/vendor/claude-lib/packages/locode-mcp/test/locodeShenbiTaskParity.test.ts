import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createLocodeRuntimeToolRegistry } from '../../locode-bridge/src/runtimeHost.js';
import { createLocodeMcpServer } from '../src/server.js';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_FILE_READ_TOOL_NAME,
  LOCODE_PROGRESS_READ_TOOL_NAME,
  LOCODE_RESEARCH_READ_TOOL_NAME,
  resolveLocodeToolWireName,
} from '../src/toolDefinitions.js';
import { createTempWorkspace, createTestContainer, runTool } from '../../../test/helpers.js';

const applicationId = 'app-b10-fixture';
const moduleId = 'module-b10-fixture';
const planDocId = 'plan-b10-fixture';
const sourceId = 'source-b10-fixture';
const sourceHash = 'a'.repeat(64);
const planPath = 'B10-shenbi-task.md';
const planSource = [
  '# B10 ShenBi same-task fixture',
  '',
  'Browser Runtime 与 stdio MCP 必须读取相同需求来源、应用上下文和计划版本。',
  '本夹具只验证开发能力传输对齐；它不声称公司环境的原生验收已经通过。',
  '',
].join('\n');

type Artifact = {
  applicationId?: string;
  docType?: string;
  fileId?: string;
  fileType: string;
  name?: string;
  path?: string;
  source?: string;
};

function createSameTaskService() {
  let savedSource = '# Existing B10 plan\n';
  let staged: Artifact[] = [];
  let stageId = '';
  const calls: Array<{ method: string; applicationId: string; identity: string }> = [];
  const record = (method: string, identity: string) => {
    const call = { method, applicationId, identity };
    calls.push(call);
    if (process.argv.includes('--b10-stdio-fixture'))
      process.stderr.write(`[B10_FIXTURE_CALL]${JSON.stringify(call)}\n`);
  };

  const service = {
    applicationId,
    observedProjectGeneration: () => '17',
    recordMcpHeartbeat: async () => undefined,
    recordMcpActivity: async () => undefined,
    getContext: async () => {
      record('context_get', applicationId);
      return {
        application: {
          applicationId,
          appName: 'B10 Fixture App',
          topUnit: 'tenant-b10-fixture',
          tenantName: 'B10 Fixture Tenant',
          raw: { applicationDesc: 'ShenBi developer fixture' },
        },
        modules: [
          {
            moduleId,
            applicationId,
            moduleName: 'B10 Fixture Module',
            moduleType: 'O',
            orderInd: 1,
            raw: { moduleDesc: 'Development-only module' },
          },
        ],
        artifacts: [
          {
            fileId: planDocId,
            fileType: 'md',
            name: 'B10 ShenBi plan',
            path: planPath,
            moduleId,
            raw: { docType: 'plan' },
          },
        ],
        defaultModuleIds: {},
        skills: ['locode', 'locode-requirements'],
        skillBundle: { bundleVersion: 'fixture-1', skills: [] },
      };
    },
    readResearchSource: async (input: { sourceId: string; expectedHash?: string }) => {
      record('research_read', input.sourceId);
      if (input.sourceId !== sourceId || input.expectedHash !== sourceHash)
        throw new Error('Source identity or content hash does not match the fixture.');
      return {
        sourceId,
        applicationId,
        tenantId: 'tenant-b10-fixture',
        userId: 'userd-fixture',
        sha256: sourceHash,
        content: 'Reviewed B10 requirement source, bound to the selected application and user.',
        cursor: null,
        hasMore: false,
      };
    },
    readBusinessProgress: async (input: { planDocId?: string }) => {
      record('progress_read', input.planDocId ?? 'plan-list');
      if (input.planDocId !== planDocId) throw new Error('Explicit plan selection is required.');
      return {
        applicationId,
        generation: '17',
        identity: {
          applicationId,
          fileId: planDocId,
          fileType: 'md',
          docType: 'plan',
          nodeRevision: '8',
          contentRevision: '12',
        },
        digest: 'b'.repeat(64),
        observation: 'saved-plan-record',
        freshAcceptanceVerified: false,
        targetTotal: 1,
        requirementTotal: 1,
      };
    },
    stageArtifacts: async (artifacts: Artifact[]) => {
      if (artifacts.length !== 1) throw new Error('The fixed task stages exactly one plan.');
      const artifact = artifacts[0]!;
      if (
        artifact.fileType !== 'md' ||
        artifact.docType !== 'plan' ||
        artifact.fileId !== planDocId ||
        typeof artifact.source !== 'string'
      )
        throw new Error('The fixed task must retain the selected native plan identity and type.');
      staged = structuredClone(artifacts);
      stageId = 'stage-b10-shenbi-fixture';
      record('artifact_stage', artifact.fileId);
      return {
        ok: true,
        stageId,
        applicationId,
        generation: '17',
        baseRevision: '21',
        artifacts: [
          {
            fileId: planDocId,
            fileType: 'md',
            docType: 'plan',
            path: planPath,
            expectedNodeRevision: '8',
            expectedContentRevision: '12',
          },
        ],
      };
    },
    commitStage: async (requestedStageId: string) => {
      if (!stageId || requestedStageId !== stageId) throw new Error('Unknown fixture stage.');
      savedSource = staged[0]!.source!;
      record('artifact_commit', planDocId);
      return {
        ok: true,
        stageId,
        applicationId,
        generation: '17',
        committed: [
          {
            fileId: planDocId,
            fileType: 'md',
            docType: 'plan',
            path: planPath,
            nodeRevision: '9',
            contentRevision: '13',
          },
        ],
      };
    },
    readFile: async (input: { fileId?: string; path?: string; fileType?: string }) => {
      const identity = input.fileId ?? input.path ?? '';
      record('file_read', identity);
      if ((input.fileId !== planDocId && input.path !== planPath) || input.fileType !== 'md')
        throw new Error('The fixed task must read back its selected native plan.');
      return {
        ref: {
          fileId: planDocId,
          fileType: 'md',
          name: 'B10 ShenBi plan',
          path: planPath,
          moduleId,
          raw: {
            applicationId,
            docType: 'plan',
            nodeRevision: '9',
            contentRevision: '13',
          },
        },
        source: savedSource,
      };
    },
  };
  return { service, calls };
}

function findTool<T extends { name: string }>(tools: readonly T[], name: string): T {
  const tool = tools.find((candidate) => candidate.name === name);
  if (!tool) throw new Error(`Expected host tool ${name}.`);
  return tool;
}

function resultData(result: { data?: unknown; isError?: boolean; content: string }) {
  if (result.isError) throw new Error(result.content);
  return result.data;
}

if (process.argv.includes('--b10-stdio-fixture')) {
  const fixture = createSameTaskService();
  await createLocodeMcpServer(fixture.service as never).connect(new StdioServerTransport());
} else {
  test('ShenBi fixed developer task parity across Browser Runtime and MCP Server stdio process', async () => {
    const browserFixture = createSameTaskService();
    const workspace = await createTempWorkspace({ [planPath]: planSource });
    const browserService = browserFixture.service as never;
    const browserRegistry = createLocodeRuntimeToolRegistry({
      locodeArtifactService: browserService,
      prepareArtifactStage: async () => undefined,
      skillProviderForSession: () => ({
        readSkills: new Set(['locode']),
        list: () => [],
        read: () => '',
        bundleVersion: () => 'fixture-1',
      }),
    });
    const browserTools = browserRegistry.createTools({ planMode: { enabled: false } } as never);
    const container = createTestContainer({ cwd: workspace.cwd });
    const fixtureFile = fileURLToPath(import.meta.url);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ['--import', 'tsx', fixtureFile, '--b10-stdio-fixture'],
      cwd: resolve(dirname(fixtureFile), '..'),
      env: {
        PATH: process.env.PATH ?? '',
        ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
        ...(process.env.TEMP ? { TEMP: process.env.TEMP } : {}),
        ...(process.env.TMP ? { TMP: process.env.TMP } : {}),
      },
      stderr: 'pipe',
    });
    const stderrOutput: string[] = [];
    const stderr = transport.stderr;
    if (!stderr) throw new Error('The stdio fixture must expose its diagnostic stream.');
    stderr.on('data', (chunk: Buffer | string) => stderrOutput.push(chunk.toString()));
    const client = new Client(
      { name: 'b10-same-task-stdio-fixture', version: '1.0.0' },
      { capabilities: {} },
    );

    const runBrowser = async (name: string, input: unknown) => {
      const { result } = await runTool(findTool(browserTools, name), input, container);
      return resultData(result);
    };
    const runStdio = async (name: string, input: Record<string, unknown>) => {
      const response = await client.callTool({
        name: resolveLocodeToolWireName(name),
        arguments: input,
      });
      if (response.isError)
        throw new Error(
          response.content.map((item) => (item.type === 'text' ? item.text : '')).join('\n'),
        );
      return (response.structuredContent as { result?: unknown } | undefined)?.result;
    };

    try {
      await client.connect(transport);
      const foreignBrowser = await runTool(
        findTool(browserTools, LOCODE_CONTEXT_GET_TOOL_NAME),
        { applicationId: 'other-app' },
        container,
      );
      assert.equal(foreignBrowser.result.isError, true);
      const foreignStdio = await client.callTool({
        name: resolveLocodeToolWireName(LOCODE_CONTEXT_GET_TOOL_NAME),
        arguments: { applicationId: 'other-app' },
      });
      assert.equal(foreignStdio.isError, true);
      assert.equal(browserFixture.calls.length, 0);

      // The MCP client reads the bundled Skill; the embedded host has the same Skill loaded.
      await runStdio('mcp__locode_skill__read', { name: 'locode' });

      const browserSource = await runBrowser(LOCODE_RESEARCH_READ_TOOL_NAME, {
        sourceId,
        expectedHash: sourceHash,
        limit: 1000,
      });
      const stdioSource = await runStdio(LOCODE_RESEARCH_READ_TOOL_NAME, {
        sourceId,
        expectedHash: sourceHash,
        limit: 1000,
      });
      assert.deepEqual(toJsonValue(browserSource), stdioSource);

      const browserContext = await runBrowser(LOCODE_CONTEXT_GET_TOOL_NAME, {
        applicationId,
        includeDescriptions: true,
      });
      const stdioContext = await runStdio(LOCODE_CONTEXT_GET_TOOL_NAME, {
        applicationId,
        includeDescriptions: true,
      });
      assert.deepEqual(toJsonValue(browserContext), stdioContext);

      const browserProgress = await runBrowser(LOCODE_PROGRESS_READ_TOOL_NAME, { planDocId });
      const stdioProgress = await runStdio(LOCODE_PROGRESS_READ_TOOL_NAME, { planDocId });
      assert.deepEqual(toJsonValue(browserProgress), stdioProgress);
      assertSubset(browserProgress, {
        identity: {
          applicationId,
          fileId: planDocId,
          docType: 'plan',
          nodeRevision: '8',
          contentRevision: '12',
        },
        freshAcceptanceVerified: false,
      });

      const browserStage = await runBrowser(LOCODE_ARTIFACT_STAGE_TOOL_NAME, {
        applicationId,
        paths: [{ path: planPath, fileId: planDocId, docType: 'plan' }],
      });
      const stdioStage = await runStdio(LOCODE_ARTIFACT_STAGE_TOOL_NAME, {
        applicationId,
        artifacts: [
          {
            fileType: 'md',
            fileId: planDocId,
            docType: 'plan',
            name: 'B10 ShenBi plan',
            path: planPath,
            source: planSource,
          },
        ],
      });
      assert.deepEqual(toJsonValue(browserStage), stdioStage);

      const browserCommit = await runBrowser(LOCODE_ARTIFACT_COMMIT_TOOL_NAME, {
        applicationId,
        stageId: 'stage-b10-shenbi-fixture',
      });
      const stdioCommit = await runStdio(LOCODE_ARTIFACT_COMMIT_TOOL_NAME, {
        applicationId,
        stageId: 'stage-b10-shenbi-fixture',
      });
      assert.deepEqual(toJsonValue(browserCommit), stdioCommit);

      const browserReadback = await runBrowser(LOCODE_FILE_READ_TOOL_NAME, {
        applicationId,
        fileId: planDocId,
        fileType: 'md',
      });
      const stdioReadback = await runStdio(LOCODE_FILE_READ_TOOL_NAME, {
        applicationId,
        fileId: planDocId,
        fileType: 'md',
      });
      assert.deepEqual(toJsonValue(browserReadback), stdioReadback);
      assertSubset(browserReadback, {
        ref: {
          fileId: planDocId,
          fileType: 'md',
          moduleId,
          raw: { applicationId, docType: 'plan', nodeRevision: '9', contentRevision: '13' },
        },
        source: planSource,
      });

      await client.close();
      const stdioCalls = stderrOutput
        .join('')
        .split(/\r?\n/)
        .filter((line) => line.startsWith('[B10_FIXTURE_CALL]'))
        .map(
          (line) =>
            JSON.parse(line.slice('[B10_FIXTURE_CALL]'.length)) as {
              method: string;
              applicationId: string;
              identity: string;
            },
        );

      for (const calls of [browserFixture.calls, stdioCalls]) {
        assert.deepEqual(
          calls.map((call) => call.method),
          [
            'research_read',
            'context_get',
            'progress_read',
            'artifact_stage',
            'artifact_commit',
            'file_read',
          ],
        );
        assert.equal(
          calls.every((call) => call.applicationId === applicationId),
          true,
        );
        assert.deepEqual(
          calls.map((call) => call.identity),
          [sourceId, applicationId, planDocId, planDocId, planDocId, planDocId],
        );
      }
    } finally {
      await client.close();
      await workspace.cleanup();
    }
  });
}

function assertSubset(actual: unknown, expected: unknown): void {
  if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
    assert.ok(actual && typeof actual === 'object' && !Array.isArray(actual));
    for (const [key, value] of Object.entries(expected)) {
      assertSubset((actual as Record<string, unknown>)[key], value);
    }
    return;
  }
  assert.equal(actual, expected);
}

function toJsonValue<T>(value: T): T {
  const serialized = JSON.stringify(value);
  assert.notEqual(serialized, undefined, 'The Browser Runtime result must be JSON-serializable.');
  return JSON.parse(serialized) as T;
}
