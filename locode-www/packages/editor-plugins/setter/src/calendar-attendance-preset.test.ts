import { describe, expect, it } from 'vitest';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import {
  applyAttendanceCalendarPreset,
  createAttendanceCalendarNode,
  isAttendanceCalendarTemplate,
} from './calendar-attendance-preset';

function createCalendar(overrides: Partial<SchemaNode> = {}): SchemaNode {
  return {
    id: 'calendar-1',
    component: 'Calendar',
    props: {
      fullscreen: false,
      fullCellRender: '{{ customRender }}',
      defaultValue: "{{ utils.dayjs('2026-08-10') }}",
    },
    ...overrides,
  };
}

describe('attendance calendar preset', () => {
  it('creates a fullscreen Calendar with a safe nested date-cell template', () => {
    const result = createAttendanceCalendarNode(createCalendar());

    expect(result.props?.fullscreen).toBe(true);
    expect(result.props?.value).toContain('state.selectedDate');
    expect(result.props?.fullCellRender).toBeUndefined();
    expect(result.props?.defaultValue).toBeUndefined();
    expect(isAttendanceCalendarTemplate(result.children)).toBe(true);
    expect(JSON.stringify(result.children)).toContain('attendanceByDate');
    expect(JSON.stringify(result.children)).toContain('calendarDate');
  });

  it('preserves existing event actions and adds selected-date synchronization once', () => {
    const result = createAttendanceCalendarNode(
      createCalendar({
        events: {
          onSelect: [{ type: 'callMethod', name: 'handleSelect' }],
        },
      }),
    );

    expect(result.events?.onSelect?.[0]).toEqual({
      type: 'callMethod',
      name: 'handleSelect',
    });
    expect(result.events?.onSelect?.filter((action) => action.type === 'setState')).toHaveLength(1);
    expect(result.events?.onChange?.filter((action) => action.type === 'setState')).toHaveLength(1);

    const appliedAgain = createAttendanceCalendarNode(result);
    expect(
      appliedAgain.events?.onSelect?.filter((action) => action.type === 'setState'),
    ).toHaveLength(1);
  });

  it('updates the target node and adds missing state without changing sibling nodes', () => {
    const calendar = createCalendar();
    const sibling: SchemaNode = { id: 'sibling', component: 'Typography.Text', children: 'keep' };
    const schema: PageSchema = {
      id: 'page-1',
      body: [{ id: 'root', component: 'Container', children: [calendar, sibling] }],
      state: { existing: { type: 'string', default: 'keep' } },
    };

    const result = applyAttendanceCalendarPreset(schema, calendar);

    expect(result?.state?.existing?.default).toBe('keep');
    expect(result?.state?.selectedDate?.default).toBe('');
    expect(result?.state?.attendanceByDate?.default).toEqual({});
    expect(JSON.stringify(result?.body)).toContain('sibling');
    expect(JSON.stringify(result?.body)).toContain('attendance-cell');
  });
});
