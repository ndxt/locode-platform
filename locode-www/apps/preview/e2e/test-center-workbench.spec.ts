import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const evidenceDir = fileURLToPath(
  new URL('../test-results/test-center-evidence/', import.meta.url),
);
const evidencePath = `${evidenceDir}/test-center-layout-validation.json`;
const screenshotPath = `${evidenceDir}/test-center-repaired.jpg`;

test.beforeAll(() => {
  mkdirSync(evidenceDir, { recursive: true });
});
const evidence: Record<string, unknown> = {
  scope:
    'Standalone in-memory Test Center fixture with real Monaco, production CSS, and the shared LanguageSwitcher. No user workspace/backend access.',
  command:
    'cd locode-www/apps/preview; node node_modules/@playwright/test/cli.js test --config playwright.test-center.config.ts',
  tests: [] as unknown[],
};
const outcomes: { name: string; status: string }[] = [];

async function box(locator: Locator) {
  const value = await locator.boundingBox();
  expect(value).not.toBeNull();
  return value!;
}

async function drag(page: Page, separator: Locator, deltaX: number, deltaY: number) {
  const rect = await box(separator);
  const start = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + deltaX, start.y + deltaY, { steps: 8 });
  await page.mouse.up();
}

async function expectNoHorizontalOverflow(locator: Locator) {
  await expect
    .poll(() => locator.evaluate((element) => element.scrollWidth - element.clientWidth))
    .toBeLessThanOrEqual(1);
}

