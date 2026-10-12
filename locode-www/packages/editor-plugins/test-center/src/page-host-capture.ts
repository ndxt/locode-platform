import { createBusinessProgressPageHostCapture } from '@local/claude-code-agent-core/browser';

// Only the actual mounted runner observes results. Saved cases and public arguments cannot access the closure.
export const pageHostCapture = createBusinessProgressPageHostCapture();
