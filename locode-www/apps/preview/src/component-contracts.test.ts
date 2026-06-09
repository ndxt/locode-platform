import { describe, expect, it } from 'vitest';
import { builtinContracts, mobileBuiltinContracts } from '@shenbi/schema';
import {
  resolvePreviewComponentContract,
  resolvePreviewComponentContracts,
} from './component-contracts';

describe('preview component contracts', () => {
  it('uses mobile contracts for the active mobile file in shell mode', () => {
    expect(resolvePreviewComponentContracts('shell', 'mobile')).toBe(mobileBuiltinContracts);
    expect(resolvePreviewComponentContracts('shell', 'mobile').length).toBeGreaterThan(0);
    expect(resolvePreviewComponentContract('shell', 'mobile', 'Button')).toBe(
      mobileBuiltinContracts.find((contract) => contract.componentType === 'Button'),
    );
    expect(resolvePreviewComponentContract('shell', 'mobile', 'Container')).toBeUndefined();
  });

  it('keeps PC contracts for page files and scenarios mode', () => {
    expect(resolvePreviewComponentContracts('shell', 'page')).toBe(builtinContracts);
    expect(resolvePreviewComponentContracts('scenarios', 'mobile')).toBe(builtinContracts);
    expect(resolvePreviewComponentContract('shell', 'page', 'Container')?.componentType).toBe(
      'Container',
    );
  });
});