test.beforeEach(async ({ page }) => {
  const businessRequests: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (/^\/(?:api|apis|ide|app|dde|page|locode2)\//.test(url.pathname)) {
      businessRequests.push(url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  (
    page as Page & { fixtureChecks?: { businessRequests: string[]; errors: string[] } }
  ).fixtureChecks = { businessRequests, errors };
  await page.goto('/test-center-e2e.html');
  await page.waitForFunction(() => window.testCenterE2E?.ready());
  await expect(page.locator('.test-center-input-card .monaco-editor')).toBeVisible();
});

test.afterEach(async ({ page }, info) => {
  const checks = (
    page as Page & { fixtureChecks?: { businessRequests: string[]; errors: string[] } }
  ).fixtureChecks;
  const guardFailed = Boolean(checks?.businessRequests.length || checks?.errors.length);
  outcomes.push({
    name: info.title,
    status: guardFailed ? 'failed' : (info.status ?? 'interrupted'),
  });
  expect(checks?.businessRequests ?? []).toEqual([]);
  expect(checks?.errors ?? []).toEqual([]);
});

test.afterAll(() => {
  evidence.tests = outcomes;
  evidence.passed = outcomes.filter((item) => item.status === 'passed').length;
  evidence.failed = outcomes.filter((item) => item.status !== 'passed').length;
  writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`);
});

test('four drag separators resize actual panels and respect the minimum dimensions', async ({
  page,
}) => {
  const workbench = page.locator('.test-center-workbench');
  const directory = page.locator('.test-center-case-column');
  const top = page.locator('.test-center-top-row');
  const compare = page.locator('.test-center-io-compare');
  const panes = compare.locator('.test-center-json-pane');
  const details = page.locator('.test-center-assertion-card');
  const before = {
    directory: await box(directory),
    top: await box(top),
    left: await box(panes.nth(0)),
    right: await box(panes.nth(1)),
  };

  await drag(page, page.getByRole('separator', { name: '调整用例目录宽度' }), 60, 0);
  await expect
    .poll(async () => (await box(directory)).width)
    .toBeCloseTo(before.directory.width + 60, 0);
  await drag(page, page.getByRole('separator', { name: '调整顶部区域高度' }), 0, 60);
  await expect.poll(async () => (await box(top)).height).toBeCloseTo(before.top.height + 60, 0);
  const leftBefore = await box(panes.nth(0));
  const rightBefore = await box(panes.nth(1));
  await drag(page, page.getByRole('separator', { name: '调整预期和实际结果宽度' }), 90, 0);
  await expect
    .poll(async () => (await box(panes.nth(0))).width)
    .toBeCloseTo(leftBefore.width + 90, 0);
  await expect
    .poll(async () => (await box(panes.nth(1))).width)
    .toBeCloseTo(rightBefore.width - 90, 0);

  await details.locator('button[aria-expanded="false"]').click();
  const detailsBefore = await box(details);
  await drag(page, page.getByRole('separator', { name: '调整断言区域高度' }), 0, -40);
  await expect
    .poll(async () => (await box(details)).height)
    .toBeCloseTo(detailsBefore.height + 40, 0);
  const resized = {
    directory: await box(directory),
    top: await box(top),
    left: await box(panes.nth(0)),
    right: await box(panes.nth(1)),
    details: await box(details),
  };

  const compareRect = await box(compare);
  const separatorRect = await box(page.getByRole('separator', { name: '调整预期和实际结果宽度' }));
  await drag(
    page,
    page.getByRole('separator', { name: '调整预期和实际结果宽度' }),
    compareRect.x + 8 - separatorRect.x,
    0,
  );
  await expect.poll(async () => (await box(panes.nth(0))).width).toBeCloseTo(280, 0);
  const leftMinimum = { left: await box(panes.nth(0)), right: await box(panes.nth(1)) };
  await drag(
    page,
    page.getByRole('separator', { name: '调整预期和实际结果宽度' }),
    compareRect.width,
    0,
  );
  await expect.poll(async () => (await box(panes.nth(1))).width).toBeCloseTo(280, 0);
  const rightMinimum = { left: await box(panes.nth(0)), right: await box(panes.nth(1)) };
  await expectNoHorizontalOverflow(compare);
  await drag(page, page.getByRole('separator', { name: '调整顶部区域高度' }), 0, -600);
  await expect.poll(async () => (await box(top)).height).toBeCloseTo(150, 0);
  await drag(page, page.getByRole('separator', { name: '调整断言区域高度' }), 0, 600);
  await expect.poll(async () => (await box(details)).height).toBeCloseTo(120, 0);
  await drag(page, page.getByRole('separator', { name: '调整用例目录宽度' }), -600, 0);
  await expect.poll(async () => (await box(directory)).width).toBeCloseTo(260, 0);
  await expectNoHorizontalOverflow(workbench);
  const minimum = {
    directory: await box(directory),
    top: await box(top),
    left: await box(panes.nth(0)),
    right: await box(panes.nth(1)),
    details: await box(details),
  };
  evidence.dragGeometry = {
    before,
    resized,
    minimum,
    paneMinimum: 280,
    paneBoundaries: { leftMinimum, rightMinimum },
    topMinimum: 150,
    assertionMinimum: 120,
    directoryMinimum: 260,
    overflow: false,
  };

  const compareExpanded = await box(page.locator('.test-center-compare-card'));
  await details.locator('button[aria-expanded="true"]').click();
  await expect(page.getByRole('separator', { name: '调整断言区域高度' })).toHaveCount(0);
  await expect.poll(async () => (await box(details)).height).toBeLessThan(60);
  await expect
    .poll(async () => (await box(page.locator('.test-center-compare-card'))).height)
    .toBeGreaterThan(compareExpanded.height);
  await details.locator('button[aria-expanded="false"]').click();
  await expect.poll(async () => (await box(details)).height).toBeCloseTo(120, 0);
  evidence.fold = {
    collapsedHeaderOnly: true,
    releasedSpaceToCompare: true,
    retainedExpandedHeight: 120,
  };
  await drag(page, page.getByRole('separator', { name: '调整顶部区域高度' }), 0, 1000);
  await expect
    .poll(async () => (await box(page.locator('.test-center-compare-card'))).height)
    .toBeGreaterThanOrEqual(180);
  await expect
    .poll(() =>
      page
        .locator('.test-center-detail-grid')
        .evaluate((element) => element.scrollHeight - element.clientHeight),
    )
    .toBeLessThanOrEqual(1);
  const expandedMaximum = {
    top: await box(top),
    compare: await box(page.locator('.test-center-compare-card')),
    details: await box(details),
  };
  await details.locator('button[aria-expanded="true"]').click();
  await drag(page, page.getByRole('separator', { name: '调整顶部区域高度' }), 0, 1000);
  await expect
    .poll(() =>
      page
        .locator('.test-center-detail-grid')
        .evaluate((element) => element.scrollHeight - element.clientHeight),
    )
    .toBeLessThanOrEqual(1);
  evidence.maximum = {
    expandedMaximum,
    collapsedMaximum: {
      top: await box(top),
      compare: await box(page.locator('.test-center-compare-card')),
      details: await box(details),
    },
    verticalOverflow: false,
  };
});

test('switching Chinese and English preserves the selected case, draft, and real Monaco instances', async ({
  page,
}) => {
  await page.locator('.test-center-case-item').filter({ hasText: 'Secondary query' }).click();
  const name = page.locator('.test-center-editor-toolbar input').first();
  await name.fill('Unsaved authored name');
  const draft = '{\n  "page": 2,\n  "filter": "unsaved raw content"\n}';
  await page.evaluate((value) => window.testCenterE2E.editInput(value), draft);
  const baseline = await page.evaluate(() => window.testCenterE2E.capture());
  await page.locator('.test-center-assertion-card button[aria-expanded="false"]').click();
  const expanded = await box(page.locator('.test-center-assertion-card'));
  await page.getByRole('button', { name: '语言', exact: true }).click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Language', exact: true })).toBeVisible();
  await expect(
    page.getByRole('separator', { name: 'Resize expected and actual result panes' }),
  ).toBeVisible();
  await expect(name).toHaveValue('Unsaved authored name');
  const english = await page.evaluate(() => window.testCenterE2E.snapshot());
  expect(english).toEqual({
    ...baseline,
    sameEditor: true,
    sameModel: true,
    sameSelectedCase: true,
  });
  expect(english.value).toBe(draft);
  expect(english.selectedCase).toBe('fixture-case-2');
  expect(english.savedNames).toEqual(['Inventory query', 'Secondary query']);
  expect(english.mounts).toBe(1);
  expect(english.executions).toBe(0);
  expect((await box(page.locator('.test-center-assertion-card'))).height).toBeCloseTo(
    expanded.height,
    0,
  );
  await page.screenshot({ path: screenshotPath, type: 'jpeg', quality: 85 });
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await page.getByRole('button', { name: '简体中文', exact: true }).click();
  await expect(page.getByRole('button', { name: '语言', exact: true })).toBeVisible();
  await expect(name).toHaveValue('Unsaved authored name');
  expect(await page.evaluate(() => window.testCenterE2E.snapshot())).toEqual(english);
  evidence.locale = {
    baseline,
    english,
    chinese: english,
    preservedDraftName: true,
    sameMonacoEditorAndModel: true,
    requestsAndWritesUnchanged: true,
    businessNetworkRequests: 0,
  };
  evidence.screenshot = 'test-center-repaired.jpg';
});

test('narrow layouts stack JSON panels without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await expect(page.locator('.test-center-layout-resizer').first()).toBeHidden();
  const panes = page.locator('.test-center-io-compare .test-center-json-pane');
  const left = await box(panes.nth(0));
  const right = await box(panes.nth(1));
  expect(right.y).toBeGreaterThanOrEqual(left.y + left.height - 1);
  expect(left.width).toBeGreaterThan(280);
  expect(right.width).toBeGreaterThan(280);
  await expectNoHorizontalOverflow(page.locator('.test-center-workbench'));
  evidence.narrow = { viewportWidth: 800, left, right, stacked: true, horizontalOverflow: false };
});
