import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import Select, { type SelectProps } from 'antd/es/select';
import Spin from 'antd/es/spin';
import TreeSelect, { type TreeSelectProps } from 'antd/es/tree-select';
import Typography from 'antd/es/typography';
import {
  LocodeSystemPickerDirectory,
  type LocodeUnitOption,
  type LocodeUserOption,
} from './system-picker-directory';

const defaultFetcher: typeof fetch = (...args) => globalThis.fetch(...args);

interface SystemPickerRuntimeContextValue {
  fetcher: typeof fetch;
  topUnit?: string | undefined;
  directory?: LocodeSystemPickerDirectory | undefined;
}

const SystemPickerRuntimeContext = createContext<SystemPickerRuntimeContextValue>({
  fetcher: defaultFetcher,
});

export interface SystemPickerRuntimeProviderProps {
  fetcher: typeof fetch;
  topUnit?: string | undefined;
  children: ReactNode;
}

export function SystemPickerRuntimeProvider({
  fetcher,
  topUnit,
  children,
}: SystemPickerRuntimeProviderProps) {
  const normalizedTopUnit = topUnit?.trim();
  const directory = useMemo(
    () =>
      normalizedTopUnit
        ? new LocodeSystemPickerDirectory(fetcher, normalizedTopUnit)
        : undefined,
    [fetcher, normalizedTopUnit],
  );
  const value = useMemo(
    () => ({
      fetcher,
      ...(normalizedTopUnit ? { topUnit: normalizedTopUnit } : {}),
      ...(directory ? { directory } : {}),
    }),
    [directory, fetcher, normalizedTopUnit],
  );
  return (
    <SystemPickerRuntimeContext.Provider value={value}>
      {children}
    </SystemPickerRuntimeContext.Provider>
  );
}

type PickerMode = 'multiple';
type PickerValue = string | string[];

interface CommonPickerProps {
  value?: PickerValue | undefined;
  defaultValue?: PickerValue | undefined;
  onChange?: ((value: PickerValue) => void) | undefined;
  mode?: PickerMode | undefined;
  allowClear?: boolean | undefined;
  showSearch?: boolean | undefined;
  disabled?: boolean | undefined;
  placeholder?: ReactNode;
  topUnit?: string | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
}

export interface UserPickerProps
  extends CommonPickerProps,
    Omit<
      SelectProps,
      | 'value'
      | 'defaultValue'
      | 'onChange'
      | 'mode'
      | 'options'
      | 'loading'
      | 'status'
      | 'notFoundContent'
      | keyof CommonPickerProps
    > {}

export interface UnitPickerProps
  extends CommonPickerProps,
    Omit<
      TreeSelectProps,
      | 'value'
      | 'defaultValue'
      | 'onChange'
      | 'multiple'
      | 'treeData'
      | 'loading'
      | 'status'
      | 'notFoundContent'
      | keyof CommonPickerProps
    > {}

export const UserPicker = forwardRef<any, UserPickerProps>(function UserPicker(
  {
    value,
    defaultValue,
    onChange,
    mode,
    allowClear = true,
    showSearch = true,
    disabled = false,
    placeholder = '请选择人员',
    topUnit,
    className,
    style,
    ...rest
  },
  ref,
) {
  const directory = useSystemPickerDirectory(topUnit);
  const { options, loading, error } = useDirectoryOptions('user', directory);
  const selectOptions = useMemo(
    () =>
      options.map((option) => ({
        ...option,
        label: (
          <span>
            <span>{option.userName ?? option.label}</span>
            {option.loginName ? (
              <Typography.Text type="secondary" style={{ marginInlineStart: 8 }}>
                {option.loginName}
              </Typography.Text>
            ) : null}
          </span>
        ),
      })),
    [options],
  );
  return (
    <>
      <Select
        {...rest}
        {...(className ? { className } : {})}
        {...(style ? { style } : {})}
        ref={ref}
        value={value}
        defaultValue={defaultValue}
        {...(mode ? { mode } : {})}
        allowClear={allowClear}
        showSearch={showSearch}
        disabled={disabled || Boolean(error)}
        placeholder={placeholder}
        options={selectOptions}
        optionFilterProp="searchText"
        loading={loading}
        {...(error ? { status: 'error' as const } : {})}
        notFoundContent={pickerEmptyContent(loading, error)}
        onChange={(nextValue) => onChange?.(normalizePickerValue(nextValue, mode))}
      />
      {error ? <PickerError message={error} /> : null}
    </>
  );
});

