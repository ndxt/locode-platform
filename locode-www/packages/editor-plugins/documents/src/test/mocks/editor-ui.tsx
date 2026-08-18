import type { ReactNode } from 'react';

interface ResizableSplitPaneMockProps {
  children?: ReactNode;
  defaultLeftWidth?: number;
  minLeftWidth?: number;
  minRightWidth?: number;
}

/**
 * Test stub for `@shenbi/editor-ui` ResizableSplitPane.
 * The real component relies on layout measurements that jsdom cannot provide.
 */
export function ResizableSplitPane({ children }: ResizableSplitPaneMockProps) {
  return <div className="resizable-split-pane">{children}</div>;
}
