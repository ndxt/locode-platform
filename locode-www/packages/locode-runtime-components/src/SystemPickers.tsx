import { runtimeComponentText } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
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
  LocodeOptionsClient,
  type LocodeOptionItem,
  type LocodeOptionQuery,
  type LocodeOptionSource,
} from './options-client';

const defaultFetcher: typeof fetch = (...args) => globalThis.fetch(...args);

interface SystemPickerRuntimeContextValue {
  fetcher: typeof fetch;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  client?: LocodeOptionsClient | undefined;
}

const SystemPickerRuntimeContext = createContext<SystemPickerRuntimeContextValue>({
  fetcher: defaultFetcher,
});

export interface SystemPickerRuntimeProviderProps {
  fetcher: typeof fetch;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  children: ReactNode;
}

export function SystemPickerRuntimeProvider({
  fetcher,
  applicationId,
  topUnit,
  children,
}: SystemPickerRuntimeProviderProps) {
  useCurrentLocale();
  const normalizedTopUnit = topUnit?.trim();
  const normalizedApplicationId = applicationId?.trim();
  const client = useMemo(
    () => new LocodeOptionsClient(fetcher, normalizedTopUnit ?? '', normalizedApplicationId),
    [fetcher, normalizedTopUnit, normalizedApplicationId],
  );
  const value = useMemo(
    () => ({
      fetcher,
      client,
      ...(normalizedApplicationId ? { applicationId: normalizedApplicationId } : {}),
      ...(normalizedTopUnit ? { topUnit: normalizedTopUnit } : {}),
    }),
    [client, fetcher, normalizedTopUnit, normalizedApplicationId],
  );
  return (
    <SystemPickerRuntimeContext.Provider value={value}>
      {children}
    </SystemPickerRuntimeContext.Provider>
  );
}

type PickerMode = 'multiple';
type PickerValue = string | string[];

interface PickerQueryBaseProps {
  keyword?: string | undefined;
  pageNo?: number | undefined;
  pageSize?: number | undefined;
}

interface SystemPickerQueryFilterProps {
  unitCode?: string | undefined;
  includeSubUnits?: boolean | undefined;
  formula?: string | undefined;
  formulaCode?: string | undefined;
  calcParams?: Record<string, unknown> | undefined;
}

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

type BaseSelectPickerProps = CommonPickerProps &
  PickerQueryBaseProps &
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
    | keyof PickerQueryBaseProps
  >;

type SystemSelectPickerProps = BaseSelectPickerProps & SystemPickerQueryFilterProps;

export interface DictionaryPickerProps extends BaseSelectPickerProps {
  catalogCode: string;
}

export interface UserPickerProps extends SystemSelectPickerProps {}

export interface UnitUserPickerProps extends SystemSelectPickerProps {
  unitCode?: string | undefined;
}

export interface UnitPickerProps
  extends
    CommonPickerProps,
    PickerQueryBaseProps,
    SystemPickerQueryFilterProps,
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
      | keyof PickerQueryBaseProps
      | keyof SystemPickerQueryFilterProps
    > {}

export const DictionaryPicker = forwardRef<any, DictionaryPickerProps>(function DictionaryPicker(
  { catalogCode, placeholder = runtimeComponentText('selectADictionaryValue'), ...props },
  ref,
) {
  useCurrentLocale();
  return (
    <OptionSelectPicker
      {...props}
      ref={ref}
      source="dictionary"
      catalogCode={catalogCode}
      placeholder={placeholder}
    />
  );
});

export const UserPicker = forwardRef<any, UserPickerProps>(function UserPicker(
  { placeholder = runtimeComponentText('selectAUser'), ...props },
  ref,
) {
  useCurrentLocale();
  return <OptionSelectPicker {...props} ref={ref} source="user" placeholder={placeholder} />;
});

export const UnitUserPicker = forwardRef<any, UnitUserPickerProps>(function UnitUserPicker(
  { unitCode, placeholder = runtimeComponentText('selectAnOrganizationMember'), ...props },
  ref,
) {
  useCurrentLocale();
  return (
    <OptionSelectPicker
      {...props}
      ref={ref}
      source="unitUser"
      unitCode={unitCode}
      placeholder={placeholder}
    />
  );
});

interface OptionSelectPickerProps extends BaseSelectPickerProps, SystemPickerQueryFilterProps {
  source: Exclude<LocodeOptionSource, 'unit'>;
  catalogCode?: string | undefined;
}

