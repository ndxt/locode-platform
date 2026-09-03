/* @vitest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ActivityBarBadge } from './ActivityBarBadge';

describe('ActivityBarBadge', () => {
  it('uses the standard activity bar badge style and keeps the full count label', () => {
    render(<ActivityBarBadge count={3} ariaLabel="未读消息 3" />);

    const badge = screen.getByLabelText('未读消息 3');
    expect(badge).toHaveClass('activity-bar-badge');
    expect(badge).toHaveTextContent('3');
  });

  it('hides empty badges and abbreviates large counts', () => {
    const { rerender } = render(<ActivityBarBadge count={0} />);
    expect(screen.queryByText('0')).toBeNull();

    rerender(<ActivityBarBadge count={100} ariaHidden />);
    const badge = screen.getByText('99+');
    expect(badge).toHaveAttribute('aria-hidden', 'true');
  });
});
