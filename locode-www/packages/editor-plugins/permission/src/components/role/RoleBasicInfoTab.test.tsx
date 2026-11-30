/** @vitest-environment jsdom */
import React, { act, createRef, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RoleBasicInfoTab, roleToMemberGrants, type RoleBasicInfoTabRef } from './RoleBasicInfoTab';

vi.mock('../../i18n', () => ({
  permissionText: (key: string) => key,
  usePermissionLocale: () => 'en-US',
}));
vi.mock('antd', () => ({
  Button: ({ children, icon, ...props }: React.ComponentProps<'button'> & { icon?: ReactNode }) => (
    <button {...props}>
      {icon}
      {children}
    </button>
  ),
  Input: ({ value, onChange }: React.ComponentProps<'input'>) => (
    <input value={value} onChange={onChange} />
  ),
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
  Popconfirm: ({ children }: { children: ReactNode }) => <>{children}</>,
  DatePicker: { RangePicker: () => <input type="date" /> },
  Select: ({
    value,
    options,
    onChange,
  }: {
    value?: string;
    options: Array<{ label: string; value: string; disabled?: boolean }>;
    onChange: (value: string) => void;
  }) => (
    <select
      aria-label="memberUser"
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">Select a member</option>
      {options.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
    </select>
  ),
  Table: ({
    columns,
    dataSource,
  }: {
    columns: Array<{ title: ReactNode; render: (value: unknown, row: unknown) => ReactNode }>;
    dataSource: unknown[];
  }) => (
    <table>
      <thead>
        <tr>
          {columns.map((column, index) => (
            <th key={index}>{column.title}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {dataSource.map((row, index) => (
          <tr key={index}>
            {columns.map((column, columnIndex) => (
              <td key={columnIndex}>{column.render(undefined, row)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  ),
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it('adds a member through the visible editor with only identity and description', async () => {
  const ref = createRef<RoleBasicInfoTabRef>();
  const onChange = vi.fn();
  await act(async () =>
    root.render(
      <RoleBasicInfoTab
        ref={ref}
        memberGrants={[]}
        users={[{ id: 'u1', name: 'User one', account: 'one', org: '', status: 'active' }]}
        memberEditing
        onMemberGrantsChange={onChange}
      />,
    ),
  );
  expect(Array.from(container.querySelectorAll('th')).map((cell) => cell.textContent)).toEqual([
    'name',
    'loginName',
    'code',
    'RoleBasicInfoTabDescription',
    'actions',
  ]);
  await act(async () => ref.current!.startAddMember());
  expect(container.querySelector('input[type="date"]')).toBeNull();
  const selector = container.querySelector<HTMLSelectElement>('select[aria-label="memberUser"]')!;
  await act(async () => {
    selector.value = 'u1';
    selector.dispatchEvent(new Event('change', { bubbles: true }));
  });
  const save = container.querySelector<HTMLButtonElement>('button[aria-label="saveMembers"]')!;
  expect(save.disabled).toBe(false);
  await act(async () => save.click());
  expect(onChange).toHaveBeenCalledExactlyOnceWith([{ userId: 'u1', description: '' }]);
});

it('derives member associations from user IDs without inventing an authorization start date', () => {
  expect(
    roleToMemberGrants({
      id: 'role',
      code: 'role',
      name: 'Role',
      kind: 'normal',
      status: 'enabled',
      description: '',
      remark: '',
      order: 1,
      userIds: ['u1'],
    }),
  ).toEqual([{ userId: 'u1', description: '' }]);
});
