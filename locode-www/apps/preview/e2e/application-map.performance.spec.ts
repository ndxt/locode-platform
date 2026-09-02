import { expect, test, type Locator, type Page } from '@playwright/test';

const enabled = process.env.APPLICATION_MAP_PERF === '1';
const fixtureStorageKey = 'shenbi:e2e:application-map-server';
const viewportFrameBudget = 33;
const maximumRenderedNodes = 500;
const maximumRenderedSvgEdges = 10;

interface DomCounts {
  edges: number;
  nodes: number;
}

interface FlowViewport {
  x: number;
  y: number;
  zoom: number;
}

interface FramePerformanceSample {
  duration: number;
  frames: number[];
  longTaskSupported: boolean;
  longTasks: number[];
}

interface InteractionSample {
  dragDuration: number;
  dragFrames: number[];
  longTaskSupported: boolean;
  longTasks: number[];
  pointerMoves: number;
}

test.describe('Application Map browser performance', () => {
  test.skip(!enabled, 'Run pnpm test:e2e:application-map:performance to enable this suite.');
  test.describe.configure({ timeout: 180_000 });
  test.use({
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    viewport: { width: 1920, height: 1080 },
  });

  for (const scenario of [
    { nodes: 10_000, edges: 20_000, frameBudget: 24 },
    { nodes: 30_000, edges: 60_000, frameBudget: 33 },
  ]) {
    test(`${scenario.nodes}/${scenario.edges} 交互预算`, async ({ page }) => {
      await installPollutedFunctionalFixtureCache(page);
      await page.goto(`/application-map-e2e.html?nodes=${scenario.nodes}&edges=${scenario.edges}`, {
        timeout: 120_000,
        waitUntil: 'domcontentloaded',
      });
      await expect(
        page
          .getByText(
            `性能基准 · ${scenario.nodes.toLocaleString()} 节点 / ${scenario.edges.toLocaleString()} 连线`,
            { exact: true },
          )
          .first(),
      ).toBeVisible({ timeout: 120_000 });

      const fixture = page.locator('.application-map-e2e');
      await expect(fixture).toHaveAttribute('data-performance-node-count', String(scenario.nodes));
      await expect(fixture).toHaveAttribute('data-performance-edge-count', String(scenario.edges));
      const firstNode = page.locator('.react-flow__node[data-id="perf-node-0"]');
      await expect(firstNode).toBeVisible();
      await expect(page.locator('[data-application-map-static-edges="true"]')).toHaveCount(1);

      // Visible-element rendering and the Canvas2D edge layer keep DOM growth
      // tied to the viewport instead of the complete business graph.
      const initialDom = await readRenderedGraphDomCounts(page);
      expect(initialDom.nodes).toBeLessThan(maximumRenderedNodes);
      expect(initialDom.edges).toBeLessThan(maximumRenderedSvgEdges);

      const visibleSelectionIds = await page.locator('.react-flow__node').evaluateAll((nodes) =>
        nodes.slice(0, 8).flatMap((node) => {
          const id = (node as HTMLElement).dataset.id;
          return id ? [id] : [];
        }),
      );
      expect(visibleSelectionIds.length).toBeGreaterThanOrEqual(5);
      const selectionLatencies: number[] = [];
      for (const nodeId of visibleSelectionIds) {
        selectionLatencies.push(
          await measureSelectionLatency(
            page,
            page.locator(`.react-flow__node[data-id="${nodeId}"]`),
            nodeId,
          ),
        );
      }
      const selectionLatencyP95 = percentile(selectionLatencies, 0.95);
      expect(selectionLatencyP95).toBeLessThanOrEqual(50);

      const box = await firstNode.boundingBox();
      if (!box) throw new Error('Performance node has no bounding box');
      const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const finish = { x: start.x + 240, y: start.y + 120 };
      await page.mouse.move(start.x, start.y);
      await startInteractionSampler(page, 'perf-node-0');
      await page.mouse.down();
      // Playwright's `steps` sends trusted events as quickly as CDP accepts
      // them. A short paced loop guarantees that the RAF sample actually
      // overlaps sustained node dragging instead of measuring only idle time.
      const dragSteps = 36;
      for (let step = 1; step <= dragSteps; step += 1) {
        const progress = step / dragSteps;
        await page.mouse.move(
          start.x + (finish.x - start.x) * progress,
          start.y + (finish.y - start.y) * progress,
        );
        await page.waitForTimeout(4);
      }
      await page.mouse.up();
      await page.waitForTimeout(120);
      const sample = await stopInteractionSampler(page);
      const movedBox = await firstNode.boundingBox();
      if (!movedBox) throw new Error('Dragged performance node is no longer visible');
      const dragFrameP95 = percentile(sample.dragFrames, 0.95);
      const longestLongTask = Math.max(0, ...sample.longTasks);

      await firstNode.locator('[data-feature-id="perf-feature-0"]').click();
      const implementationToggle = page.getByTitle('展开当前功能点的实现依赖');
      const visibleApiNode = page.locator('[data-transient-implementation-resource="perf-api-0"]');
      await expect(implementationToggle).not.toHaveClass(/is-active/);
      await expect(visibleApiNode).toHaveCount(0);

      await startFramePerformanceSampler(page);
      await markFramePerformanceStart(page);
      await implementationToggle.click();
      await expect(implementationToggle).toHaveClass(/is-active/);
      await expect(visibleApiNode).toBeVisible();
      await markFramePerformanceEnd(page);
      await page.waitForTimeout(120);
      const apiExpandSample = await stopFramePerformanceSampler(page);
      const apiExpandDom = await readRenderedGraphDomCounts(page);

      await startFramePerformanceSampler(page);
      await markFramePerformanceStart(page);
      await implementationToggle.click();
      await expect(implementationToggle).not.toHaveClass(/is-active/);
      await expect(visibleApiNode).toHaveCount(0);
      await markFramePerformanceEnd(page);
      await page.waitForTimeout(120);
      const apiCollapseSample = await stopFramePerformanceSampler(page);
      const apiCollapseDom = await readRenderedGraphDomCounts(page);

      const panPoint = await findEmptyViewportPoint(page, { right: 280, bottom: 180 });
      await page.mouse.move(panPoint.x, panPoint.y);
      const panViewportBefore = await readReactFlowViewport(page);
      await startFramePerformanceSampler(page);
      await markFramePerformanceStart(page);
      await page.mouse.down({ button: 'middle' });
      const panSteps = 30;
      const panDelta = { x: 220, y: 120 };
      for (let step = 1; step <= panSteps; step += 1) {
        const progress = step / panSteps;
        await page.mouse.move(
          panPoint.x + panDelta.x * progress,
          panPoint.y + panDelta.y * progress,
        );
        await page.waitForTimeout(4);
      }
      await page.mouse.up({ button: 'middle' });
      await markFramePerformanceEnd(page);
      await page.waitForTimeout(120);
      const panSample = await stopFramePerformanceSampler(page);
      const panViewportAfter = await readReactFlowViewport(page);
      const panDom = await readRenderedGraphDomCounts(page);
      const panFrameP95 = percentile(panSample.frames, 0.95);

      const zoomPoint = await findEmptyViewportPoint(page, { right: 80, bottom: 80 });
      await page.mouse.move(zoomPoint.x, zoomPoint.y);
      const zoomViewportBefore = await readReactFlowViewport(page);
      await startFramePerformanceSampler(page);
      await markFramePerformanceStart(page);
      const wheelSteps = 18;
      for (let step = 0; step < wheelSteps; step += 1) {
        await page.mouse.wheel(0, -30);
        await page.waitForTimeout(6);
      }
      await markFramePerformanceEnd(page);
      await page.waitForTimeout(120);
      const zoomSample = await stopFramePerformanceSampler(page);
      const zoomViewportAfter = await readReactFlowViewport(page);
      const zoomDom = await readRenderedGraphDomCounts(page);
      const zoomFrameP95 = percentile(zoomSample.frames, 0.95);

      const metrics = {
        ...scenario,
        selectionLatencies,
        selectionLatencyP95,
        dragDuration: sample.dragDuration,
        dragFrameCount: sample.dragFrames.length,
        dragFrameP95,
        longestLongTask,
        movement: { x: movedBox.x - box.x, y: movedBox.y - box.y },
        pointerMoves: sample.pointerMoves,
        initialDom,
        apiCollapse: {
          duration: apiCollapseSample.duration,
          frameCount: apiCollapseSample.frames.length,
          frameP95:
            apiCollapseSample.frames.length > 0 ? percentile(apiCollapseSample.frames, 0.95) : null,
          longestLongTask: Math.max(0, ...apiCollapseSample.longTasks),
          dom: apiCollapseDom,
        },
        apiExpand: {
          duration: apiExpandSample.duration,
          frameCount: apiExpandSample.frames.length,
          frameP95:
            apiExpandSample.frames.length > 0 ? percentile(apiExpandSample.frames, 0.95) : null,
          longestLongTask: Math.max(0, ...apiExpandSample.longTasks),
          dom: apiExpandDom,
        },
        pan: {
          duration: panSample.duration,
          frameCount: panSample.frames.length,
          frameP95: panFrameP95,
          longestLongTask: Math.max(0, ...panSample.longTasks),
          viewportDelta: {
            x: panViewportAfter.x - panViewportBefore.x,
            y: panViewportAfter.y - panViewportBefore.y,
          },
          dom: panDom,
        },
        zoom: {
          duration: zoomSample.duration,
          frameCount: zoomSample.frames.length,
          frameP95: zoomFrameP95,
          longestLongTask: Math.max(0, ...zoomSample.longTasks),
          zoomDelta: zoomViewportAfter.zoom - zoomViewportBefore.zoom,
          dom: zoomDom,
        },
      };

      // Attach before enforcing budgets so a failed benchmark still leaves an
      // inspectable measurement record in the Playwright report.
      await test.info().attach('application-map-performance.json', {
        body: Buffer.from(JSON.stringify(metrics, null, 2)),
        contentType: 'application/json',
      });
      console.info(`[application-map-performance] ${JSON.stringify(metrics)}`);

      expect(sample.longTaskSupported).toBe(true);
      expect(sample.pointerMoves).toBeGreaterThanOrEqual(dragSteps);
      expect(sample.dragDuration).toBeGreaterThanOrEqual(100);
      expect(sample.dragFrames.length).toBeGreaterThanOrEqual(5);
      expect(movedBox.x - box.x).toBeGreaterThan(160);
      expect(movedBox.y - box.y).toBeGreaterThan(70);
      expect(dragFrameP95).toBeLessThanOrEqual(scenario.frameBudget);
      expect(sample.longTasks.filter((duration) => duration > 100)).toEqual([]);

      expect(apiCollapseSample.longTaskSupported).toBe(true);
      expect(apiCollapseSample.longTasks.filter((duration) => duration > 100)).toEqual([]);
      expect(apiCollapseDom.nodes).toBeLessThanOrEqual(initialDom.nodes);
      expect(apiCollapseDom.nodes).toBeLessThan(maximumRenderedNodes);
      expect(apiCollapseDom.edges).toBeLessThan(maximumRenderedSvgEdges);

      expect(apiExpandSample.longTaskSupported).toBe(true);
      expect(apiExpandSample.longTasks.filter((duration) => duration > 100)).toEqual([]);
      expect(apiExpandDom.nodes).toBeGreaterThan(apiCollapseDom.nodes);
      expect(apiExpandDom.nodes).toBeLessThan(maximumRenderedNodes);
      expect(apiExpandDom.edges).toBeLessThan(maximumRenderedSvgEdges);

      expect(panSample.longTaskSupported).toBe(true);
      expect(panSample.duration).toBeGreaterThanOrEqual(100);
      expect(panSample.frames.length).toBeGreaterThanOrEqual(5);
      expect(Math.abs(panViewportAfter.x - panViewportBefore.x)).toBeGreaterThan(160);
      expect(Math.abs(panViewportAfter.y - panViewportBefore.y)).toBeGreaterThan(70);
      expect(panFrameP95).toBeLessThanOrEqual(viewportFrameBudget);
      expect(panSample.longTasks.filter((duration) => duration > 100)).toEqual([]);
      expect(panDom.nodes).toBeLessThan(maximumRenderedNodes);
      expect(panDom.edges).toBeLessThan(maximumRenderedSvgEdges);

      expect(zoomSample.longTaskSupported).toBe(true);
      expect(zoomSample.duration).toBeGreaterThanOrEqual(100);
      expect(zoomSample.frames.length).toBeGreaterThanOrEqual(5);
      expect(Math.abs(zoomViewportAfter.zoom - zoomViewportBefore.zoom)).toBeGreaterThan(0.15);
      expect(zoomFrameP95).toBeLessThanOrEqual(viewportFrameBudget);
      expect(zoomSample.longTasks.filter((duration) => duration > 100)).toEqual([]);
      expect(zoomDom.nodes).toBeLessThan(maximumRenderedNodes);
      expect(zoomDom.edges).toBeLessThan(maximumRenderedSvgEdges);
    });
  }
});