const OptionSelectPicker = forwardRef<any, OptionSelectPickerProps>(function OptionSelectPicker(
  {
    source,
    catalogCode,
    value,
    defaultValue,
    onChange,
    mode,
    allowClear = true,
    showSearch = true,
    disabled = false,
    placeholder,
    topUnit,
    className,
    style,
    keyword,
    unitCode,
    includeSubUnits,
    formula,
    formulaCode,
    calcParams,
    pageNo = 1,
    pageSize = 200,
    onSearch: externalOnSearch,
    ...rest
  },
  ref,
) {
  useCurrentLocale();
  const remoteKeyword = useRemoteSearchKeyword(keyword, externalOnSearch);
  const query = useMemo<LocodeOptionQuery>(
    () => ({
      source,
      ...(catalogCode ? { catalogCode } : {}),
      ...(remoteKeyword.value ? { keyword: remoteKeyword.value } : {}),
      ...(source !== 'dictionary' && unitCode ? { unitCode } : {}),
      ...(source !== 'dictionary' && includeSubUnits !== undefined ? { includeSubUnits } : {}),
      ...(source !== 'dictionary' && formula ? { formula } : {}),
      ...(source !== 'dictionary' && formulaCode ? { formulaCode } : {}),
      ...(source !== 'dictionary' && calcParams ? { calcParams } : {}),
      ...(pageNo !== undefined ? { pageNo } : {}),
      ...(pageSize !== undefined ? { pageSize } : {}),
    }),
    [
      calcParams,
      catalogCode,
      formula,
      formulaCode,
      includeSubUnits,
      pageNo,
      pageSize,
      remoteKeyword.value,
      source,
      unitCode,
    ],
  );
  const validationError =
    source === 'dictionary' && !catalogCode?.trim()
      ? runtimeComponentText('theDictionaryCodeIsMissingOptionsCannot')
      : source !== 'dictionary' && formula?.trim() && formulaCode?.trim()
        ? runtimeComponentText('aPermissionExpressionAndItsCodeCannot')
        : undefined;
  const { options, loading, error } = useOptionQuery(query, topUnit, validationError);
  const selectOptions = useMemo(
    () =>
      options.map((option) => ({
        value: option.value,
        label: option.label,
        searchText: option.searchText,
        ...(option.disabled !== undefined ? { disabled: option.disabled } : {}),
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
        filterOption={false}
        onSearch={(nextKeyword) => remoteKeyword.onSearch(nextKeyword)}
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
    placeholder = runtimeComponentText('selectAnOrganization'),
    topUnit,
    className,
    style,
    keyword,
    unitCode,
    includeSubUnits,
    formula,
    formulaCode,
    calcParams,
    pageNo = 1,
    pageSize = 200,
    onSearch: externalOnSearch,
    ...rest
  },
  ref,
) {
  useCurrentLocale();
  const remoteKeyword = useRemoteSearchKeyword(keyword, externalOnSearch);
  const query = useMemo<LocodeOptionQuery>(
    () => ({
      source: 'unit',
      ...(remoteKeyword.value ? { keyword: remoteKeyword.value } : {}),
      ...(unitCode ? { unitCode } : {}),
      ...(includeSubUnits !== undefined ? { includeSubUnits } : {}),
      ...(formula ? { formula } : {}),
      ...(formulaCode ? { formulaCode } : {}),
      ...(calcParams ? { calcParams } : {}),
      ...(pageNo !== undefined ? { pageNo } : {}),
      ...(pageSize !== undefined ? { pageSize } : {}),
    }),
    [
      calcParams,
      formula,
      formulaCode,
      includeSubUnits,
      pageNo,
      pageSize,
      remoteKeyword.value,
      unitCode,
    ],
  );
  const validationError =
    formula?.trim() && formulaCode?.trim()
      ? runtimeComponentText('aPermissionExpressionAndItsCodeCannot')
      : undefined;
  const { options, loading, error } = useOptionQuery(query, topUnit, validationError);
  const treeData = useMemo(() => buildUnitTreeData(options), [options]);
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
        treeData={treeData}
        treeNodeFilterProp="searchText"
        filterTreeNode={false}
        onSearch={(nextKeyword) => remoteKeyword.onSearch(nextKeyword)}
        loading={loading}
        {...(error ? { status: 'error' as const } : {})}
        notFoundContent={pickerEmptyContent(loading, error)}
        onChange={(nextValue) => onChange?.(normalizePickerValue(nextValue, mode))}
      />
      {error ? <PickerError message={error} /> : null}
    </>
  );
});

function useOptionClient(requestedTopUnit?: string): LocodeOptionsClient {
  const context = useContext(SystemPickerRuntimeContext);
  const topUnit = context.topUnit || requestedTopUnit?.trim() || '';
  return useMemo(() => {
    if (context.client && (context.applicationId || topUnit === (context.topUnit ?? ''))) {
      return context.client;
    }
    return new LocodeOptionsClient(context.fetcher, topUnit, context.applicationId);
  }, [topUnit, context.client, context.fetcher, context.topUnit, context.applicationId]);
}

function useOptionQuery(query: LocodeOptionQuery, topUnit?: string, validationError?: string) {
  const client = useOptionClient(topUnit);
  const queryKey = JSON.stringify(query);
  const [state, setState] = useState<{
    options: LocodeOptionItem[];
    loading: boolean;
    error?: string | undefined;
  }>({ options: [], loading: true });

  useEffect(() => {
    let active = true;
    setState({ options: [], loading: true });
    if (validationError) {
      setState({ options: [], loading: false, error: validationError });
      return () => {
        active = false;
      };
    }
    void client
      .query(query)
      .then((result) => {
        if (active) setState({ options: result.options, loading: false });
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
  }, [client, queryKey, validationError]);

  return state;
}

function useRemoteSearchKeyword(
  controlledKeyword: string | undefined,
  externalOnSearch: ((value: string) => void) | undefined,
) {
  const [pendingKeyword, setPendingKeyword] = useState(controlledKeyword?.trim() ?? '');
  const [debouncedKeyword, setDebouncedKeyword] = useState(controlledKeyword?.trim() ?? '');

  useEffect(() => {
    const nextKeyword = controlledKeyword?.trim();
    if (nextKeyword !== undefined) {
      setPendingKeyword(nextKeyword);
      setDebouncedKeyword(nextKeyword);
    }
  }, [controlledKeyword]);

  useEffect(() => {
    const timeout = globalThis.setTimeout(() => setDebouncedKeyword(pendingKeyword.trim()), 250);
    return () => globalThis.clearTimeout(timeout);
  }, [pendingKeyword]);

  return {
    value: controlledKeyword?.trim() ?? debouncedKeyword,
    onSearch: (nextKeyword: string) => {
      setPendingKeyword(nextKeyword);
      externalOnSearch?.(nextKeyword);
    },
  };
}

interface UnitTreeOption {
  value: string;
  key: string;
  title: string;
  label: string;
  disabled?: boolean;
  searchText: string;
  children?: UnitTreeOption[];
}

function buildUnitTreeData(options: LocodeOptionItem[]): UnitTreeOption[] {
  const nodes = new Map<string, UnitTreeOption>();
  options.forEach((option) => {
    nodes.set(option.value, {
      value: option.value,
      key: option.value,
      title: option.label,
      label: option.label,
      ...(option.disabled !== undefined ? { disabled: option.disabled } : {}),
      searchText: option.searchText,
      children: [],
    });
  });
  const roots: UnitTreeOption[] = [];
  options.forEach((option) => {
    const node = nodes.get(option.value)!;
    const parent =
      option.group && option.group !== option.value ? nodes.get(option.group) : undefined;
    if (parent && !hasUnitAncestor(nodes, parent, option.value, options)) {
      parent.children!.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots.map(removeEmptyUnitChildren);
}

function hasUnitAncestor(
  nodes: Map<string, UnitTreeOption>,
  start: UnitTreeOption,
  target: string,
  options: LocodeOptionItem[],
): boolean {
  const parentByValue = new Map(options.map((option) => [option.value, option.group]));
  const visited = new Set<string>();
  let current: UnitTreeOption | undefined = start;
  while (current && !visited.has(current.value)) {
    if (current.value === target) return true;
    visited.add(current.value);
    const parentCode = parentByValue.get(current.value);
    current = parentCode ? nodes.get(parentCode) : undefined;
  }
  return false;
}

function removeEmptyUnitChildren(option: UnitTreeOption): UnitTreeOption {
  const children = option.children?.map(removeEmptyUnitChildren) ?? [];
  return {
    value: option.value,
    key: option.key,
    title: option.title,
    label: option.label,
    ...(option.disabled !== undefined ? { disabled: option.disabled } : {}),
    searchText: option.searchText,
    ...(children.length > 0 ? { children } : {}),
  };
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
  return runtimeComponentText('noData');
}

function PickerError({ message }: { message: string }) {
  useCurrentLocale();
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
