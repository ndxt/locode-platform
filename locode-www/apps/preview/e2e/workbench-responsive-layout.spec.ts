import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const readStyles = (path: string) =>
  readFileSync(new URL(`../../../packages/${path}`, import.meta.url), 'utf8');
const styles = [
  readStyles('editor-ui/src/styles/editor-ui.css'),
  readStyles('editor-plugins/admin/src/styles/admin-view.css'),
  readStyles('editor-plugins/app-settings/src/style.css'),
  readStyles('editor-plugins/issues/src/styles.css'),
  readStyles('editor-plugins/test-center/src/styles/test-center.css'),
  readStyles('editor-plugins/runtime-monitor/src/runtime-log-views.css'),
].join('\n');

// Exercise the production styles in Chromium, including cross-plugin overrides.
async function renderLayout(page: Page, body: string, hostWidth = '100%') {
  await page.setContent(`<!doctype html><html><head><style>
    ${styles}
    * { box-sizing: border-box; }
    html, body { margin: 0; height: 100%; }
    body { padding: 10px; }
    .layout-host { display: flex; flex-direction: column; width: ${hostWidth}; height: 500px; }
  </style></head><body><div class="layout-host">${body}</div></body></html>`);
}

const splitWidths = `--resizable-split-left-width:320px;
  --resizable-split-right-width:560px;
  --resizable-split-left-min:260px;
  --resizable-split-right-min:560px;`;

function settingsLayout() {
  const members = Array.from(
    { length: 24 },
    (_, index) => `<div class="settings-members-pane__item">
      <div class="settings-members-pane__member">
        <div class="settings-members-pane__avatar" style="width:30px;height:30px">${index}</div>
        <div><div class="settings-members-pane__name">Member ${index}</div>
          <div class="settings-members-pane__description">Project developer</div></div>
      </div><button>Remove</button>
    </div>`,
  ).join('');
  return `<div class="resizable-split-pane settings-workbench" style="${splitWidths}">
    <aside class="settings-members-pane">
      <header class="settings-members-pane__header"><h2>Project members</h2></header>
      <div class="settings-members-pane__toolbar"><button>Add member</button></div>
      <div class="settings-members-pane__list">${members}</div>
    </aside>
    <div class="resizable-split-pane__resizer" role="separator"></div>
    <div class="settings-basic-form">
      <header class="settings-basic-form__header"><h2>Application settings</h2>
        <div class="settings-basic-form__header-actions">
          <button class="settings-save-button">Save settings</button>
        </div>
      </header>
      <div style="height:500px">Configuration fields</div></div>
  </div>`;
}

async function panePositions(page: Page, first: string, second: string) {
  const [left, right] = await Promise.all([
    page.locator(first).boundingBox(),
    page.locator(second).boundingBox(),
  ]);
  expect(left).not.toBeNull();
  expect(right).not.toBeNull();
  return { first: left!, second: right! };
}

test('settings stays horizontal at 640 and when only its available pane is narrow', async ({
  page,
}) => {
  for (const width of [1280, 1000, 640]) {
    await page.setViewportSize({ width, height: 720 });
    await renderLayout(page, settingsLayout());
    const positions = await panePositions(page, '.settings-members-pane', '.settings-basic-form');
    expect(positions.second.y).toBeCloseTo(positions.first.y, 1);
    expect(positions.second.x).toBeGreaterThan(positions.first.x);
    await expect(page.getByRole('separator')).toBeVisible();
    if (width === 640) {
      const settings = page.locator('.settings-workbench');
      const dimensions = await settings.evaluate((root) => ({
        width: root.clientWidth,
        contentWidth: root.scrollWidth,
        overflowX: getComputedStyle(root).overflowX,
        overflowY: getComputedStyle(root).overflowY,
      }));
      expect(dimensions.contentWidth).toBeGreaterThan(dimensions.width);
      expect(dimensions.overflowX).toBe('auto');
      expect(dimensions.overflowY).toBe('hidden');
      await settings.evaluate((root) => (root.scrollLeft = root.scrollWidth));
      const saveButton = page.getByRole('button', { name: 'Save settings' });
      await expect(saveButton).toBeInViewport({ ratio: 1 });
      const [settingsBounds, saveBounds] = await Promise.all([
        settings.boundingBox(),
        saveButton.boundingBox(),
      ]);
      expect(saveBounds!.x + saveBounds!.width).toBeLessThanOrEqual(
        settingsBounds!.x + settingsBounds!.width,
      );
      await saveButton.click();
    }
  }
  await page.setViewportSize({ width: 1000, height: 720 });
  await renderLayout(page, settingsLayout(), '500px');
  const positions = await panePositions(page, '.settings-members-pane', '.settings-basic-form');
  expect(positions.second.y).toBeCloseTo(positions.first.y, 1);
  await expect(page.getByRole('separator')).toBeVisible();
});

