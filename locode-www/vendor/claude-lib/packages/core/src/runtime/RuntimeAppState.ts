import type { PermissionMode } from '../protocol/agents.js';
import type { SkillEffort, SkillToolDefinition } from '../protocol/skills.js';
import type { BatchProgress } from './batchProgress.js';

export interface RuntimeAppState {
  permissionMode: PermissionMode;
  prePlanMode?: PermissionMode;
  planModeExitNotice?: {
    planFilePath: string;
    planExists: boolean;
  };
  todos: Array<{ content: string; status: string }>;
  batchProgress?: BatchProgress;
  skillAllowedTools?: string[];
  activeSkillTools?: SkillToolDefinition[];
  skillEffort?: SkillEffort;
}

export class RuntimeAppStateStore {
  private state: RuntimeAppState;

  constructor(initial: RuntimeAppState) {
    this.state = initial;
  }

  get(): RuntimeAppState {
    return this.state;
  }

  set(updater: RuntimeAppState | ((prev: RuntimeAppState) => RuntimeAppState)): void {
    this.state = typeof updater === 'function' ? updater(this.state) : updater;
  }
}
