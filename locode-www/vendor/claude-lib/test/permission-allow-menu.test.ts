// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PermissionPanel } from '../packages/web-ui/src/chat/PermissionCard.js';
import type { TimelineItem } from '../packages/web-ui/src/chat/types.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let mountedRoot: Root | undefined;

afterEach(async () => {
  if (mountedRoot) await act(async () => mountedRoot?.unmount());
  mountedRoot = undefined;
  document.body.innerHTML = '';
});

describe('permission allow menu', () => {
  it('scrolls the complete options into view only when opened, without granting permission', async () => {
    const { menu, toggle, scrollIntoView, onResolvePermission } = await renderPermission();
    toggle.focus();

    await setMenuOpen(menu, true);

    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
    expect(document.activeElement).toBe(toggle);
    expect(onResolvePermission).not.toHaveBeenCalled();

    await setMenuOpen(menu, false);

    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(onResolvePermission).not.toHaveBeenCalled();
  });

  it.each([
    [0, 'similar'],
    [1, 'session'],
  ] as const)('grants %s only after its explicit option click', async (index, scope) => {
    const { menu, options, onResolvePermission } = await renderPermission();
    await setMenuOpen(menu, true);
    expect(onResolvePermission).not.toHaveBeenCalled();

    await act(async () => options.querySelectorAll('button')[index]!.click());

    expect(onResolvePermission).toHaveBeenCalledOnce();
    expect(onResolvePermission).toHaveBeenCalledWith({ behavior: 'allow', scope });
  });

  it('closes on Escape without scrolling again or granting permission', async () => {
    const { menu, toggle, scrollIntoView, onResolvePermission } = await renderPermission();
    await setMenuOpen(menu, true);

    await act(async () => {
      toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await flushToggle();
    });

    expect(menu.open).toBe(false);
    expect(document.activeElement).toBe(toggle);
    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(onResolvePermission).not.toHaveBeenCalled();
  });

  it('keeps internal focus open and closes on outside blur without granting permission', async () => {
    const { menu, toggle, options, scrollIntoView, onResolvePermission } = await renderPermission();
    toggle.focus();
    await setMenuOpen(menu, true);
    await act(async () => options.querySelector('button')!.focus());
    expect(menu.open).toBe(true);

    const outside = document.createElement('button');
    document.body.append(outside);
    await act(async () => {
      outside.focus();
      await flushToggle();
    });

    expect(menu.open).toBe(false);
    expect(scrollIntoView).toHaveBeenCalledOnce();
    expect(onResolvePermission).not.toHaveBeenCalled();
  });
});

async function renderPermission() {
  const item: Extract<TimelineItem, { type: 'permission' }> = {
    id: 'permission-edit',
    type: 'permission',
    requestId: 'permission-edit',
    toolUseId: 'edit-1',
    toolName: 'Edit',
    input: { file_path: '/workspace/docs/plan.md', old_string: 'before', new_string: 'after' },
    message: 'Edit the development plan',
    status: 'pending',
    createdAt: 1,
    updatedAt: 1,
  };
  const onResolvePermission = vi.fn();
  const container = document.createElement('div');
  document.body.append(container);
  mountedRoot = createRoot(container);
  await act(async () =>
    mountedRoot?.render(
      React.createElement(PermissionPanel, { item, active: true, onResolvePermission }),
    ),
  );
  const menu = container.querySelector<HTMLDetailsElement>('.permission-allow-menu')!;
  const toggle = menu.querySelector<HTMLElement>('summary')!;
  const options = menu.querySelector<HTMLDivElement>('.permission-allow-options')!;
  const scrollIntoView = vi.fn();
  options.scrollIntoView = scrollIntoView;
  return { menu, toggle, options, scrollIntoView, onResolvePermission };
}

async function setMenuOpen(menu: HTMLDetailsElement, open: boolean) {
  await act(async () => {
    menu.open = open;
    await flushToggle();
  });
}

async function flushToggle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}
