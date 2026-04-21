import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { PagePanel } from './PagePanel';

describe('PagePanel', () => {
  it('anchors context detail panel to the panel layout instead of the viewport', () => {
    const schema: PageSchema = {
      id: 'page-1',
      name: 'Page 1',
      body: [],
      params: {
        aa: 'hello',
      },
    };

    render(
      <div style={{ width: 320, height: 640 }}>
        <PagePanel schema={schema} onPatchSchema={vi.fn()} fileId="page-1" />
      </div>,
    );

    fireEvent.click(screen.getByText('aa'));

    const detailPanel = screen.getByTestId('page-context-detail-panel');
    expect(detailPanel).toHaveClass('absolute');
    expect(detailPanel).toHaveClass('left-full');
    expect(detailPanel).not.toHaveClass('fixed');
    expect(screen.getByText('Data Type')).toBeInTheDocument();
  });
});
