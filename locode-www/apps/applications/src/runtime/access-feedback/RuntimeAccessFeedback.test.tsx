import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RuntimeAccessFeedback } from './RuntimeAccessFeedback';

afterEach(cleanup);

describe('RuntimeAccessFeedback', () => {
  it('renders shared forbidden feedback and the business page name without technical details', () => {
    const onBack = vi.fn();
    render(<RuntimeAccessFeedback kind="forbidden" pageName="空白证入库查询" onBack={onBack} />);
    const feedback = screen.getByTestId('runtime-access-feedback');
    expect(feedback.getAttribute('data-access-kind')).toBe('forbidden');
    expect(feedback.textContent).toContain('空白证入库查询');
    expect(feedback.textContent).not.toContain('no auth');
    expect(feedback.textContent).not.toContain('need role');
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    expect(onBack).toHaveBeenCalledOnce();
  });

  it('offers login recovery only for an expired session', () => {
    const onLogin = vi.fn();
    const onBack = vi.fn();
    render(<RuntimeAccessFeedback kind="login" onLogin={onLogin} onBack={onBack} />);
    expect(screen.getByTestId('runtime-access-feedback').getAttribute('data-access-kind')).toBe(
      'login',
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]!);
    expect(onLogin).toHaveBeenCalledOnce();
    expect(onBack).not.toHaveBeenCalled();
  });
});
