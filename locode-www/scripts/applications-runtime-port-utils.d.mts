export const DEFAULT_APPLICATIONS_PORT: number;

export function resolveApplicationsPort(env?: Record<string, string | undefined>): number;

export function assertApplicationsRuntimeTarget(
  origin: string,
  expectedTarget: string,
  fetchImpl?: typeof fetch,
): Promise<void>;

export function isApplicationsRuntime(
  port: number,
  options?: {
    fetchImpl?: typeof fetch;
    hosts?: string[];
    timeoutMs?: number;
  },
): Promise<boolean>;
