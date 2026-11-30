/// <reference path="./crypto-js.d.ts" />
import sha256 from 'crypto-js/sha256';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { buildPlatformPageUrl, specialtyCenterPath } from '../../apps/documents/site-path';
import type { Host, Identity } from './types';

export const HostContext = createContext<Host | null>(null);
export function useHost() {
  const host = useContext(HostContext);
  if (!host) throw new Error('领域中心需要宿主提供 API。');
  return host;
}
export const Guest: Identity = { id: null, roles: [], actions: [] };
export const Account = createContext<Identity>(Guest);
export function url(page = '', params: Record<string, string | number | undefined> = {}) {
  const center = specialtyCenterPath(location.pathname) ?? buildPlatformPageUrl('specialty');
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== '') query.set(key, String(value));
  return center + (page ? '/' + page : '') + (query.size ? '?' + query : '');
}
function entrySearchParams() {
  const path = location.pathname.replace(/\/$/, '');
  if (path === url('search')) return location.search.slice(1);
  if (path === url('entry')) return new URLSearchParams(location.search).get('search') || '';
  return '';
}
export function entryUrl(entryId: string) {
  return url('entry', { entryId, search: entrySearchParams() });
}
export function returnToSearchUrl() {
  const params = entrySearchParams();
  return url('search') + (params ? '?' + params : '');
}
export function maintenanceUrl(params: Record<string, string | number | undefined> = {}) {
  const current = new URLSearchParams(location.search);
  const list: Record<string, string> = {};
  for (const key of ['status', 'from', 'to', 'page']) {
    const value = current.get(key);
    if (value) list[key] = value;
  }
  return url('manage', { ...list, ...params });
}
export function message(error: unknown) {
  return error instanceof Error ? error.message : '请求失败，请重新读取。';
}
export function format(value: unknown) {
  return JSON.stringify(value, null, 2);
}
export function PageTitle({ title }: { title: string }) {
  useEffect(() => {
    document.title = title === '领域中心' ? title : title + ' · 领域中心';
  }, [title]);
  return null;
}
export function Heading({
  title,
  children,
  className,
}: {
  title: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={className ? `heading ${className}` : 'heading'}>
      <PageTitle title={title} />
      <h1>{title}</h1>
      {children}
    </div>
  );
}
export function Alert({ children }: { children: ReactNode }) {
  return (
    <p className="notice error" role="alert">
      {children}
    </p>
  );
}
export function useQuery<T>(key: string, loader: (signal: AbortSignal) => Promise<T>) {
  const load = useRef(loader);
  load.current = loader;
  const [result, set] = useState<{ key: string; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    load.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) set({ key, data });
      },
      (error) => {
        if (!controller.signal.aborted) set({ key, error: message(error) });
      },
    );
    return () => controller.abort();
  }, [key]);
  return result?.key === key ? result : undefined;
}
export function Loading({ error }: { error?: string | undefined }) {
  return error ? <Alert>{error}</Alert> : <p role="status">正在读取…</p>;
}
export function randomId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}
interface WebOperations {
  last: string;
  pending: Record<string, string>;
}
const volatileOperations = new Map<string, WebOperations>();
function operationsKey(userId: string) {
  return 'locode:specialty:web-operations:' + userId;
}
function getWebOperations(userId: string): WebOperations {
  const inMemory = volatileOperations.get(userId);
  if (inMemory) return inMemory;
  try {
    const saved = sessionStorage.getItem(operationsKey(userId));
    if (saved) return JSON.parse(saved) as WebOperations;
  } catch {
    // The current page can still retry if the browser blocks tab storage.
  }
  return { last: '', pending: {} };
}
function saveWebOperations(userId: string, operations: WebOperations) {
  try {
    sessionStorage.setItem(operationsKey(userId), JSON.stringify(operations));
    volatileOperations.delete(userId);
  } catch {
    volatileOperations.set(userId, operations);
  }
}
export function lastWebOperationId(userId: string) {
  return getWebOperations(userId).last;
}
function beginWebOperation(userId: string, action: string, input: object) {
  const canonical = JSON.stringify([action, input], (_key, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, value[key]]),
    );
  });
  const digest = sha256(canonical).toString();
  const operations = getWebOperations(userId);
  const id = operations.pending[digest] ?? randomId();
  operations.pending[digest] = id;
  operations.last = id;
  saveWebOperations(userId, operations);
  return id;
}
export function completeWebOperation(userId: string, operationId: string) {
  const operations = getWebOperations(userId);
  for (const [digest, id] of Object.entries(operations.pending)) {
    if (id === operationId) {
      delete operations.pending[digest];
      saveWebOperations(userId, operations);
      return;
    }
  }
}
export function useWrite() {
  const host = useHost();
  const user = useContext(Account);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function write<T>(action: string, input: object, onSuccess: (value: T) => void) {
    if (inFlight.current || !user.id) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    let id: string | undefined;
    try {
      id = beginWebOperation(user.id, action, input);
      const result = await host.request<T>(action, { ...input, operationId: id });
      completeWebOperation(user.id, id);
      onSuccess(result);
    } catch (e) {
      setError(message(e) + (id ? '（操作编号 ' + id + '）' : ''));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  return { busy, error, write, setError };
}
export function SafeHttpLink({
  value,
  children = '公开原文',
}: {
  value?: string | undefined;
  children?: ReactNode;
}) {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password)
      return <a href={parsed.href}>{children}</a>;
  } catch {
    /* Other provenance remains readable. */
  }
  return null;
}
