#!/usr/bin/env node
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { type LocodeArtifactService } from './artifactService.js';
import {
  createLocodeMultiApplicationRuntimeFromEnv,
  LocodeMultiApplicationRuntime,
} from './multiApplicationRuntime.js';
import { LOCODE_ARTIFACT_TOOLS } from './toolDefinitions.js';
import { executeLocodeArtifactTool } from './toolHandlers.js';

const MCP_HEARTBEAT_INTERVAL_MS = 30_000;
const MCP_LIST_TOOLS_ACTIVITY_NAME = 'mcp__locode_tools__list';

type LocodeServerRuntime = LocodeArtifactService | LocodeMultiApplicationRuntime;

let envRuntime: LocodeMultiApplicationRuntime | undefined;

export function createLocodeMcpServer(runtime: LocodeServerRuntime = getEnvRuntime()): Server {
  const server = new Server(
    {
      name: 'locode',
      version: '0.1.0',
    },
    {
      capabilities: {
        tools: {},
      },
      instructions:
        'Use Locode skills to generate page/API/flow JSON and manage menu configuration. This server provides live Locode backend context, draft read, validation, staging, and confirmed commit tools.',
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
          ? await runtime.executeTool(request.params.name, request.params.arguments)
          : await executeSingleApplicationTool(
              runtime,
              request.params.name,
              request.params.arguments,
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
): Promise<unknown> {
  await service.recordMcpHeartbeat({ source: 'stdio', lastToolName: name });
  return await executeLocodeArtifactTool(service, name, input);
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
  return error instanceof Error ? error.message : String(error);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await startStdioServer();
}
