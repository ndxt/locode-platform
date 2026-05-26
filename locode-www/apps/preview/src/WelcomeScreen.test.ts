import { describe, expect, it } from 'vitest';
import { resolveWelcomeInitialMode } from './WelcomeScreen';

describe('WelcomeScreen', () => {
  it('无初始模式时默认选中打开项目', () => {
    expect(resolveWelcomeInitialMode()).toBe('open');
  });

  it('显式初始模式优先生效', () => {
    expect(resolveWelcomeInitialMode('new')).toBe('new');
    expect(resolveWelcomeInitialMode('clone')).toBe('clone');
  });
});
