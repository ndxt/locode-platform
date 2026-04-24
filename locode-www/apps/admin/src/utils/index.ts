import { decode, encode } from 'js-base64';
import { message } from 'antd';
import { tableApi } from '@/api';
import type {
  BuildTreeOptions,
  CacheRecord,
  DisabledSubsOptions,
  FileIconInfo,
  FlatTreeOptions,
  SearchTreeOptions,
} from './types';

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
      const ok = /^[a-zA-Z][^\s@\u4e00-\u9fa5]*$/.test(text);
      if (!ok) {
        return Promise.reject(new Error(`${label}必须以字母开头且不能有@、空格、中文`));
      }
      break;
    }
    case 'password': {
      const ok =
        /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[!@#$%^&*()\-_+=[\]{};:'",.<>?/\\|~]).{8,}$/.test(
          text,
        );
      if (!ok) {
        return Promise.reject(new Error(`${label}至少为8位，包含数字、大小写字母、特殊字符`));
      }
      break;
    }
    case 'email': {
      const ok = /^\w+([-.+]\w+)*@\w+([-.]\w+)*\.\w+([-.]\w+)*$/.test(text);
      if (!ok) {
        return Promise.reject(new Error(`请输入正确的邮箱地址`));
      }
      break;
    }
    case 'phone': {
      const ok = /^(13[0-9]|14[57]|15[0-35-9]|17[0-35-9]|18[0-9])\d{8}$/.test(text);
      if (!ok) {
        return Promise.reject(new Error(`请输入正确的手机号`));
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

export function buildTree(data: any[], options: BuildTreeOptions = {}): any[] {
  if (!Array.isArray(data)) return [];
  const { key = 'key', parentKey = 'pid', subKey = 'children', cb = () => null } = options;

  return data.reduce((result: any[], node: any, index: number) => {
    const parent = data.find((item) => item?.[key] === node?.[parentKey]);
    if (parent) {
      if (!Array.isArray(parent[subKey])) parent[subKey] = [];
      parent[subKey].push(node);
    } else {
      result.push(node);
    }
    cb(node, index);
    return result;
  }, []);
}

export function requestFormData(data: unknown): unknown {
  if (!data || typeof data === 'string' || data instanceof FormData) return data;
  const params = new URLSearchParams();

  function append(prefix: string, value: unknown): void {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      value.forEach((item) => append(prefix, item));
      return;
    }
    if (typeof value === 'object') {
      Object.entries(value as Record<string, unknown>).forEach(([key, child]) => {
        append(prefix ? `${prefix}.${key}` : key, child);
      });
      return;
    }
    params.append(prefix, String(value));
  }

  Object.entries(data as Record<string, unknown>).forEach(([key, value]) => append(key, value));
  return params.toString();
}

export function getImgUrl(name: string): string {
  if (!name) return '';
  return new URL(`../image/${name}`, import.meta.url).href;
}

export function getFileIcon(type = ''): FileIconInfo {
  switch (type.toLowerCase()) {
    case 'jpg':
    case 'jpeg':
    case 'png':
    case 'bmp':
      return { icon: 'FileImageOutlined', color: '#08979c' };
    case 'doc':
    case 'docx':
      return { icon: 'FileWordOutlined', color: '#096dd9' };
    case 'xls':
    case 'xlsx':
    case 'xlsm':
    case 'csv':
      return { icon: 'FileExcelOutlined', color: '#389e0d' };
    case 'ppt':
    case 'pptx':
    case 'pps':
    case 'pot':
    case 'ppa':
      return { icon: 'FilePptOutlined', color: '#eb703b' };
    case 'pdf':
      return { icon: 'FilePdfOutlined', color: '#cf1322' };
    case 'txt':
      return { icon: 'FileTextOutlined', color: '#000000cc' };
    case 'zip':
    case 'rar':
    case 'iso':
      return { icon: 'FileZipOutlined', color: '#531dab' };
    default:
      return { icon: 'FileOutlined', color: '#7e96c6' };
  }
}

export function formatDate(value: unknown, type = 'D'): string {
  if (!value) return '';
  const date = new Date(value as string | number | Date);
  if (Number.isNaN(date.getTime())) return '';

  const pad = (next: number): string => String(next).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const h = pad(date.getHours());
  const min = pad(date.getMinutes());
  const s = pad(date.getSeconds());

  switch (type) {
    case 'D':
      return `${y}-${m}-${d}`;
    case 'T':
      return `${y}-${m}-${d} ${h}:${min}:${s}`;
    case 'H':
      return `${h}:${min}:${s}`;
    default:
      return '';
  }
}

export function getRandomString(): string {
  const randomNumber = Math.floor(1000 + Math.random() * 9000);
  const randomLetters = Array.from({ length: 3 }, () => {
    const randomCharCode = Math.floor(Math.random() * 26) + 97;
    return String.fromCharCode(randomCharCode);
  }).join('');
  return `${randomNumber}@${randomLetters}`;
}

export function getRandomPassword(length = 8): string {
  const size = Math.max(length, 8);
  const lowercase = 'abcdefghijklmnopqrstuvwxyz';
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const numbers = '0123456789';
  const specials = '!@#$%^&*?';
  const allChars = lowercase + uppercase + numbers + specials;

  const passwordArray = [
    lowercase[Math.floor(Math.random() * lowercase.length)],
    uppercase[Math.floor(Math.random() * uppercase.length)],
    numbers[Math.floor(Math.random() * numbers.length)],
    specials[Math.floor(Math.random() * specials.length)],
  ];

  for (let index = 4; index < size; index += 1) {
    passwordArray.push(allChars[Math.floor(Math.random() * allChars.length)]);
  }

  for (let index = passwordArray.length - 1; index > 0; index -= 1) {
    const nextIndex = Math.floor(Math.random() * (index + 1));
    [passwordArray[index], passwordArray[nextIndex]] = [
      passwordArray[nextIndex],
      passwordArray[index],
    ];
  }

  return passwordArray.join('');
}

export function flatTree(data: any[], options: FlatTreeOptions = {}): any[] {
  if (!Array.isArray(data)) return [];
  const { subKey = 'children', cb = () => null } = options;

  return data.reduce((result: any[], node: any) => {
    const copyNode = { ...node };
    delete copyNode[subKey];
    result.push(copyNode);
    if (Array.isArray(node?.[subKey]) && node[subKey].length) {
      result.push(...flatTree(node[subKey], options));
    }
    cb(copyNode);
    return result;
  }, []);
}

export function disabledSubs(data: any[], options: DisabledSubsOptions = {}): void {
  if (!Array.isArray(data)) return;
  const { pid = [], key = 'key', parentKey = 'parentKey', cb = () => null } = options;

  data.forEach((node) => {
    if (pid.includes(node?.[parentKey])) {
      node.disabled = true;
      disabledSubs(data, { ...options, pid: [node?.[key]] });
    }
    cb(node);
  });
}

export function bottoming(id: string): void {
  const container = document.getElementById(id);
  const table = container?.getElementsByClassName('ant-table-body');
  window.setTimeout(() => {
    table?.[0]?.scrollTo({
      top: table[0].scrollHeight,
      behavior: 'smooth',
    });
  }, 0);
}

export async function translate(labelName: string, topUnit: string): Promise<string> {
  if (!labelName) {
    message.error('名称不能为空');
    return '';
  }

  const response = await tableApi.translate({ topUnit, labelName });
  const payload = response?.data as { code?: number; data?: { left?: string } } | undefined;
  if (payload?.code === 0) {
    return payload.data?.left ?? '';
  }
  return '';
}