async function installPollutedFunctionalFixtureCache(page: Page): Promise<void> {
  await page.addInitScript(
    ({ storageKey }) => {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          schemaVersion: 1,
          revision: 999,
          draft: {
            id: 'polluted_application_map',
            applicationId: 'application-map-e2e',
            name: '不应加载的普通 E2E 缓存',
            layoutDirection: 'horizontal',
            viewport: { x: 0, y: 0, zoom: 1 },
            showApiNodes: false,
            nodes: [],
            edges: [],
            ignoredSourceKeys: [],
            diagnostics: [],
            unlinkedResources: [],
          },
        }),
      );
    },
    { storageKey: fixtureStorageKey },
  );
}

async function readRenderedGraphDomCounts(page: Page): Promise<DomCounts> {
  const [nodes, edges] = await Promise.all([
    page.locator('.react-flow__node').count(),
    page.locator('.react-flow__edge').count(),
  ]);
  return { edges, nodes };
}

async function readReactFlowViewport(page: Page): Promise<FlowViewport> {
  return page.evaluate(() => {
    const viewport = document.querySelector<HTMLElement>('.react-flow__viewport');
    if (!viewport) throw new Error('React Flow viewport was not found');
    const transform = window.getComputedStyle(viewport).transform;
    const matrix = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
    return { x: matrix.e, y: matrix.f, zoom: matrix.a };
  });
}

