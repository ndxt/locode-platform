import { afterEach, expect, it, vi } from 'vitest';
import { LocodeArtifactService } from '@local/claude-code-agent-locode-mcp/browser';

afterEach(() => vi.unstubAllGlobals());

it('loads embedded Agent context without Node globals and includes ontology skills', async () => {
  const service = new LocodeArtifactService({
    applicationId: 'app1',
    baseUrl: 'https://locode.example',
  });
  vi.spyOn(service, 'getApplicationInfo').mockResolvedValue({ applicationId: 'app1' });
  vi.spyOn(service, 'listModules').mockResolvedValue([]);
  vi.spyOn(service, 'listArtifacts').mockResolvedValue([]);
  vi.spyOn(service, 'getApplicationMapSummary').mockRejectedValue(new Error('Map unavailable'));
  vi.stubGlobal('process', undefined);
  let context;
  try {
    context = await service.getContext();
  } finally {
    vi.unstubAllGlobals();
  }
  expect(context.application.applicationId).toBe('app1');
  expect(context.skills).toContain('locode-ontology');
  expect(context.skillBundle?.clientKind).toBeUndefined();
  expect(context.applicationMap?.available).toBe(false);
});
