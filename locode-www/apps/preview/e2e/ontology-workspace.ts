import { expect, type Page } from '@playwright/test';

export function watchOntologyRequests(page: Page) {
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (
      path.startsWith('/__ontology-fixture__/') ||
      /\/app\/ontology\//.test(path) ||
      /\/workspace\/snapshot(?:\/|$)/.test(path)
    )
      requests.push(path);
  });
  return requests;
}

export async function workspaceObservations(page: Page): Promise<{
  reads: Record<string, number>;
  backendRequests: string[];
}> {
  const text = await page.getByTestId('ontology-workspace-observations').textContent();
  return { reads: {}, backendRequests: [], ...JSON.parse(text || '{}') };
}

export async function setWorkspaceOption(page: Page, label: string, checked: boolean) {
  const details = page.locator('.ontology-e2e-controls details');
  await details.locator('summary').click();
  await page.getByLabel(label, { exact: true }).setChecked(checked);
  await details.locator('summary').click();
  await expect(details).not.toHaveAttribute('open', '');
}
