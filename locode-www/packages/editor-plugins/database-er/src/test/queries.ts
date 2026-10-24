import { isInaccessible, screen, waitFor } from '@testing-library/react';
import type {} from '@testing-library/jest-dom/vitest';
import { expect } from 'vitest';

/** Check the named control itself instead of scanning every button in a full ER table. */
export function getVisibleButton(label: string): HTMLButtonElement {
  const button = screen.getByLabelText<HTMLButtonElement>(label, { selector: 'button' });
  expect(button).toHaveRole('button');
  expect(button).toHaveAccessibleName(label);
  expect(button).toBeVisible();
  expect(isInaccessible(button)).toBe(false);
  return button;
}

export function findVisibleButton(label: string): Promise<HTMLButtonElement> {
  return waitFor(() => getVisibleButton(label));
}
