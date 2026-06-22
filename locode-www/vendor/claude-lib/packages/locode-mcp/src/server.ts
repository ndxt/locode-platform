#!/usr/bin/env node
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import {
  createLocodeArtifactServiceFromEnv,
  type LocodeArtifactService,
} from './artifactService.js';
import { LOCODE_ARTIFACT_TOOLS } from './toolDefinitions.js';
import { executeLocodeArtifactTool } from './toolHandlers.js';

const MCP_HEARTBEAT_INTERVAL_MS = 30_000;
const MCP_LIST_TOOLS_ACTIVITY_NAME = 'mcp__locode_tools__list';

let envService: LocodeArtifactService | undefined;

export function createLocodeMcpServer(service = getEnvService()): Server {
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
    await recordMcpToolListActivity(service);
    return {
      tools: LOCODE_ARTIFACT_TOOLS,
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    try {
      await service.recordMcpHeartbeat({
        source: 'stdio',
        lastToolName: request.params.name,
      });
      const result = await executeLocodeArtifactTool(
        service,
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

export async function startStdioServer(service = getEnvService()): Promise<void> {
  const server = createLocodeMcpServer(service);
  await server.connect(new StdioServerTransport());
  await service.recordMcpHeartbeat({ source: 'stdio' });
  const heartbeatTimer = setInterval(() => {
    void service.recordMcpHeartbeat({ source: 'stdio' });
  }, MCP_HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();
}

export async function recordMcpToolListActivity(service: LocodeArtifactService): Promise<void> {
  await service.recordMcpHeartbeat({
    source: 'stdio',
    lastToolName: MCP_LIST_TOOLS_ACTIVITY_NAME,
  });
}

function getEnvService(): LocodeArtifactService {
  envService ??= createLocodeArtifactServiceFromEnv();
  return envService;
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await startStdioServer();
}
