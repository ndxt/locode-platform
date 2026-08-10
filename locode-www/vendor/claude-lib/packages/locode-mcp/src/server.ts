#!/usr/bin/env node
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { type LocodeArtifactService } from './artifactService.js';
import {
  createLocodeMultiApplicationRuntimeFromEnv,
  LocodeMultiApplicationRuntime,
} from './multiApplicationRuntime.js';
import { LOCODE_ARTIFACT_TOOLS, resolveLocodeToolWireName } from './toolDefinitions.js';
import { executeLocodeArtifactTool } from './toolHandlers.js';
import {
  getLocodeSkillsCatalogText,
  getLocodeSkillsBundleVersion,
  hasCurrentNativeSkills,
  listLocodeSkills,
  readLocodeSkillFile,
} from './skillAssets.js';
import { sanitizeLocodeMcpMessage } from './outputSanitizer.js';

const MCP_HEARTBEAT_INTERVAL_MS = 30_000;
const MCP_STAGE_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
const MCP_LIST_TOOLS_ACTIVITY_NAME = 'tools_list';
function createSessionSkillProvider() {
  const readSkills = new Set<string>();
  return {
    list: listLocodeSkills,
    read: readLocodeSkillFile,
    readSkills,
    recordRead: (name: string) => readSkills.add(name),
    nativeSkillsReady: hasCurrentNativeSkills,
    bundleVersion: getLocodeSkillsBundleVersion,
  };
}

type LocodeServerRuntime = LocodeArtifactService | LocodeMultiApplicationRuntime;

let envRuntime: LocodeMultiApplicationRuntime | undefined;

