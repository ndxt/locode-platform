import { useEffect, useRef, useState, type TouchEvent, type WheelEvent } from 'react';
import { getNextTailFollowState } from './tailFollow.js';

const SCROLL_CHECK_THROTTLE_MS = 80;

export function useTailFollow({
  rowCount,
  autoFollowSignature,
}: {
  rowCount: number;
  autoFollowSignature: string;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const followingTailRef = useRef(true);
  const scrollFrameRef = useRef<number | undefined>(undefined);
  const scrollFollowUpFrameRef = useRef<number | undefined>(undefined);
  const scrollCheckTimeoutRef = useRef<number | undefined>(undefined);
  const pendingScrollCheckProgrammaticRef = useRef(true);
  const lastScrollTopRef = useRef<number | undefined>(undefined);
  const programmaticScrollRef = useRef(false);
  const programmaticReleaseFrameRef = useRef<number | undefined>(undefined);
  const touchStartYRef = useRef<number | undefined>(undefined);
  const [followingTail, setFollowingTailState] = useState(true);
  const [canScrollToBottom, setCanScrollToBottom] = useState(false);

  useEffect(() => {
    return () => {
      cancelScheduledScroll(scrollFrameRef, scrollFollowUpFrameRef);
      cancelScheduledProgrammaticRelease(programmaticReleaseFrameRef);
      cancelScheduledScrollCheck(scrollCheckTimeoutRef);
    };
  }, []);

  useEffect(() => {
    if (rowCount === 0) {
      updateTailFollowState(true);
      return;
    }
    if (followingTailRef.current) scheduleStickToBottom();
    else updateTailFollowState(false);
  }, [autoFollowSignature, rowCount]);

  function setFollowingTail(next: boolean) {
    followingTailRef.current = next;
    setFollowingTailState(next);
  }

  function updateTailFollowState(programmatic: boolean) {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;
    const next = getNextTailFollowState({
      followingTail: followingTailRef.current,
      previousScrollTop: lastScrollTopRef.current,
      scrollTop: scrollElement.scrollTop,
      scrollHeight: scrollElement.scrollHeight,
      clientHeight: scrollElement.clientHeight,
      programmatic,
    });
    lastScrollTopRef.current = next.scrollTop;
    setFollowingTail(next.followingTail);
    setCanScrollToBottom(next.canScrollToBottom);
  }

  function scheduleTailFollowCheck(programmatic: boolean) {
    pendingScrollCheckProgrammaticRef.current =
      scrollCheckTimeoutRef.current === undefined
        ? programmatic
        : pendingScrollCheckProgrammaticRef.current && programmatic;
    if (scrollCheckTimeoutRef.current !== undefined) return;
    scrollCheckTimeoutRef.current = window.setTimeout(() => {
      scrollCheckTimeoutRef.current = undefined;
      updateTailFollowState(pendingScrollCheckProgrammaticRef.current);
      pendingScrollCheckProgrammaticRef.current = true;
    }, SCROLL_CHECK_THROTTLE_MS);
  }

  function markProgrammaticScroll() {
    programmaticScrollRef.current = true;
    cancelScheduledProgrammaticRelease(programmaticReleaseFrameRef);
    programmaticReleaseFrameRef.current = window.requestAnimationFrame(() => {
      programmaticReleaseFrameRef.current = undefined;
      programmaticScrollRef.current = false;
    });
  }

  function stickToBottom() {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;
    markProgrammaticScroll();
    scrollElement.scrollTop = scrollElement.scrollHeight;
    updateTailFollowState(true);
  }

  function scheduleStickToBottom() {
    cancelScheduledScroll(scrollFrameRef, scrollFollowUpFrameRef);
    scrollFrameRef.current = window.requestAnimationFrame(() => {
      scrollFrameRef.current = undefined;
      if (!followingTailRef.current) return;
      stickToBottom();
      scrollFollowUpFrameRef.current = window.requestAnimationFrame(() => {
        scrollFollowUpFrameRef.current = undefined;
        if (followingTailRef.current) stickToBottom();
      });
    });
  }

  function handleTimelineScroll() {
    const scrollElement = scrollRef.current;
    const previousScrollTop = lastScrollTopRef.current;
    if (
      !programmaticScrollRef.current &&
      scrollElement &&
      previousScrollTop !== undefined &&
      scrollElement.scrollTop < previousScrollTop - 2
    ) {
      stopFollowingTail();
    }
    scheduleTailFollowCheck(programmaticScrollRef.current);
  }

  function stopFollowingTail() {
    cancelScheduledScroll(scrollFrameRef, scrollFollowUpFrameRef);
    cancelScheduledScrollCheck(scrollCheckTimeoutRef);
    pendingScrollCheckProgrammaticRef.current = true;
    setFollowingTail(false);
    setCanScrollToBottom(rowCount > 0);
  }

  function handleTimelineWheel(event: WheelEvent<HTMLDivElement>) {
    if (event.deltaY < 0) stopFollowingTail();
  }

  function handleTimelineTouchStart(event: TouchEvent<HTMLDivElement>) {
    touchStartYRef.current = event.touches[0]?.clientY;
  }

  function handleTimelineTouchMove(event: TouchEvent<HTMLDivElement>) {
    const startY = touchStartYRef.current;
    const currentY = event.touches[0]?.clientY;
    if (startY !== undefined && currentY !== undefined && currentY > startY + 2) {
      stopFollowingTail();
    }
    touchStartYRef.current = currentY;
  }

  function scrollToBottom() {
    if (rowCount === 0) return;
    setFollowingTail(true);
    scheduleStickToBottom();
  }

  return {
    scrollRef,
    followingTail,
    canScrollToBottom,
    handleTimelineScroll,
    handleTimelineWheel,
    handleTimelineTouchStart,
    handleTimelineTouchMove,
    scrollToBottom,
  };
}

function cancelScheduledScroll(
  scrollFrameRef: { current: number | undefined },
  scrollFollowUpFrameRef: { current: number | undefined },
) {
  if (scrollFrameRef.current !== undefined) {
    window.cancelAnimationFrame(scrollFrameRef.current);
    scrollFrameRef.current = undefined;
  }
  if (scrollFollowUpFrameRef.current !== undefined) {
    window.cancelAnimationFrame(scrollFollowUpFrameRef.current);
    scrollFollowUpFrameRef.current = undefined;
  }
}

function cancelScheduledProgrammaticRelease(programmaticReleaseFrameRef: {
  current: number | undefined;
}) {
  if (programmaticReleaseFrameRef.current === undefined) return;
  window.cancelAnimationFrame(programmaticReleaseFrameRef.current);
  programmaticReleaseFrameRef.current = undefined;
}

function cancelScheduledScrollCheck(scrollCheckTimeoutRef: { current: number | undefined }) {
  if (scrollCheckTimeoutRef.current === undefined) return;
  window.clearTimeout(scrollCheckTimeoutRef.current);
  scrollCheckTimeoutRef.current = undefined;
}
