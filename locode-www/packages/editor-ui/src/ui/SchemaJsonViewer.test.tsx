import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { SchemaJsonViewer } from './SchemaJsonViewer';

const schema: PageSchema = {
  body: { id: 'root', component: 'Container' },
  methods: {
    submit: { body: [{ type: 'callMethod', name: 'missingMethod' }] },
  },
};

function selectedText(input: HTMLTextAreaElement): string {
  return input.value.slice(input.selectionStart, input.selectionEnd);
}

describe('SchemaJsonViewer problem location', () => {
  beforeEach(() => {
    // Run a frame before queued state commits to expose selection against the old text.
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callback(0);
      return 1;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('selects the referenced method string after opening and initializing the full JSON', () => {
    const props = {
      schema,
      selectedNode: undefined,
      onClose: vi.fn(),
      targetPath: '/methods/submit/body/0/name',
    };
    const view = render(<SchemaJsonViewer {...props} open={false} />);
    view.rerender(<SchemaJsonViewer {...props} open />);

    const input = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(input).toHaveValue(JSON.stringify(schema, null, 2));
    expect(input).toHaveFocus();
    expect(selectedText(input)).toBe('"missingMethod"');
  });

  it('selects the closest existing parent when the requested field is absent', () => {
    render(
      <SchemaJsonViewer
        open
        schema={schema}
        selectedNode={undefined}
        onClose={vi.fn()}
        targetPath="/methods/submit/body/0/params/missing"
      />,
    );

    const input = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(input).toHaveValue(JSON.stringify(schema, null, 2));
    expect(JSON.parse(selectedText(input))).toEqual({
      type: 'callMethod',
      name: 'missingMethod',
    });
  });

  it('updates the selection after replacing the displayed schema', () => {
    const props = {
      open: true,
      selectedNode: undefined,
      onClose: vi.fn(),
      targetPath: '/methods/submit/body/0/name',
    };
    const view = render(<SchemaJsonViewer {...props} schema={schema} />);
    const replacement: PageSchema = {
      ...schema,
      methods: {
        submit: { body: [{ type: 'callMethod', name: 'anotherMissingMethod' }] },
      },
    };
    view.rerender(<SchemaJsonViewer {...props} schema={replacement} />);

    const input = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(input).toHaveValue(JSON.stringify(replacement, null, 2));
    expect(selectedText(input)).toBe('"anotherMissingMethod"');
  });

  it('keeps the user cursor after editing instead of selecting the diagnostic again', () => {
    render(
      <SchemaJsonViewer
        open
        schema={schema}
        selectedNode={undefined}
        onClose={vi.fn()}
        targetPath="/methods/submit/body/0/name"
      />,
    );
    const input = screen.getByRole('textbox') as HTMLTextAreaElement;
    const edited = `${input.value}\n `;
    fireEvent.change(input, {
      target: { value: edited, selectionStart: edited.length, selectionEnd: edited.length },
    });

    expect(input).toHaveValue(edited);
    expect(input.selectionStart).toBe(edited.length);
    expect(input.selectionEnd).toBe(edited.length);
  });
});
