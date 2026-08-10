import { describe, expect, it } from 'vitest';
import { calendarContract } from './page/data-display/data-display-1';
import { contractPropsToRecord } from '../types';

describe('Calendar contract', () => {
  const props = contractPropsToRecord(calendarContract.props);

  it('tracks the supported Ant Design 6 Calendar surface', () => {
    expect(Object.keys(props)).toEqual(
      expect.arrayContaining([
        'cellRender',
        'fullCellRender',
        'defaultValue',
        'disabledDate',
        'fullscreen',
        'showWeek',
        'headerRender',
        'locale',
        'mode',
        'validRange',
        'value',
        'classNames',
        'styles',
      ]),
    );
    expect(Object.keys(calendarContract.events ?? {})).toEqual(
      expect.arrayContaining(['onChange', 'onPanelChange', 'onSelect']),
    );
    expect(calendarContract.events?.onSelect?.params).toEqual([
      { name: 'date', type: 'any' },
      { name: 'info', type: 'object' },
    ]);
  });

  it('keeps deprecated render aliases with the correct replacements', () => {
    expect(props.dateFullCellRender).toMatchObject({
      deprecated: true,
      deprecatedMessage: '请使用 fullCellRender',
    });
    expect(props.dateCellRender).toMatchObject({
      deprecated: true,
      deprecatedMessage: '请使用 cellRender',
    });
    expect(props.monthFullCellRender).toMatchObject({
      deprecated: true,
      deprecatedMessage: '请使用 fullCellRender',
    });
    expect(props.monthCellRender).toMatchObject({
      deprecated: true,
      deprecatedMessage: '请使用 cellRender',
    });
  });

  it('accepts visual date-cell template children', () => {
    expect(calendarContract.children).toMatchObject({
      type: 'nodes',
    });
    expect(calendarContract.children?.description).toContain('calendarDate');
    expect(calendarContract.children?.description).toContain('calendarInfo');
    expect(calendarContract.children?.description).toContain('originNode');
  });
});
