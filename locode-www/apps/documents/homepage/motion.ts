import { initAiShowcase } from './ai-showcase';

export function initHomepageMotion(root: HTMLElement): () => void {
  const reducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const silkVeil = root.querySelector<HTMLElement>('[data-silk-veil]');
  const ideFrame = root.querySelector<HTMLElement>('[data-ide-unroll]');
  const leftSheet = root.querySelector<HTMLElement>('[data-sheet-left]');
  const rightSheet = root.querySelector<HTMLElement>('[data-sheet-right]');
  const leftBar = leftSheet?.querySelector<HTMLElement>('.side-sheet__bar i') ?? null;
  const rightBar = rightSheet?.querySelector<HTMLElement>('.side-sheet__bar i') ?? null;
  const stackCards = Array.from(root.querySelectorAll<HTMLElement>('[data-stack-card]'));

  const storyBand = root.querySelector<HTMLElement>('[data-story-band]');
  const storySteps = Array.from(root.querySelectorAll<HTMLElement>('[data-story-step]'));
  const quorumNodes = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-quorum-node]'));
  const quorumBars = Array.from(root.querySelectorAll<HTMLElement>('[data-quorum-bar]'));
  const storyStamp = root.querySelector<HTMLElement>('[data-story-stamp]');
  const storyWire = root.querySelector<SVGPathElement>('[data-story-wire]');
  const storySummary = root.querySelector<HTMLElement>('[data-story-summary]');

  let userPinned = false;
  const votes: [boolean, boolean, boolean] = [false, false, false];
  const aiShowcase = initAiShowcase(root, reducedMotion);
  const cleanups: Array<() => void> = [() => aiShowcase.destroy()];

  function renderVotes(activeChapter?: number): void {
    const count = votes.filter(Boolean).length;

    votes.forEach((ok, idx) => {
      const node = quorumNodes[idx];
      const bar = quorumBars[idx];
      const waiting = !ok && count > 0 && count < 3;
      if (node) {
        node.className = 'q-node' + (ok ? ' is-signed' : waiting ? ' is-hold' : '');
        const label = node.querySelector('span');
        if (label) {
          label.textContent = ok ? '✓ 已同意' : waiting ? '待办核对中' : '已绑定角色';
        }
      }
      if (bar) {
        bar.className = ok ? 'is-on' : waiting ? 'is-wait' : '';
      }
    });

    if (storyStamp && storyWire && storySummary) {
      if (count === 0) {
        storyStamp.className = 'schematic-stamp';
        storyStamp.textContent = '01 · 会签规则就绪';
        storyWire.style.strokeDashoffset = '250';
        storySummary.innerHTML =
          '<span>会签条件：3 人全票通过（节点可点击测试）</span><strong>单据状态：规则已配置</strong>';
      } else if (count < 3) {
        storyStamp.className = 'schematic-stamp is-wait';
        storyStamp.textContent = `02 · 审批中 (${count}/3)`;
        storyWire.style.strokeDashoffset = count === 1 ? '170' : '95';
        storySummary.innerHTML = `<span>当前进度：${count} / 3 人已同意</span><strong style="color:#b45309">等待剩余审批人</strong>`;
      } else {
        storyStamp.className = 'schematic-stamp is-ok';
        storyStamp.textContent = '03 · 已批准 (3/3)';
        storyWire.style.strokeDashoffset = '0';
        storySummary.innerHTML =
          '<span>会签办结：3 / 3 全员同意</span><strong style="color:#08634f">出库单状态：已批准 ✓</strong>';
      }
    }

    const chapter = activeChapter ?? (count === 0 ? 1 : count < 3 ? 2 : 3);
    storySteps.forEach((el, idx) => {
      el.classList.toggle('is-current', idx + 1 === chapter);
    });
  }

  function selectStoryStep(step: number, manual: boolean): void {
    if (manual) userPinned = true;
    if (step === 1) {
      votes[0] = false;
      votes[1] = false;
      votes[2] = false;
    } else if (step === 2) {
      votes[0] = true;
      votes[1] = true;
      votes[2] = false;
    } else {
      votes[0] = true;
      votes[1] = true;
      votes[2] = true;
    }
    renderVotes(step);
  }

  quorumNodes.forEach((btn, idx) => {
    const onClick = () => {
      userPinned = true;
      votes[idx] = !votes[idx];
      renderVotes();
    };
    btn.addEventListener('click', onClick);
    cleanups.push(() => btn.removeEventListener('click', onClick));
  });

  storySteps.forEach((el, idx) => {
    const onClick = () => selectStoryStep(idx + 1, true);
    el.addEventListener('click', onClick);
    cleanups.push(() => el.removeEventListener('click', onClick));
  });

  if (reducedMotion) {
    renderVotes(1);
    return () => {
      cleanups.forEach((fn) => fn());
    };
  }

  let targetHeroP = 0;
  let currentHeroP = 0;
  let rafId = 0;

  function applyHeroStage(p: number): void {
    const ease = 1 - Math.pow(1 - p, 2.5);
    const rx = (1 - ease) * 14;
    const sc = 0.9 + ease * 0.1;

    if (ideFrame) {
      ideFrame.style.transform = `rotateX(${rx.toFixed(2)}deg) scale(${sc.toFixed(3)})`;
    }

    // As IDE canvas levels out (0 -> 1), both spec cards fade up & glide inward ONTO the foreground layer
    const sheetOpacity = (0.38 + ease * 0.62).toFixed(3);
    const sheetScale = (0.91 + ease * 0.09).toFixed(3);
    const zLift = (12 + ease * 28).toFixed(1);
    const barScale = (0.18 + ease * 0.82).toFixed(3);
    const docked = ease > 0.72;

    if (leftSheet) {
      const lx = (-54 + ease * 58).toFixed(1);
      const ly = (30 - ease * 30).toFixed(1);
      const lRot = (-3 * (1 - ease)).toFixed(2);
      leftSheet.style.opacity = sheetOpacity;
      leftSheet.style.transform = `translate3d(${lx}px, ${ly}px, ${zLift}px) scale(${sheetScale}) rotate(${lRot}deg)`;
      leftSheet.classList.toggle('is-docked', docked);
    }

    if (rightSheet) {
      const rxPos = (54 - ease * 58).toFixed(1);
      const ryPos = (34 - ease * 34).toFixed(1);
      const rRot = (3 * (1 - ease)).toFixed(2);
      rightSheet.style.opacity = sheetOpacity;
      rightSheet.style.transform = `translate3d(${rxPos}px, ${ryPos}px, ${zLift}px) scale(${sheetScale}) rotate(${rRot}deg)`;
      rightSheet.classList.toggle('is-docked', docked);
    }

    if (leftBar) leftBar.style.transform = `scaleX(${barScale})`;
    if (rightBar) rightBar.style.transform = `scaleX(${barScale})`;
  }

  function tickHero(): void {
    rafId = 0;
    const diff = targetHeroP - currentHeroP;
    if (Math.abs(diff) < 0.0015) {
      currentHeroP = targetHeroP;
      applyHeroStage(currentHeroP);
      return;
    }
    currentHeroP += diff * 0.18;
    applyHeroStage(currentHeroP);
    rafId = window.requestAnimationFrame(tickHero);
  }

  function syncScroll(): void {
    const y = window.scrollY || 0;
    aiShowcase.syncScroll();

    if (silkVeil) {
      silkVeil.style.transform = `translate3d(0, ${(y * 0.18).toFixed(1)}px, 0)`;
    }

    targetHeroP = Math.min(1, Math.max(0, y / 340));
    if (typeof window.requestAnimationFrame === 'function') {
      if (!rafId) rafId = window.requestAnimationFrame(tickHero);
    } else {
      currentHeroP = targetHeroP;
      applyHeroStage(currentHeroP);
    }

    // Part 02: Progressive depth scale on sticky-stacked cards
    if (window.innerWidth > 960) {
      stackCards.forEach((card, i) => {
        const next = stackCards[i + 1];
        if (!next) return;
        const cRect = card.getBoundingClientRect();
        const nRect = next.getBoundingClientRect();
        if (cRect.height <= 0) return;
        const overlap = Math.max(0, Math.min(1, (cRect.bottom - nRect.top) / cRect.height));
        const s = 1 - overlap * 0.04;
        card.style.transform = `scale(${s.toFixed(3)})`;
      });
    }

    // Part 03: Borderless chapter scroll sync
    if (storyBand && storySteps.length > 0) {
      const bRect = storyBand.getBoundingClientRect();
      if (bRect.bottom > 100 && bRect.top < window.innerHeight * 0.85) {
        if (!userPinned) {
          let activeStep = 1;
          const triggerLine = window.innerHeight * 0.58;
          storySteps.forEach((el, idx) => {
            if (el.getBoundingClientRect().top < triggerLine) {
              activeStep = idx + 1;
            }
          });
          selectStoryStep(activeStep, false);
        }
      } else if (bRect.top >= window.innerHeight * 0.85) {
        userPinned = false;
      }
    }
  }

  window.addEventListener('scroll', syncScroll, { passive: true });
  window.addEventListener('resize', syncScroll);
  cleanups.push(() => {
    window.removeEventListener('scroll', syncScroll);
    window.removeEventListener('resize', syncScroll);
    if (rafId && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId);
    }
  });

  currentHeroP = Math.min(1, Math.max(0, (window.scrollY || 0) / 340));
  targetHeroP = currentHeroP;
  applyHeroStage(currentHeroP);
  renderVotes(1);
  syncScroll();

  return () => {
    cleanups.forEach((fn) => fn());
  };
}
