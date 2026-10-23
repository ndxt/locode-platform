import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { i18n } from '@shenbi/i18n/core';
import { DiagnosticDetails } from './DiagnosticDetails';

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('zh-CN');
});

describe('diagnostic evidence details', () => {
  it('ignores unknown source shapes and non-string details without exposing metadata', () => {
    for (const source of [
      undefined,
      null,
      [],
      'text',
      { details: 'text' },
      { details: [null, 7, {}, ' '] },
    ]) {
      const { container, unmount } = render(<DiagnosticDetails source={source} />);
      expect(container.innerHTML).toBe('');
      unmount();
    }
  });

  it('keeps backend reasons intact, filters malformed entries and duplicates, and expands on demand', () => {
    const reason = '$.actions[0].implementation.kind: 原始原因 <script>alert(1)</script>';
    const { container } = render(
      <DiagnosticDetails
        source={{
          type: 'Schema',
          group: 'private-metadata',
          details: [reason, null, 17, reason, 'Other reason'],
        }}
      />,
    );
    const details = container.querySelector('details')!;
    expect(details.open).toBe(false);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText(reason).textContent).toBe(reason);
    expect(container.querySelector('script')).toBeNull();
    expect(screen.queryByText('private-metadata')).toBeNull();
    fireEvent.click(screen.getByText('详细原因'));
    expect(details.open).toBe(true);
  });

  it('updates only the interface label when the locale changes', async () => {
    const reason = '$.actions[0].implementation: 保留诊断原文';
    render(<DiagnosticDetails source={{ details: [reason] }} />);
    expect(screen.getByText('详细原因')).toBeDefined();
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(screen.getByText('Details')).toBeDefined();
    expect(screen.getByText(reason).textContent).toBe(reason);
  });
});
