import type { RuntimeTool, ToolRegistry } from '@local/claude-code-agent-runtime/browser';

export const LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION = 'v2';
export const LOCODE_TRACE_SCHEMA_VERSION = 2;
export const LOCODE_RUNTIME_INVALIDATED_EVENT = 'locode-agent-runtime-invalidated';

declare const __LOCODE_CLIENT_BUILD_ID__: string | undefined;

type RuntimeIdentitySeed = {
  clientBuildId: string;
  runtimeModuleGeneration: number;
  pageWorkflowProtocolVersion: string;
};

export interface LocodeRuntimeIdentity extends RuntimeIdentitySeed {
  hostInstanceId: string;
  toolRegistryFingerprint: string;
}

const runtimeGlobal = globalThis as typeof globalThis & {
  __locodeAgentRuntimeModuleGeneration?: number;
};
runtimeGlobal.__locodeAgentRuntimeModuleGeneration =
  (runtimeGlobal.__locodeAgentRuntimeModuleGeneration ?? 0) + 1;

export const LOCODE_RUNTIME_IDENTITY_SEED: RuntimeIdentitySeed = {
  clientBuildId: resolveClientBuildId(),
  runtimeModuleGeneration: runtimeGlobal.__locodeAgentRuntimeModuleGeneration,
  pageWorkflowProtocolVersion: LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION,
};

export function createLocodeRuntimeIdentity(): LocodeRuntimeIdentity {
  return {
    ...LOCODE_RUNTIME_IDENTITY_SEED,
    hostInstanceId: createRuntimeId('host'),
    toolRegistryFingerprint: stableFingerprint({
      clientBuildId: LOCODE_RUNTIME_IDENTITY_SEED.clientBuildId,
      pageWorkflowProtocolVersion: LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION,
      registry: 'pending',
    }),
  };
}

export function instrumentLocodeToolRegistry(
  registry: ToolRegistry,
  identity: LocodeRuntimeIdentity,
): ToolRegistry {
  return {
    createTools(context: Parameters<ToolRegistry['createTools']>[0]): RuntimeTool[] {
      const tools = registry.createTools(context);
      identity.toolRegistryFingerprint = fingerprintRuntimeTools(tools);
      return tools;
    },
  };
}

export function fingerprintRuntimeTools(tools: RuntimeTool[]): string {
  return stableFingerprint(
    tools
      .map((tool) => ({
        name: tool.name,
        inputSchema: tool.inputSchema,
        effects: tool.effects
          ? {
              workspace: tool.effects.workspace,
              external: tool.effects.external,
              workspaceLease: tool.effects.workspaceLease,
              hasWriteTargetResolver: Boolean(tool.effects.workspaceWriteTargets),
            }
          : undefined,
      }))
      .sort((left, right) => left.name.localeCompare(right.name)),
  );
}

export function stableFingerprint(value: unknown): string {
  const text = stableStringify(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function resolveClientBuildId(): string {
  const compiled =
    typeof __LOCODE_CLIENT_BUILD_ID__ === 'string' ? __LOCODE_CLIENT_BUILD_ID__.trim() : '';
  if (compiled) return compiled;
  return `dev-${new Date().toISOString()}`;
}

function createRuntimeId(prefix: string): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid
    ? `${prefix}_${uuid}`
    : `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
}

const hot = (
  import.meta as ImportMeta & {
    hot?: { accept(callback: () => void): void };
  }
).hot;
hot?.accept(() => {
  globalThis.dispatchEvent?.(new CustomEvent(LOCODE_RUNTIME_INVALIDATED_EVENT));
});