async function findEmptyViewportPoint(
  page: Page,
  trailingMargin: { bottom: number; right: number },
): Promise<{ x: number; y: number }> {
  return page.evaluate(({ bottom, right }) => {
    const pane = document.querySelector<HTMLElement>('.application-map-stage .react-flow__pane');
    const stage = document.querySelector<HTMLElement>('.application-map-stage');
    if (!pane || !stage) throw new Error('Application Map viewport was not found');
    const rect = pane.getBoundingClientRect();
    const minX = rect.left + 56;
    const minY = rect.top + 56;
    const maxX = rect.right - right;
    const maxY = rect.bottom - bottom;
    const blockers = [
      '.react-flow__node',
      '.react-flow__controls',
      '.react-flow__handle',
      '.canvas-tool-rail',
      '.canvas-zoom-hud',
      'button',
      'input',
    ].join(',');
    for (let y = minY; y <= maxY; y += 32) {
      for (let x = minX; x <= maxX; x += 32) {
        const element = document.elementFromPoint(x, y);
        if (!element || !stage.contains(element) || element.closest(blockers)) continue;
        return { x, y };
      }
    }
    throw new Error('Could not find an unobstructed point in the React Flow viewport');
  }, trailingMargin);
}

async function startFramePerformanceSampler(page: Page): Promise<void> {
  await page.evaluate(() => {
    type FrameSample = { duration: number; timestamp: number };
    type LongTaskSample = { duration: number; startTime: number };
    type FramePerfState = {
      active: boolean;
      cleanup: () => void;
      endedAt?: number;
      frames: FrameSample[];
      lastFrameTimestamp: number;
      longTaskObserver?: PerformanceObserver;
      longTaskSupported: boolean;
      longTasks: LongTaskSample[];
      rafId?: number;
      startedAt?: number;
    };
    const browserWindow = window as typeof window & {
      __applicationMapFramePerf?: FramePerfState;
    };
    browserWindow.__applicationMapFramePerf?.cleanup();

    const state = {
      active: true,
      frames: [],
      lastFrameTimestamp: 0,
      longTaskSupported:
        typeof PerformanceObserver !== 'undefined' &&
        PerformanceObserver.supportedEntryTypes.includes('longtask'),
      longTasks: [],
    } as unknown as FramePerfState;
    const collectLongTasks = (entries: PerformanceEntry[]) => {
      state.longTasks.push(
        ...entries.map((entry) => ({ duration: entry.duration, startTime: entry.startTime })),
      );
    };
    const sampleFrame = (timestamp: number) => {
      if (!state.active) return;
      if (state.lastFrameTimestamp > 0) {
        state.frames.push({ duration: timestamp - state.lastFrameTimestamp, timestamp });
      }
      state.lastFrameTimestamp = timestamp;
      state.rafId = requestAnimationFrame(sampleFrame);
    };
    if (state.longTaskSupported) {
      state.longTaskObserver = new PerformanceObserver((list) => {
        collectLongTasks(list.getEntries());
      });
      state.longTaskObserver.observe({ entryTypes: ['longtask'] });
    }
    state.rafId = requestAnimationFrame(sampleFrame);
    state.cleanup = () => {
      if (!state.active) return;
      state.active = false;
      if (state.rafId !== undefined) cancelAnimationFrame(state.rafId);
      if (state.longTaskObserver) {
        collectLongTasks(state.longTaskObserver.takeRecords());
        state.longTaskObserver.disconnect();
      }
    };
    browserWindow.__applicationMapFramePerf = state;
  });

  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

async function markFramePerformanceStart(page: Page): Promise<void> {
  await page.evaluate(() => {
    const state = (
      window as typeof window & {
        __applicationMapFramePerf?: {
          endedAt?: number;
          frames: unknown[];
          lastFrameTimestamp: number;
          longTaskObserver?: PerformanceObserver;
          longTasks: unknown[];
          startedAt?: number;
        };
      }
    ).__applicationMapFramePerf;
    if (!state) throw new Error('Frame performance sampler was not started');
    state.longTaskObserver?.takeRecords();
    state.frames = [];
    state.longTasks = [];
    state.lastFrameTimestamp = 0;
    state.endedAt = undefined;
    state.startedAt = performance.now();
  });
}

async function markFramePerformanceEnd(page: Page): Promise<void> {
  await page.evaluate(() => {
    const state = (
      window as typeof window & {
        __applicationMapFramePerf?: { endedAt?: number };
      }
    ).__applicationMapFramePerf;
    if (!state) throw new Error('Frame performance sampler was not started');
    state.endedAt = performance.now();
  });
}

async function stopFramePerformanceSampler(page: Page): Promise<FramePerformanceSample> {
  return page.evaluate(() => {
    type FramePerfState = {
      cleanup: () => void;
      endedAt?: number;
      frames: Array<{ duration: number; timestamp: number }>;
      longTaskSupported: boolean;
      longTasks: Array<{ duration: number; startTime: number }>;
      startedAt?: number;
    };
    const browserWindow = window as typeof window & {
      __applicationMapFramePerf?: FramePerfState;
    };
    const state = browserWindow.__applicationMapFramePerf;
    if (!state) throw new Error('Frame performance sampler was not started');
    const sampleStoppedAt = performance.now();
    state.cleanup();
    delete browserWindow.__applicationMapFramePerf;
    if (state.startedAt === undefined || state.endedAt === undefined) {
      throw new Error('Frame performance sample was not bounded by start/end marks');
    }
    const frames = state.frames
      .filter(({ duration, timestamp }) => {
        const frameStartedAt = timestamp - duration;
        return frameStartedAt <= state.endedAt! && timestamp >= state.startedAt!;
      })
      .map(({ duration }) => duration);
    const longTasks = state.longTasks
      .filter(
        ({ duration, startTime }) =>
          startTime <= sampleStoppedAt && startTime + duration >= state.startedAt!,
      )
      .map(({ duration }) => duration);
    return {
      duration: state.endedAt - state.startedAt,
      frames,
      longTaskSupported: state.longTaskSupported,
      longTasks,
    };
  });
}

async function measureSelectionLatency(page: Page, node: Locator, nodeId: string): Promise<number> {
  await page.evaluate((id) => {
    const wrapper = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`);
    const renderedNode = wrapper?.querySelector<HTMLElement>('.application-map-node');
    if (!wrapper || !renderedNode) throw new Error(`Missing rendered node ${id}`);
    if (renderedNode.classList.contains('application-map-node--selected')) {
      throw new Error(`Node ${id} was selected before the selection probe started`);
    }

    const probe: {
      latency?: number;
      observer: MutationObserver;
      startedAt?: number;
    } = {
      observer: new MutationObserver(() => {
        if (
          probe.startedAt === undefined ||
          !renderedNode.classList.contains('application-map-node--selected')
        ) {
          return;
        }
        probe.latency = performance.now() - probe.startedAt;
        probe.observer.disconnect();
      }),
    };
    wrapper.addEventListener(
      'click',
      () => {
        probe.startedAt = performance.now();
      },
      { capture: true, once: true },
    );
    probe.observer.observe(renderedNode, { attributes: true, attributeFilter: ['class'] });
    (
      window as typeof window & {
        __applicationMapSelectionProbe?: typeof probe;
      }
    ).__applicationMapSelectionProbe = probe;
  }, nodeId);

  // Locator.click drives a trusted browser pointer sequence. The timer starts
  // in a capture listener, so Playwright actionability checks are not counted.
  await node.click();
  await page.waitForFunction(
    () =>
      Number.isFinite(
        (
          window as typeof window & {
            __applicationMapSelectionProbe?: { latency?: number };
          }
        ).__applicationMapSelectionProbe?.latency,
      ),
    undefined,
    { timeout: 2_000 },
  );
  return page.evaluate(() => {
    const browserWindow = window as typeof window & {
      __applicationMapSelectionProbe?: { latency?: number; observer: MutationObserver };
    };
    const probe = browserWindow.__applicationMapSelectionProbe;
    probe?.observer.disconnect();
    delete browserWindow.__applicationMapSelectionProbe;
    if (probe?.latency === undefined) throw new Error('Selection latency was not recorded');
    return probe.latency;
  });
}

async function startInteractionSampler(page: Page, nodeId: string): Promise<void> {
  await page.evaluate((expectedNodeId) => {
    type FrameSample = { duration: number; timestamp: number };
    type LongTaskSample = { duration: number; startTime: number };
    type PerfState = {
      active: boolean;
      cleanup: () => void;
      dragNodeId?: string;
      frames: FrameSample[];
      lastFrameTimestamp: number;
      longTaskObserver?: PerformanceObserver;
      longTaskSupported: boolean;
      longTasks: LongTaskSample[];
      pointerDownAt?: number;
      pointerMoves: number;
      pointerUpAt?: number;
      rafId?: number;
    };

    const previous = (window as typeof window & { __applicationMapPerf?: PerfState })
      .__applicationMapPerf;
    previous?.cleanup();

    const state = {
      active: true,
      frames: [],
      lastFrameTimestamp: 0,
      longTaskSupported:
        typeof PerformanceObserver !== 'undefined' &&
        PerformanceObserver.supportedEntryTypes.includes('longtask'),
      longTasks: [],
      pointerMoves: 0,
    } as unknown as PerfState;

    const sampleFrame = (timestamp: number) => {
      if (!state.active) return;
      if (state.lastFrameTimestamp > 0) {
        state.frames.push({
          duration: timestamp - state.lastFrameTimestamp,
          timestamp,
        });
      }
      state.lastFrameTimestamp = timestamp;
      state.rafId = requestAnimationFrame(sampleFrame);
    };
    const handlePointerDown = (event: PointerEvent) => {
      const wrapper = (event.target as Element | null)?.closest<HTMLElement>('.react-flow__node');
      state.dragNodeId = wrapper?.dataset.id;
      if (state.dragNodeId === expectedNodeId) state.pointerDownAt = performance.now();
    };
    const handlePointerMove = () => {
      if (state.pointerDownAt !== undefined && state.pointerUpAt === undefined) {
        state.pointerMoves += 1;
      }
    };
    const handlePointerUp = () => {
      if (state.pointerDownAt !== undefined) state.pointerUpAt = performance.now();
    };
    const collectLongTasks = (entries: PerformanceEntry[]) => {
      state.longTasks.push(
        ...entries.map((entry) => ({ duration: entry.duration, startTime: entry.startTime })),
      );
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('pointermove', handlePointerMove, true);
    document.addEventListener('pointerup', handlePointerUp, true);
    if (state.longTaskSupported) {
      state.longTaskObserver = new PerformanceObserver((list) => {
        collectLongTasks(list.getEntries());
      });
      state.longTaskObserver.observe({ entryTypes: ['longtask'] });
    }
    state.rafId = requestAnimationFrame(sampleFrame);
    state.cleanup = () => {
      if (!state.active) return;
      state.active = false;
      if (state.rafId !== undefined) cancelAnimationFrame(state.rafId);
      if (state.longTaskObserver) {
        collectLongTasks(state.longTaskObserver.takeRecords());
        state.longTaskObserver.disconnect();
      }
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('pointermove', handlePointerMove, true);
      document.removeEventListener('pointerup', handlePointerUp, true);
    };
    (window as typeof window & { __applicationMapPerf?: PerfState }).__applicationMapPerf = state;
  }, nodeId);

  // Let RAF and PerformanceObserver become active before the pointer goes down.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

async function stopInteractionSampler(page: Page): Promise<InteractionSample> {
  return page.evaluate(() => {
    type PerfState = {
      cleanup: () => void;
      dragNodeId?: string;
      frames: Array<{ duration: number; timestamp: number }>;
      longTaskSupported: boolean;
      longTasks: Array<{ duration: number; startTime: number }>;
      pointerDownAt?: number;
      pointerMoves: number;
      pointerUpAt?: number;
    };
    const browserWindow = window as typeof window & { __applicationMapPerf?: PerfState };
    const state = browserWindow.__applicationMapPerf;
    if (!state) throw new Error('Performance sampler was not started');
    const sampleStoppedAt = performance.now();
    state.cleanup();
    delete browserWindow.__applicationMapPerf;
    if (state.dragNodeId !== 'perf-node-0') {
      throw new Error(`Expected to drag perf-node-0, received ${state.dragNodeId ?? 'none'}`);
    }
    if (state.pointerDownAt === undefined || state.pointerUpAt === undefined) {
      throw new Error('The sampler did not observe a complete pointer drag');
    }

    const dragFrames = state.frames
      .filter(({ duration, timestamp }) => {
        const frameStartedAt = timestamp - duration;
        return frameStartedAt <= state.pointerUpAt! && timestamp >= state.pointerDownAt!;
      })
      .map(({ duration }) => duration);
    return {
      dragDuration: state.pointerUpAt - state.pointerDownAt,
      dragFrames,
      longTaskSupported: state.longTaskSupported,
      longTasks: state.longTasks
        .filter(
          ({ duration, startTime }) =>
            startTime <= sampleStoppedAt && startTime + duration >= state.pointerDownAt!,
        )
        .map(({ duration }) => duration),
      pointerMoves: state.pointerMoves,
    };
  });
}

function percentile(values: number[], quantile: number): number {
  if (values.length === 0) return Number.POSITIVE_INFINITY;
  const sorted = [...values].sort((left, right) => left - right);
  const rank = Math.max(1, Math.ceil(sorted.length * quantile));
  return sorted[Math.min(sorted.length - 1, rank - 1)]!;
}
