import { expect, test } from '@playwright/test';

test.setTimeout(60_000);

test('file-tree creates an empty design with a selected default group and no database writes', async ({
  page,
}) => {
  const requests: string[] = [];
  const unexpectedApis: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const files = new Map<string, unknown>();
  const nodes: Array<Record<string, unknown>> = [];
  const creations: Array<{ name: string; parentId: string | null; content: unknown }> = [];
  await page.route('**/apis/**', (route) => {
    unexpectedApis.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.abort();
  });
  await page.route('**/__er_create__/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/__er_create__/', '');
    requests.push(`${request.method()} ${path}`);
    if (path === 'files' && request.method() === 'POST') {
      const body = request.postDataJSON();
      creations.push(body);
      const node = {
        id: 'new-design',
        name: body.name,
        type: 'file',
        docType: body.docType,
        parentId: body.parentId,
        path: `/${body.name}`,
        createdAt: 1,
        updatedAt: 1,
      };
      nodes.push(node);
      files.set(node.id, body.content);
      await route.fulfill({ json: node });
    } else if (path === 'nodes') await route.fulfill({ json: nodes });
    else if (path.startsWith('nodes/'))
      await route.fulfill({ json: nodes.find((node) => node.id === path.slice(6)) });
    else if (path.startsWith('files/')) await route.fulfill({ json: files.get(path.slice(6)) });
    else if (path === 'api/app/info/resources/services/isolated-table-design-creation')
      await route.fulfill({ json: [] });
    else await route.fulfill({ status: 500, body: `Unexpected fixture request: ${path}` });
  });
  await page.goto('/er-create-e2e.html');
  await page.getByRole('button', { name: '新建文件', exact: true }).click();
  await page.getByText('表结构', { exact: true }).click();
  await page.locator('input').first().fill('空白设计');
  await page.locator('input').first().press('Enter');
  await expect(page.locator('[data-node-id="new-design"]')).toContainText('空白设计');
  await expect(page.locator('.database-group-panel__group-item--active')).toContainText('默认分组');
  await expect(page.locator('.react-flow__node')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(creations).toHaveLength(1);
  expect(creations[0]).toMatchObject({
    name: '空白设计.db.json',
    parentId: null,
    content: {
      resources: [],
      tables: [],
      graph: { tables: [], groups: [{ id: 'default', name: '默认分组', order: 10 }] },
    },
  });
  await page.getByRole('button', { name: '全部表', exact: true }).click();
  await expect(page.getByRole('button', { name: '全部表', exact: true })).toHaveClass(/--active/);
  await page.getByRole('button', { name: '默认分组', exact: true }).click();
  await expect(page.locator('.database-group-panel__group-item--active')).toContainText('默认分组');
  const calls = JSON.parse((await page.getByTestId('er-create-calls').textContent()) || '[]');
  expect(calls).not.toContain('locode.database.openResourceEditor');
  expect(calls).not.toContain('locode.database.createResource');
  expect(
    calls.filter((command: string) =>
      ['refreshTables', 'listPhysicalTables', 'readCachedSchemaBundle'].some((name) =>
        command.endsWith(`.${name}`),
      ),
    ),
  ).toEqual([]);
  expect(requests.filter((request) => /res\/service|res\/meta|res\/table/.test(request))).toEqual(
    [],
  );
  expect(unexpectedApis).toEqual([]);
  expect(errors).toEqual([]);
});
