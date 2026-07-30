import type {
  LoadedSkill,
  SkillDefinition,
  SkillProvider,
  SkillResource,
  SkillResourceProvider,
  SkillResourceReadResult,
} from '@local/claude-code-agent-runtime/browser';

export interface ProxySkillProviderOptions {
  listEndpoint?: string;
  loadEndpoint?: string;
  headers?: Record<string, string>;
}

export interface ProxySkillResourceProviderOptions {
  listEndpoint?: string;
  readEndpoint?: string;
  headers?: Record<string, string>;
}

export function createProxySkillProvider(options: ProxySkillProviderOptions = {}): SkillProvider {
  const listEndpoint = options.listEndpoint ?? '/api/agent/skills';
  const loadEndpoint = options.loadEndpoint ?? '/api/agent/skill';
  return {
    async listSkills(input) {
      const url = new URL(listEndpoint, globalThis.location?.origin ?? 'http://localhost');
      if (input.cwd) url.searchParams.set('cwd', input.cwd);
      const response = await fetch(toFetchTarget(url, listEndpoint), {
        headers: options.headers,
      });
      if (!response.ok) {
        throw new Error(`Skill list proxy failed: ${response.status} ${response.statusText}`);
      }
      const payload = (await response.json()) as { skills?: SkillDefinition[] };
      return payload.skills ?? [];
    },
    async loadSkill(name, input) {
      const response = await fetch(loadEndpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(options.headers ?? {}),
        },
        body: JSON.stringify({
          name,
          cwd: input.cwd,
          args: input.args,
          sessionId: input.sessionId,
        }),
      });
      if (response.status === 404) return undefined;
      if (!response.ok) {
        throw new Error(`Skill load proxy failed: ${response.status} ${response.statusText}`);
      }
      const payload = (await response.json()) as { skill?: LoadedSkill };
      return payload.skill;
    },
  };
}

export function createCompositeSkillProvider(providers: SkillProvider[]): SkillProvider {
  const available = providers.filter(Boolean);
  return {
    async listSkills(context) {
      const settled = await Promise.allSettled(
        available.map((provider) => provider.listSkills(context)),
      );
      return dedupeSkills(
        settled.flatMap((result) => (result.status === 'fulfilled' ? result.value : [])),
      );
    },
    async loadSkill(name, context) {
      for (const provider of available) {
        try {
          const loaded = await provider.loadSkill(name, context);
          if (loaded) return loaded;
        } catch {
          // A project-local provider may not know a platform skill and vice versa.
        }
      }
      return undefined;
    },
    async activateForPaths(paths, context) {
      await Promise.all(available.map((provider) => provider.activateForPaths?.(paths, context)));
    },
    clearCache() {
      for (const provider of available) provider.clearCache?.();
    },
  };
}

export function createProxySkillResourceProvider(
  options: ProxySkillResourceProviderOptions = {},
): SkillResourceProvider {
  const listEndpoint = options.listEndpoint ?? '/api/agent/skill-resources';
  const readEndpoint = options.readEndpoint ?? '/api/agent/skill-resource';
  return {
    async listResources() {
      const response = await fetch(listEndpoint, { headers: options.headers });
      if (!response.ok) {
        throw new Error(
          `Skill resource list proxy failed: ${response.status} ${response.statusText}`,
        );
      }
      const payload = (await response.json()) as { resources?: SkillResource[] };
      return payload.resources ?? [];
    },
    async readResource(uri) {
      const response = await fetch(readEndpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(options.headers ?? {}),
        },
        body: JSON.stringify({ uri }),
      });
      const payload = (await response.json()) as SkillResourceReadResult & {
        error?: string;
      };
      if (!response.ok) {
        const suggestions = payload.suggestions?.length
          ? ` Suggestions: ${payload.suggestions.map((item) => item.uri).join(', ')}`
          : '';
        throw new Error(
          `Skill resource read failed: ${response.status} ${payload.error ?? response.statusText}.${suggestions}`,
        );
      }
      return payload;
    },
  };
}

function dedupeSkills(skills: SkillDefinition[]): SkillDefinition[] {
  const seen = new Set<string>();
  return skills.filter((skill) => {
    if (seen.has(skill.name)) return false;
    seen.add(skill.name);
    return true;
  });
}

function toFetchTarget(url: URL, configured: string): string {
  return /^https?:\/\//i.test(configured) ? url.toString() : `${url.pathname}${url.search}`;
}
