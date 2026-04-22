import { decode, encode } from 'js-base64';
import type { BuildTreeOptions, CacheRecord, SearchTreeOptions } from './types';

const CACHE_KEY = 'locode2_store';

export function getCacheRecord(): CacheRecord {
  const raw = localStorage.getItem(CACHE_KEY) || '{}';
  try {
    return JSON.parse(raw) as CacheRecord;
  } catch {
    return {};
  }
}

export function getCache<T = unknown>(name: string): T | undefined {
  return getCacheRecord()[name] as T | undefined;
}

export function setCache(name: string, value: unknown): void {
  if (!name) return;
  const cache = getCacheRecord();
  const isScalar = ['string', 'number', 'boolean'].includes(typeof value);
  if (isScalar) {
    cache[name] = value;
  } else {
    const prev = cache[name] as Record<string, unknown> | undefined;
    cache[name] = {
      ...(prev ?? {}),
      ...((value ?? {}) as Record<string, unknown>),
    };
  }
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
}

export function delCache(name: string, key = ''): void {
  if (!name) return;
  const cache = getCacheRecord();
  if (key) {
    const target = (cache[name] as Record<string, unknown>) ?? {};
    delete target[key];
    cache[name] = target;
  } else {
    delete cache[name];
  }
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
}

export function checkRule(type: string, value: unknown, label = '字段'): Promise<true> {
  const text = String(value ?? '').trim();
  if (!text) {
    return Promise.reject(new Error(`${label}不能为空`));
  }

  switch (type) {
    case 'loginName': {
      const ok = /^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(text);
      if (!ok) {
        return Promise.reject(new Error(`${label}需以字母开头，4-32位字母数字下划线`));
      }
      break;
    }
    case 'password': {
      const ok = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z\d]).{8,64}$/.test(text);
      if (!ok) {
        return Promise.reject(new Error(`${label}需8-64位，且包含字母、数字、特殊字符`));
      }
      break;
    }
    default:
      break;
  }

  return Promise.resolve(true);
}

export function getDeviceFingerprint(): string {
  const ua = navigator.userAgent;
  let os = 'Other';
  if (/Windows/i.test(ua)) os = 'Win';
  else if (/HarmonyOS/i.test(ua)) os = 'Harmony';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone/i.test(ua)) os = 'iOS';
  else if (/iPad/i.test(ua)) os = 'iPadOS';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Other';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR|Opera/i.test(ua)) browser = 'Opera';
  else if (/Firefox/i.test(ua)) browser = 'Firefox';
  else if (/Chrome/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';
  else if (/MSIE|Trident/i.test(ua)) browser = 'IE';
  else if (/MicroMessenger/i.test(ua)) browser = 'WeChat';

  const data = [
    ua,
    `${screen.width}x${screen.height}`,
    window.devicePixelRatio,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    navigator.language,
    navigator.hardwareConcurrency,
    navigator.platform,
  ].join('|');

  let hash = 0;
  for (let i = 0; i < data.length; i += 1) {
    hash = ((hash << 5) - hash + data.charCodeAt(i)) | 0;
  }
  return `${os}_${browser}_${Math.abs(hash).toString(36)}`;
}

export function setSecret(value: string): string {
  return encode(value ?? '');
}

export function getSecret(value: string): string {
  try {
    return decode(value ?? '');
  } catch {
    return value ?? '';
  }
}

export function searchTree(data: any[], keyword: string, options: SearchTreeOptions = {}): any[] {
  if (!Array.isArray(data)) return [];
  if (!keyword) return data;

  const { keys = ['label'], subKey = 'children' } = options;
  const lower = keyword.toLowerCase();

  const result: any[] = [];
  data.forEach((node) => {
    let matched = false;
    keys.forEach((key) => {
      const value = node?.[key];
      if (typeof value === 'string' && value.toLowerCase().includes(lower)) {
        matched = true;
      }
    });

    const copyNode = { ...node };
    if (Array.isArray(node?.[subKey]) && node[subKey].length) {
      const children = searchTree(node[subKey], keyword, options);
      if (children.length) {
        matched = true;
        copyNode[subKey] = children;
      } else {
        delete copyNode[subKey];
      }
    }

    if (matched) {
      result.push(copyNode);
    }
  });

  return result;
}

export function buildTree(
  data: any[],
  options: BuildTreeOptions = {},
): any[] {
  if (!Array.isArray(data)) return [];
  const { key = 'key', parentKey = 'pid', subKey = 'children' } = options;

  return data.reduce((result: any[], node: any) => {
    const parent = data.find((item) => item?.[key] === node?.[parentKey]);
    if (parent) {
      if (!Array.isArray(parent[subKey])) parent[subKey] = [];
      parent[subKey].push(node);
    } else {
      result.push(node);
    }
    return result;
  }, []);
}