test('settings at 639 expands every member row and scrolls the complete page', async ({ page }) => {
  await page.setViewportSize({ width: 639, height: 720 });
  await renderLayout(page, settingsLayout());
  await expect(page.getByRole('separator')).toBeHidden();
  const positions = await panePositions(page, '.settings-members-pane', '.settings-basic-form');
  expect(positions.second.y).toBeGreaterThanOrEqual(positions.first.y + positions.first.height);
  const dimensions = await page.locator('.settings-workbench').evaluate((root) => {
    const members = root.querySelector('.settings-members-pane')!;
    const list = root.querySelector('.settings-members-pane__list')!;
    const lastMember = list.lastElementChild!;
    return {
      pageHeight: root.clientHeight,
      pageContentHeight: root.scrollHeight,
      membersHeight: members.clientHeight,
      membersContentHeight: members.scrollHeight,
      listHeight: list.clientHeight,
      listContentHeight: list.scrollHeight,
      lastMemberBottom: lastMember.getBoundingClientRect().bottom,
      membersBottom: members.getBoundingClientRect().bottom,
    };
  });
  expect(dimensions.pageContentHeight).toBeGreaterThan(dimensions.pageHeight);
  expect(dimensions.membersContentHeight).toBeLessThanOrEqual(dimensions.membersHeight);
  expect(dimensions.listContentHeight).toBeLessThanOrEqual(dimensions.listHeight);
  expect(dimensions.lastMemberBottom).toBeLessThanOrEqual(dimensions.membersBottom);
  const lastMember = page.getByText('Member 23', { exact: true });
  await lastMember.scrollIntoViewIfNeeded();
  await expect(lastMember).toBeInViewport();
  const settingsHeading = page.getByText('Application settings', { exact: true });
  await settingsHeading.scrollIntoViewIfNeeded();
  await expect(settingsHeading).toBeInViewport();
  expect(
    await page.locator('.settings-workbench').evaluate((root) => root.scrollTop),
  ).toBeGreaterThan(0);
});

function issueLayout(feedback = false) {
  return `<main class="issues-page issues-editor-page${feedback ? ' issues-editor-page--feedback' : ''}">
    <div class="issues-editor-grid">
      <section class="issues-editor-main">Issue body</section>
      <aside class="issues-editor-aside">Issue metadata</aside>
    </div>
  </main>`;
}

function testCenterLayout() {
  return `<main class="test-center-workbench">
    <section class="test-center-case-column">Cases</section>
    <div class="test-center-layout-resizer test-center-workbench-resizer" role="separator"></div>
    <section class="test-center-detail-column">Case details</section>
  </main>`;
}

test('issue and test-center main columns use the same strict viewport boundary', async ({
  page,
}) => {
  for (const width of [900, 640, 639]) {
    await page.setViewportSize({ width, height: 720 });
    await renderLayout(page, issueLayout());
    const issue = await panePositions(page, '.issues-editor-main', '.issues-editor-aside');
    if (width >= 640) {
      expect(issue.second.y).toBeCloseTo(issue.first.y, 1);
      expect(issue.second.x).toBeGreaterThan(issue.first.x);
    } else {
      expect(issue.second.y).toBeGreaterThanOrEqual(issue.first.y + issue.first.height);
    }
    await renderLayout(
      page,
      `<main class="issues-page"><div class="issues-detail__grid">
        <section class="issues-detail__main" style="height:100px">Issue description</section>
        <aside class="issues-detail__aside">Issue metadata</aside>
      </div></main>`,
    );
    const detail = await panePositions(page, '.issues-detail__main', '.issues-detail__aside');
    if (width >= 640) {
      expect(detail.second.y).toBeCloseTo(detail.first.y, 1);
      expect(detail.second.x).toBeGreaterThan(detail.first.x);
    } else {
      expect(detail.second.y).toBeGreaterThanOrEqual(detail.first.y + detail.first.height);
    }
    await renderLayout(page, testCenterLayout());
    const center = await panePositions(
      page,
      '.test-center-case-column',
      '.test-center-detail-column',
    );
    if (width >= 640) {
      expect(center.second.y).toBeCloseTo(center.first.y, 1);
      expect(center.second.x).toBeGreaterThan(center.first.x);
      await expect(page.getByRole('separator')).toBeVisible();
    } else {
      expect(center.second.y).toBeGreaterThanOrEqual(center.first.y + center.first.height);
      await expect(page.getByRole('separator')).toBeHidden();
    }
  }
});

test('runtime feedback keeps its existing 1000px editor layout boundary', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 720 });
  await renderLayout(page, issueLayout(true));
  const feedback = await panePositions(page, '.issues-editor-main', '.issues-editor-aside');
  expect(feedback.second.y).toBeGreaterThanOrEqual(feedback.first.y + feedback.first.height);
});

function logsLayout(file = false) {
  return `<section class="runtime-api-logs${file ? ' runtime-api-logs--file' : ''}">
    <div class="resizable-split-pane" style="${splitWidths}">
      <aside class="runtime-api-logs__history">History</aside>
      <div class="resizable-split-pane__resizer" role="separator"></div>
      <section class="runtime-api-logs__detail">Execution details</section>
    </div>
  </section>`;
}

test('full-page logs use viewport 640 while file logs retain their container rule', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 720 });
  await renderLayout(page, logsLayout(), '500px');
  const workbench = await panePositions(
    page,
    '.runtime-api-logs__history',
    '.runtime-api-logs__detail',
  );
  expect(workbench.second.y).toBeCloseTo(workbench.first.y, 1);
  await expect(page.getByRole('separator')).toBeVisible();
  await renderLayout(page, logsLayout(true), '500px');
  const file = await panePositions(page, '.runtime-api-logs__history', '.runtime-api-logs__detail');
  expect(file.second.y).toBeGreaterThanOrEqual(file.first.y + file.first.height);
  await expect(page.getByRole('separator')).toBeHidden();
  for (const width of [640, 639]) {
    await page.setViewportSize({ width, height: 720 });
    await renderLayout(page, logsLayout());
    const logs = await panePositions(
      page,
      '.runtime-api-logs__history',
      '.runtime-api-logs__detail',
    );
    if (width >= 640) {
      expect(logs.second.y).toBeCloseTo(logs.first.y, 1);
      await expect(page.getByRole('separator')).toBeVisible();
    } else {
      expect(logs.second.y).toBeGreaterThanOrEqual(logs.first.y + logs.first.height);
      await expect(page.getByRole('separator')).toBeHidden();
    }
  }
});