export function createLocodeMcpServer(runtime: LocodeServerRuntime = getEnvRuntime()): Server {
  const skillProvider = createSessionSkillProvider();
  const server = new Server(
    {
      name: 'locode',
      version: process.env.LOCODE_MCP_SERVER_VERSION?.trim() || '0.1.0',
    },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
      instructions:
        'Locode generation must follow the bundled Locode Skills. Use locode first, inspect the confirmed application-map baseline with locode-application-map before generating menus/pages/APIs, then route page work to locode-page (and locode-page-theme for visible admin pages), ActionChains to locode-flow, Gateway APIs to locode-api, database metadata to locode-db, menus to locode-menu, mobile pages to locode-mobile, and explicit TSX to locode-react-page. Prefer client-native Skills when installed; otherwise call skill_list and skill_read or read locode://skills resources. Use context_get before generation, validate before staging, and only call commit tools after explicit confirmation.',
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    if (runtime instanceof LocodeMultiApplicationRuntime) {
      await runtime.recordConnectionHeartbeat();
    } else {
      await recordMcpToolListActivity(runtime);
    }
    return {
      tools: LOCODE_ARTIFACT_TOOLS,
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      const result =
        runtime instanceof LocodeMultiApplicationRuntime
          ? await runtime.executeTool(request.params.name, request.params.arguments, skillProvider)
          : await executeSingleApplicationTool(
              runtime,
              request.params.name,
              request.params.arguments,
              skillProvider,
            );
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    } catch (error) {
      return {
        isError: true,
        content: [{ type: 'text', text: errorToMessage(error) }],
      };
    }
  });

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [
      {
        uri: 'locode://skills/catalog',
        name: 'Locode skills catalog',
        mimeType: 'application/json',
      },
      ...listLocodeSkills().map((skill) => ({
        uri: skill.uri,
        name: skill.name,
        description: skill.description,
        mimeType: 'text/markdown',
      })),
    ],
  }));

  server.setRequestHandler(ListResourceTemplatesRequestSchema, async () => ({
    resourceTemplates: [
      {
        uriTemplate: 'locode://skills/{name}/{path}',
        name: 'Locode skill file',
        description: 'Read a bundled Locode skill or reference file.',
        mimeType: 'text/markdown',
      },
    ],
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    if (request.params.uri === 'locode://skills/catalog') {
      return {
        contents: [
          {
            uri: request.params.uri,
            mimeType: 'application/json',
            text: getLocodeSkillsCatalogText(),
          },
        ],
      };
    }
    const url = new URL(request.params.uri);
    if (url.protocol !== 'locode:' || url.hostname !== 'skills') {
      throw new Error(`Unknown resource URI: ${request.params.uri}`);
    }
    const [name, ...pathParts] = url.pathname.split('/').filter(Boolean);
    if (!name) throw new Error('Skill resource URI requires a skill name.');
    const path = pathParts.join('/') || 'SKILL.md';
    const text = readLocodeSkillFile(name, path);
    skillProvider.recordRead?.(name);
    return {
      contents: [
        {
          uri: request.params.uri,
          mimeType: path.endsWith('.json') ? 'application/json' : 'text/markdown',
          text,
        },
      ],
    };
  });

  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: [
      {
        name: 'locode_start',
        description: 'Start a Locode task with the right context and skill.',
        arguments: [{ name: 'task', description: 'What to build or change', required: true }],
      },
      {
        name: 'locode_skill',
        description: 'Load one bundled Locode skill.',
        arguments: [{ name: 'name', description: 'Skill name', required: true }],
      },
    ],
  }));

  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    if (request.params.name === 'locode_start') {
      const task = request.params.arguments?.task ?? 'Inspect the current Locode application.';
      return {
        description: 'Locode task bootstrap',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Use context_get first. Select the matching bundled Locode skill with skill_list/skill_read, then complete this task: ${task}`,
            },
          },
        ],
      };
    }
    if (request.params.name === 'locode_skill') {
      const name = request.params.arguments?.name;
      if (!name) throw new Error('name is required.');
      skillProvider.recordRead?.(name);
      return {
        description: `Load ${name}`,
        messages: [
          {
            role: 'user',
            content: { type: 'text', text: skillProvider.read(name, 'SKILL.md') },
          },
        ],
      };
    }
    throw new Error(`Unknown prompt: ${request.params.name}`);
  });

  return server;
}

export async function startStdioServer(
  runtime: LocodeServerRuntime = getEnvRuntime(),
): Promise<void> {
  const server = createLocodeMcpServer(runtime);
  await server.connect(new StdioServerTransport());
  await recordConnectionHeartbeat(runtime);
  const heartbeatTimer = setInterval(() => {
    void recordConnectionHeartbeat(runtime);
  }, MCP_HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();
  const stageCleanupTimer = setInterval(() => {
    void runtime.cleanupStages();
  }, MCP_STAGE_CLEANUP_INTERVAL_MS);
  stageCleanupTimer.unref?.();
}

export async function recordMcpToolListActivity(service: LocodeArtifactService): Promise<void> {
  await service.recordMcpHeartbeat({
    source: 'stdio',
    lastToolName: MCP_LIST_TOOLS_ACTIVITY_NAME,
  });
}

async function executeSingleApplicationTool(
  service: LocodeArtifactService,
  name: string,
  input: unknown,
  skillProvider: ReturnType<typeof createSessionSkillProvider>,
): Promise<unknown> {
  await service.recordMcpHeartbeat({
    source: 'stdio',
    lastToolName: resolveLocodeToolWireName(name),
  });
  return await executeLocodeArtifactTool(service, name, input, skillProvider);
}

async function recordConnectionHeartbeat(runtime: LocodeServerRuntime): Promise<void> {
  if (runtime instanceof LocodeMultiApplicationRuntime) {
    await runtime.recordConnectionHeartbeat();
    return;
  }
  await runtime.recordMcpHeartbeat({ source: 'stdio' });
}

function getEnvRuntime(): LocodeMultiApplicationRuntime {
  envRuntime ??= createLocodeMultiApplicationRuntimeFromEnv();
  return envRuntime;
}

function errorToMessage(error: unknown): string {
  return sanitizeLocodeMcpMessage(error);
}
