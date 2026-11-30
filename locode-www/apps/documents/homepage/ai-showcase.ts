import {
  showcaseOrder,
  showcaseScenes,
  type ShowcaseCase,
  type ShowcaseEdge,
} from './ai-showcase-scenes';

const CYCLE_MS = 16_000;
const QUESTION_END = 1_900;
const RESPONSE_START = 2_200;
const CODE_START = 3_800;
const CODE_END = 11_800;
const SVG_NS = 'http://www.w3.org/2000/svg';

/** Authored local playback, using the Agent's question → output → artifact presentation.
 * No Agent request, project mutation or runtime evaluation of generated code occurs here.
 */
export function initAiShowcase(root: HTMLElement, reducedMotion: boolean) {
  const section = root.querySelector<HTMLElement>('[data-ai-showcase]');
  const frame = section?.querySelector<HTMLElement>('[data-ai-demo]');
  if (!section || !frame) return { syncScroll() {}, destroy() {} };
  const area = section;
  const demo = frame;
  const codeViewport = area.querySelector<HTMLElement>('[data-ai-code-viewport]')!;
  const codeElement = area.querySelector<HTMLElement>('[data-ai-code]')!;
  const graph = area.querySelector<SVGSVGElement>('[data-ai-graph]')!;
  const caseButtons = Array.from(area.querySelectorAll<HTMLButtonElement>('[data-ai-case]'));
  const modeButtons = Array.from(area.querySelectorAll<HTMLButtonElement>('[data-ai-mode]'));
  const stepButtons = Array.from(area.querySelectorAll<HTMLButtonElement>('[data-ai-step]'));
  const pageParts = Array.from(area.querySelectorAll<HTMLElement>('[data-ai-build]'));
  const cleanups: Array<() => void> = [];
  let currentCase: ShowcaseCase = 'page';
  let mode: 'agent' | 'mcp' = 'agent';
  let motionReduced = reducedMotion;
  let elapsed = reducedMotion ? CODE_END + 700 : 0;
  let playing = !reducedMotion;
  let inView = false;
  let raf = 0;
  let lastTime = 0;
  let lastPaint = 0;
  let lastBudget = -1;
  let lastLine = -1;
  let lastBuilt = -1;
  let lastStep = -1;
  let lastAnnounced = '';
  let graphNodes: SVGGElement[] = [];
  let graphEdges: SVGGElement[] = [];
  let tokens: Array<{ element: HTMLElement; text: string; start: number }> = [];
  let lines: Array<{ element: HTMLElement; start: number }> = [];
  const targets = new Map(
    Array.from(
      area.querySelectorAll<HTMLElement>(
        '[data-ai-question], [data-ai-response], [data-ai-source], [data-ai-context], [data-ai-file], [data-ai-language], [data-ai-canvas-title], [data-ai-preview-status], [data-ai-task-status], [data-ai-tool-status], [data-ai-line-count], [data-ai-stream-status], [data-ai-canvas-note], [data-ai-build-count], [data-ai-time], [data-ai-play-label], [data-ai-play-icon], [data-ai-announcement]',
      ),
    ).map((element) => [
      Array.from(element.attributes).find((attribute) => attribute.name.startsWith('data-ai-'))!
        .name,
      element,
    ]),
  );

  function text(key: string, value: string) {
    const element = targets.get('data-ai-' + key);
    if (element && element.textContent !== value) element.textContent = value;
  }
  function listen(element: EventTarget, event: string, handler: EventListener) {
    element.addEventListener(event, handler);
    cleanups.push(() => element.removeEventListener(event, handler));
  }
  function svg<T extends keyof SVGElementTagNameMap>(
    tag: T,
    attributes: Record<string, string | number>,
  ) {
    const element = document.createElementNS(SVG_NS, tag);
    Object.entries(attributes).forEach(([name, value]) =>
      element.setAttribute(name, String(value)),
    );
    return element;
  }

  function prepareCode() {
    tokens = [];
    lines = [];
    codeElement.replaceChildren();
    let offset = 0;
    showcaseScenes[currentCase].code.split('\n').forEach((line, index) => {
      const row = document.createElement('span');
      row.className = 'ai-code-line';
      const number = document.createElement('i');
      number.textContent = String(index + 1).padStart(2, '0');
      number.setAttribute('aria-hidden', 'true');
      row.append(number);
      lines.push({ element: row, start: offset });
      const matcher = /"(?:\\.|[^"\\])*"|\b\d+\b|\b(?:true|false|null)\b/g;
      let position = 0;
      function add(value: string, className: string, start: number) {
        if (!value) return;
        const token = document.createElement('span');
        token.className = className;
        row.append(token);
        tokens.push({ element: token, text: value, start: offset + start });
      }
      for (const match of line.matchAll(matcher)) {
        add(line.slice(position, match.index), 'ai-token-plain', position);
        const value = match[0];
        const isKey =
          value.startsWith('"') &&
          line
            .slice(match.index + value.length)
            .trimStart()
            .startsWith(':');
        add(
          value,
          isKey ? 'ai-token-key' : value.startsWith('"') ? 'ai-token-string' : 'ai-token-value',
          match.index,
        );
        position = match.index + value.length;
      }
      add(line.slice(position), 'ai-token-plain', position);
      codeElement.append(row);
      offset += line.length + 1;
    });
    lastBudget = -1;
    lastLine = -1;
    codeViewport.scrollTop = 0;
  }

  function prepareGraph() {
    graph.replaceChildren();
    graphNodes = [];
    graphEdges = [];
    const scene = showcaseScenes[currentCase];
    const edgeLayer = svg('g', { class: 'ai-graph-edges' });
    scene.edges.forEach((edge: ShowcaseEdge) => {
      const group = svg('g', { class: 'ai-graph-edge' });
      group.append(svg('path', { d: edge.path, class: 'ai-graph-wire', pathLength: 1 }));
      group.append(svg('path', { d: edge.path, class: 'ai-graph-signal' }));
      if (edge.label) {
        const label = svg('text', {
          x: edge.x!,
          y: edge.y!,
          class: 'ai-edge-label',
          'text-anchor': 'middle',
        });
        label.textContent = edge.label;
        group.append(label);
      }
      edgeLayer.append(group);
      graphEdges.push(group);
    });
    graph.append(edgeLayer);
    const half = currentCase === 'workflow' ? 80 : 95;
    const height = currentCase === 'workflow' ? 70 : 78;
    scene.nodes.forEach((node) => {
      const group = svg('g', {
        class: 'ai-graph-node',
        transform: 'translate(' + node.x + ' ' + node.y + ')',
      });
      group.style.setProperty('--node-color', node.color);
      group.append(
        svg('rect', {
          x: -half,
          y: -height / 2,
          width: half * 2,
          height,
          rx: 11,
          class: 'ai-node-body',
        }),
      );
      group.append(
        svg('rect', { x: -half + 12, y: -17, width: 30, height: 30, rx: 8, fill: node.color }),
      );
      const icon = svg('text', {
        x: -half + 27,
        y: 4,
        'text-anchor': 'middle',
        class: 'ai-node-icon',
      });
      icon.textContent = node.icon;
      const label = svg('text', { x: -half + 51, y: -3, class: 'ai-node-label' });
      label.textContent = node.label;
      const detail = svg('text', { x: -half + 51, y: 15, class: 'ai-node-detail' });
      detail.textContent = node.detail;
      group.append(icon, label, detail);
      [-half, half].forEach((cx) =>
        group.append(svg('circle', { cx, cy: 0, r: 4, class: 'ai-node-port' })),
      );
      graph.append(group);
      graphNodes.push(group);
    });
  }

  function prepareScene() {
    const scene = showcaseScenes[currentCase];
    demo.dataset.aiCaseActive = currentCase;
    text('file', scene.file);
    text('language', scene.language);
    text('canvas-title', scene.title);
    area.querySelector<HTMLElement>('[data-ai-page-scene]')!.hidden = currentCase !== 'page';
    graph.toggleAttribute('hidden', currentCase === 'page');
    caseButtons.forEach((button) => {
      const selected = button.dataset.aiCase === currentCase;
      button.setAttribute('aria-pressed', String(selected));
      button.classList.toggle('is-active', selected);
    });
    prepareCode();
    prepareGraph();
    lastBuilt = -1;
    lastStep = -1;
    lastAnnounced = '';
  }

  function render() {
    const scene = showcaseScenes[currentCase];
    const questionProgress = Math.min(1, elapsed / QUESTION_END);
    const responseProgress = Math.max(0, Math.min(1, (elapsed - RESPONSE_START) / 1_600));
    const outputProgress = Math.max(
      0,
      Math.min(1, (elapsed - CODE_START) / (CODE_END - CODE_START)),
    );
    const step = elapsed >= CODE_END ? 2 : elapsed >= CODE_START ? 1 : 0;
    const stepChanged = step !== lastStep;
    const phase =
      elapsed < RESPONSE_START
        ? 'question'
        : elapsed < CODE_START
          ? 'response'
          : step === 1
            ? 'streaming'
            : 'complete';
    demo.dataset.aiPhase = phase;
    demo.dataset.aiState = String(step);
    demo.dataset.aiPlaying = String(playing && inView && !document.hidden);
    area.querySelector('.ai-complete-stamp')!.setAttribute('aria-hidden', String(step !== 2));
    text('question', scene.question.slice(0, Math.floor(scene.question.length * questionProgress)));
    const response =
      mode === 'mcp' ? '通过 MCP 读取同一份应用上下文。' + scene.response : scene.response;
    text('response', response.slice(0, Math.floor(response.length * responseProgress)));
    text('source', mode === 'agent' ? 'ShenBi · 内置 Agent' : '外部 AI · 通过 MCP 连接');
    text(
      'context',
      mode === 'agent' ? '当前应用 · 工作区上下文已关联' : 'Codex / Claude Code / Cursor · MCP',
    );
    text('preview-status', step === 2 ? '画布预览' : step === 1 ? '同步搭建中' : '等待输出');
    text(
      'stream-status',
      phase === 'complete'
        ? 'OUTPUT COMPLETE'
        : phase === 'streaming'
          ? 'STREAMING'
          : phase === 'question'
            ? 'WAITING'
            : 'READING CONTEXT',
    );
    text(
      'task-status',
      step === 2
        ? scene.result
        : step === 1
          ? 'AI 正在输出结构，画布同步构建'
          : '输入需求，准备读取当前应用',
    );
    text(
      'tool-status',
      step === 2 ? '结构输出已呈现' : step === 1 ? '正在输出结构片段' : '等待生成',
    );
    text(
      'canvas-note',
      step === 2
        ? '生成结果可在设计器继续修改、验证与发布。'
        : step === 1
          ? '代码正在输出，组件与节点同步进入画布。'
          : '一句需求，连接同一份应用上下文。',
    );
    text('play-label', playing ? '暂停' : '播放');
    text('play-icon', playing ? 'Ⅱ' : '▶');
    const play = area.querySelector<HTMLButtonElement>('[data-ai-play]')!;
    play.setAttribute('aria-label', playing ? '暂停 AI 生成演示' : '播放 AI 生成演示');
    play.disabled = motionReduced;
    area.style.setProperty('--ai-progress', String(Math.min(1, elapsed / CYCLE_MS)));
    area.querySelector<HTMLElement>('[data-ai-progress]')!.style.transform =
      'scaleX(' + Math.min(1, elapsed / CYCLE_MS) + ')';
    text('time', '00:' + String(Math.floor(elapsed / 1000)).padStart(2, '0') + ' / 00:16');
    modeButtons.forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.aiMode === mode)),
    );
    if (stepChanged) {
      stepButtons.forEach((button, index) => {
        button.classList.toggle('is-active', index === step);
        button.setAttribute('aria-pressed', String(index === step));
      });
      lastStep = step;
    }
    const budget = Math.floor(scene.code.length * outputProgress);
    if (budget !== lastBudget) {
      tokens.forEach((token) => {
        const value = token.text.slice(0, Math.max(0, budget - token.start));
        if (token.element.textContent !== value) token.element.textContent = value;
      });
      let activeLine = 0;
      lines.forEach((line, index) => {
        line.element.hidden = line.start > budget;
        line.element.classList.toggle(
          'is-current',
          line.start <= budget && (lines[index + 1]?.start ?? Infinity) > budget,
        );
        if (line.start <= budget) activeLine = index;
      });
      if (activeLine !== lastLine) {
        codeViewport.scrollTop = codeElement.scrollHeight;
        lastLine = activeLine;
      }
      text('line-count', String(activeLine + 1).padStart(2, '0') + ' / ' + lines.length + ' LINES');
      lastBudget = budget;
    }

    const total = currentCase === 'page' ? pageParts.length : scene.nodes.length;
    const built = Math.min(total, Math.floor(outputProgress * (total + 0.8)));
    if (built !== lastBuilt || stepChanged) {
      demo.dataset.aiBuilt = String(built);
      area.querySelector<HTMLElement>('[data-ai-empty]')!.hidden = built > 0;
      pageParts.forEach((part, index) => {
        part.classList.toggle('is-built', index < built);
        part.classList.toggle('is-latest', index === built - 1 && step !== 2);
      });
      graphNodes.forEach((node, index) => {
        node.classList.toggle('is-built', index < built);
        node.classList.toggle('is-latest', index === built - 1 && step !== 2);
      });
      graphEdges.forEach((edge, index) =>
        edge.classList.toggle('is-built', built > scene.edges[index]!.after),
      );
      const cursor = area.querySelector<HTMLElement>('.ai-ghost-cursor')!;
      if (currentCase === 'page') {
        const positions = [
          [25, 14],
          [82, 21],
          [58, 38],
          [82, 51],
          [70, 60],
          [70, 68],
          [70, 76],
          [86, 88],
        ];
        const position = positions[Math.max(0, built - 1)]!;
        cursor.style.left = position[0] + '%';
        cursor.style.top = position[1] + '%';
      } else if (built > 0) {
        const node = scene.nodes[built - 1]!;
        cursor.style.left = ((node.x + 60) / 720) * 100 + '%';
        cursor.style.top = ((node.y + 20) / 470) * 100 + '%';
      }
      text('build-count', built + ' / ' + total + (currentCase === 'page' ? ' 组件' : ' 节点'));
      lastBuilt = built;
    }
    if (step === 2 && lastAnnounced !== currentCase) {
      text('announcement', scene.title + '演示完成。' + scene.result);
      lastAnnounced = currentCase;
    }
  }

  function cancelFrame() {
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
    lastTime = 0;
  }
  function schedule() {
    if (playing && inView && !document.hidden && !raf) raf = window.requestAnimationFrame(tick);
  }
  function tick(time: number) {
    raf = 0;
    if (!playing || !inView || document.hidden) {
      lastTime = 0;
      return;
    }
    elapsed += lastTime ? Math.min(120, time - lastTime) : 0;
    lastTime = time;
    if (elapsed >= CYCLE_MS) {
      currentCase = showcaseOrder[(showcaseOrder.indexOf(currentCase) + 1) % showcaseOrder.length]!;
      elapsed = 0;
      prepareScene();
    }
    if (time - lastPaint > 40) {
      render();
      lastPaint = time;
    }
    schedule();
  }
  function selectCase(value: ShowcaseCase) {
    cancelFrame();
    currentCase = value;
    elapsed = motionReduced ? CODE_END + 700 : 0;
    playing = !motionReduced;
    prepareScene();
    render();
    schedule();
  }
  caseButtons.forEach((button) =>
    listen(button, 'click', () => {
      const value = button.dataset.aiCase;
      if (value === 'page' || value === 'gateway' || value === 'workflow') selectCase(value);
    }),
  );
  modeButtons.forEach((button) =>
    listen(button, 'click', () => {
      mode = button.dataset.aiMode === 'mcp' ? 'mcp' : 'agent';
      render();
    }),
  );
  stepButtons.forEach((button, index) =>
    listen(button, 'click', () => {
      cancelFrame();
      playing = false;
      elapsed = [QUESTION_END + 200, 9_200, CODE_END + 700][index]!;
      render();
    }),
  );
  listen(area.querySelector('[data-ai-play]')!, 'click', () => {
    playing = !playing;
    if (!playing) cancelFrame();
    render();
    schedule();
  });
  listen(area.querySelector('[data-ai-replay]')!, 'click', () => selectCase(currentCase));
  listen(document, 'visibilitychange', () => {
    cancelFrame();
    render();
    schedule();
  });
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  listen(motionQuery, 'change', () => {
    motionReduced = motionQuery.matches;
    if (!motionReduced) {
      render();
      return;
    }
    playing = false;
    elapsed = CODE_END + 700;
    cancelFrame();
    render();
  });
  prepareScene();
  render();
  return {
    syncScroll() {
      const rect = demo.getBoundingClientRect();
      const next = rect.top < window.innerHeight * 0.9 && rect.bottom > window.innerHeight * 0.1;
      if (next !== inView) {
        inView = next;
        demo.classList.toggle('is-in-view', inView);
        if (!inView) cancelFrame();
        render();
        schedule();
      }
    },
    destroy() {
      cancelFrame();
      cleanups.forEach((cleanup) => cleanup());
    },
  };
}