export const UnitPicker = forwardRef<any, UnitPickerProps>(function UnitPicker(
  {
    value,
    defaultValue,
    onChange,
    mode,
    allowClear = true,
    showSearch = true,
    disabled = false,
    placeholder = '请选择机构',
    topUnit,
    className,
    style,
    ...rest
  },
  ref,
) {
  const directory = useSystemPickerDirectory(topUnit);
  const { options, loading, error } = useDirectoryOptions('unit', directory);
  return (
    <>
      <TreeSelect
        {...rest}
        {...(className ? { className } : {})}
        {...(style ? { style } : {})}
        ref={ref}
        value={value}
        defaultValue={defaultValue}
        multiple={mode === 'multiple'}
        allowClear={allowClear}
        showSearch={showSearch}
        disabled={disabled || Boolean(error)}
        placeholder={placeholder}
        treeData={options}
        treeNodeFilterProp="searchText"
        loading={loading}
        {...(error ? { status: 'error' as const } : {})}
        notFoundContent={pickerEmptyContent(loading, error)}
        onChange={(nextValue) => onChange?.(normalizePickerValue(nextValue, mode))}
      />
      {error ? <PickerError message={error} /> : null}
    </>
  );
});

function useSystemPickerDirectory(
  requestedTopUnit?: string,
): LocodeSystemPickerDirectory | undefined {
  const context = useContext(SystemPickerRuntimeContext);
  const normalizedTopUnit = requestedTopUnit?.trim() || context.topUnit;
  return useMemo(() => {
    if (!normalizedTopUnit) return undefined;
    if (normalizedTopUnit === context.topUnit && context.directory) return context.directory;
    return new LocodeSystemPickerDirectory(context.fetcher, normalizedTopUnit);
  }, [context.directory, context.fetcher, context.topUnit, normalizedTopUnit]);
}

function useDirectoryOptions(
  kind: 'user',
  directory: LocodeSystemPickerDirectory | undefined,
): {
  options: LocodeUserOption[];
  loading: boolean;
  error?: string | undefined;
};
function useDirectoryOptions(
  kind: 'unit',
  directory: LocodeSystemPickerDirectory | undefined,
): {
  options: LocodeUnitOption[];
  loading: boolean;
  error?: string | undefined;
};
function useDirectoryOptions(
  kind: 'user' | 'unit',
  directory: LocodeSystemPickerDirectory | undefined,
) {
  const [state, setState] = useState<{
    options: Array<LocodeUserOption | LocodeUnitOption>;
    loading: boolean;
    error?: string | undefined;
  }>({ options: [], loading: true });

  useEffect(() => {
    let active = true;
    setState({ options: [], loading: true });
    if (!directory) {
      setState({ options: [], loading: false, error: '缺少租户上下文，无法加载系统目录。' });
      return () => {
        active = false;
      };
    }
    const request = kind === 'user' ? directory.listUsers() : directory.listUnits();
    void request
      .then((options) => {
        if (active) setState({ options, loading: false });
      })
      .catch((error) => {
        if (active) {
          setState({
            options: [],
            loading: false,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [directory, kind]);

  return state;
}

function normalizePickerValue(value: unknown, mode?: PickerMode): PickerValue {
  if (mode === 'multiple') {
    return Array.isArray(value) ? value.map(String) : value == null ? [] : [String(value)];
  }
  return value == null ? '' : String(value);
}

function pickerEmptyContent(loading: boolean, error?: string): ReactNode {
  if (loading) return <Spin size="small" />;
  if (error) {
    return (
      <Typography.Text type="danger" role="alert">
        {error}
      </Typography.Text>
    );
  }
  return '暂无数据';
}

function PickerError({ message }: { message: string }) {
  return (
    <Typography.Text
      type="danger"
      role="alert"
      style={{ display: 'block', fontSize: 12, marginTop: 4 }}
    >
      {message}
    </Typography.Text>
  );
}
