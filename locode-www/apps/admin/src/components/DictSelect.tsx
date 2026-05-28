import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { dictApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { DictOption } from '@/store/types';
import type { CommonSelectOption, DictSelectProps } from './types';

const EMPTY_DISABLED: unknown[] = [];
const TOP_UNIT_DICTS = ['UT', 'DT', 'RT', 'ST', 'PR', 'relType'];
const inflightRequests = new Map<string, Promise<DictOption[]>>();

function hasValue(list: unknown[], value: unknown): boolean {
  return list.some((item) => String(item) === String(value));
}

function normalizeOption(item: CommonSelectOption | DictOption): CommonSelectOption {
  const next = item as CommonSelectOption & DictOption;
  const value = next.value ?? next.dataCode;
  const label = next.label ?? next.dataValue;

  return {
    ...next,
    value,
    label,
  };
}

function optionOrder(item: CommonSelectOption): number {
  return Number((item as CommonSelectOption & DictOption).dataOrder ?? 0);
}

function optionText(options: CommonSelectOption[], value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => optionText(options, item))
      .filter(Boolean)
      .join('，');
  }

  const item = options.find((next) => String(next.value) === String(value));
  return String(item?.label ?? value ?? '');
}

export default function DictSelect({
  catalogCode = '',
  readonly = false,
  disabledOption = EMPTY_DISABLED,
  options,
  value,
  ...props
}: DictSelectProps) {
  const dict = useStore((state) => state.dict);
  const userInfo = useStore((state) => state.userInfo);
  const setDict = useStore((state) => state.setDict);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const needTopUnit = TOP_UNIT_DICTS.includes(catalogCode);
  const catalogKey = needTopUnit ? (topUnit ? `${topUnit}-${catalogCode}` : '') : catalogCode;
  const cachedOptions = dict[catalogKey];
  const [remoteOptions, setRemoteOptions] = useState<DictOption[]>([]);
  const disabledKey = useMemo(
    () => disabledOption.map((item) => String(item)).join('\u0001'),
    [disabledOption],
  );

  useEffect(() => {
    if (options) return;
    if (!catalogKey) {
      setRemoteOptions([]);
      return;
    }
    if (cachedOptions?.length) {
      setRemoteOptions([...cachedOptions]);
      return;
    }

    let existing = inflightRequests.get(catalogKey);
    if (!existing) {
      existing = dictApi.getDetail({ topUnit, catalogCode: catalogKey }).then((response) => {
        const payload = response?.data as { code?: number; data?: DictOption[] } | undefined;
        return payload?.code === 0 ? (payload.data ?? []) : [];
      }).finally(() => {
        inflightRequests.delete(catalogKey);
      });
      inflightRequests.set(catalogKey, existing);
    }

    existing.then((rows) => {
      setRemoteOptions(rows);
      if (rows.length) {
        setDict(catalogKey, rows);
      }
    });
  }, [cachedOptions, catalogKey, options, setDict, topUnit]);

  const computedOptions = useMemo<CommonSelectOption[]>(
    () => {
      const disabledValues = disabledKey ? disabledKey.split('\u0001') : [];

      return (options ?? remoteOptions)
        .map((item) => {
          const option = normalizeOption(item);
          return {
            ...option,
            disabled: option.disabled || hasValue(disabledValues, option.value),
          };
        })
        .sort((prev, next) => optionOrder(prev) - optionOrder(next));
    },
    [disabledKey, options, remoteOptions],
  );

  if (readonly) return <span>{optionText(computedOptions, value)}</span>;

  return (
    <Select
      allowClear
      showSearch
      optionFilterProp="label"
      popupMatchSelectWidth={false}
      {...props}
      value={value}
      options={computedOptions}
    />
  );
}
