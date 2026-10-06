/** GitLab authentication and project discovery through the backend proxy. */
import type { PreviewGitLabAuthStatus, PreviewGitLabProject } from '../../preview-types';

interface GitLabBranch {
  name: string;
  default: boolean;
}

class GitLabClientError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GitLabClientError';
  }
}

const API_BASE = import.meta.env.BASE_URL.replace(/\/+$/, '');

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}/api/gitlab${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  if (!response.ok) {
    let message = `GitLab API error: ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Preserve the HTTP failure when the response has no JSON body.
    }
    throw new GitLabClientError(response.status, message);
  }
  return (await response.json()) as T;
}

export function getAuthStatus(): Promise<PreviewGitLabAuthStatus> {
  return apiRequest<PreviewGitLabAuthStatus>('/oauth/status');
}

export function getLoginUrl(instanceUrl?: string): string {
  const params = instanceUrl ? `?instance=${encodeURIComponent(instanceUrl)}` : '';
  return `${API_BASE}/api/gitlab/oauth/login${params}`;
}

export async function logout(): Promise<void> {
  await apiRequest<{ ok: boolean }>('/oauth/logout', { method: 'POST' });
}

export function listGroupProjects(
  groupId: number,
  search?: string,
): Promise<PreviewGitLabProject[]> {
  const params = search ? `?search=${encodeURIComponent(search)}` : '';
  return apiRequest<PreviewGitLabProject[]>(`/groups/${groupId}/projects${params}`);
}

export function listBranches(projectId: number): Promise<GitLabBranch[]> {
  return apiRequest<GitLabBranch[]>(`/projects/${projectId}/branches`);
}
