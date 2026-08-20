export const FOLLOW_TAIL_THRESHOLD_PX = 48;
export const USER_SCROLL_UP_THRESHOLD_PX = 2;

export function isNearBottom(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
  threshold = FOLLOW_TAIL_THRESHOLD_PX,
): boolean {
  return scrollHeight - scrollTop - clientHeight <= threshold;
}

export interface TailFollowInput {
  followingTail: boolean;
  previousScrollTop?: number;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  programmatic?: boolean;
  nearBottomThreshold?: number;
  userScrollUpThreshold?: number;
}

export interface TailFollowState {
  followingTail: boolean;
  nearBottom: boolean;
  canScrollToBottom: boolean;
  scrollTop: number;
}

export function getNextTailFollowState({
  followingTail,
  previousScrollTop,
  scrollTop,
  scrollHeight,
  clientHeight,
  programmatic = false,
  nearBottomThreshold = FOLLOW_TAIL_THRESHOLD_PX,
  userScrollUpThreshold = USER_SCROLL_UP_THRESHOLD_PX,
}: TailFollowInput): TailFollowState {
  const nearBottom = isNearBottom(scrollHeight, scrollTop, clientHeight, nearBottomThreshold);
  const canScrollToBottom = scrollHeight > clientHeight + nearBottomThreshold;
  const userScrolledUp =
    previousScrollTop !== undefined && scrollTop < previousScrollTop - userScrollUpThreshold;
  let nextFollowingTail = followingTail;
  if (!programmatic && userScrolledUp) {
    nextFollowingTail = false;
  } else if (nearBottom) {
    nextFollowingTail = true;
  }
  return {
    followingTail: nextFollowingTail,
    nearBottom,
    canScrollToBottom,
    scrollTop,
  };
}
