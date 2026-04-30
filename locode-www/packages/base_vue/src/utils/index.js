import crypto from 'crypto-js';
import qs from 'qs';
import { encode, decode } from 'js-base64';
import { message } from 'ant-design-vue';
import { tableApi } from '@/api';

export { default as checkRule } from './rules';
export { getDB, setDB, delDB, keysDB, clearDB } from './db';

export function getDeviceFingerprint() {
  const ua = navigator.userAgent;
  let os = 'Other';
  if (/Windows/i.test(ua)) {
    os = 'Win';
  } else if (/HarmonyOS/i.test(ua)) {
    os = 'Harmony';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
  } else if (/iPhone/i.test(ua)) {
    os = 'iOS';
  } else if (/iPad/i.test(ua)) {
    os = 'iPadOS';
  } else if (/Mac OS X/i.test(ua)) {
    os = 'macOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }
  let browser = 'Other';
  if (/Edg\//i.test(ua)) {
    browser = 'Edge';
  } else if (/OPR|Opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/Firefox/i.test(ua)) {
    browser = 'Firefox';
  } else if (/Chrome/i.test(ua)) {
    browser = 'Chrome';
  } else if (/Safari/i.test(ua)) {
    browser = 'Safari';
  } else if (/MSIE|Trident/i.test(ua)) {
    browser = 'IE';
  } else if (/MicroMessenger/i.test(ua)) {
    browser = 'WeChat';
  }
  const data = [
    ua,
    screen.width + 'x' + screen.height,
    window.devicePixelRatio,
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    navigator.language,
    navigator.hardwareConcurrency,
    navigator.platform,
  ].join('|');
  let hash = 0;
  for (let i = 0; i < data.length; i++) {
    hash = ((hash << 5) - hash + data.charCodeAt(i)) | 0;
  }
  return os + '_' + browser + '_' + Math.abs(hash).toString(36);
}

export function getCache(name) {
  const cache = localStorage.getItem('locode2_store') || '{}';
  return name ? JSON.parse(cache)[name] : JSON.parse(cache);
}
export function setCache(name, value = {}) {
  if (!name) return;
  const cache = getCache() || {};
  cache[name] = ['string', 'number', 'boolean'].includes(typeof value)
    ? value
    : { ...cache[name], ...value };
  localStorage.setItem('locode2_store', JSON.stringify(cache));
}
export function delCache(name, key = '') {
  if (!name) return;
  const cache = getCache() || {};
  key ? delete cache[name]?.[key] : delete cache[name];
  localStorage.setItem('locode2_store', JSON.stringify(cache));
}
export function requestFormData(data) {
  if (!data || typeof data === 'string') return data;
  return qs
    .stringify(data, {
      encodeValuesOnly: true,
    })
    .replace(/\[([a-zA-Z_][a-zA-Z0-9_]*)\]/g, '.$1');
}
export function aesEncrypt(word) {
  let srcs = crypto.enc.Utf8.parse(word);
  let encrypted = crypto.AES.encrypt(srcs, key, {
    iv: iv,
    mode: crypto.mode.CBC,
    padding: crypto.pad.Pkcs7,
  });
  return encrypted.ciphertext.toString(crypto.enc.Base64);
}
export function aesDecrypt(word) {
  let encryptedHexStr = crypto.enc.Hex.parse(word);
  let srcs = crypto.enc.Base64.stringify(encryptedHexStr);
  let decrypt = crypto.AES.decrypt(srcs, key, {
    iv: iv,
    mode: crypto.mode.CBC,
    padding: crypto.pad.Pkcs7,
  });
  let decryptedStr = decrypt.toString(crypto.enc.Utf8);
  return decryptedStr.toString();
}
export function getSecret(value) {
  return window.$AESLogin ? aesDecrypt(value) : decode(value);
}
export function setSecret(value) {
  return window.$AESLogin ? aesEncrypt(value) : encode(value);
}
export function getImgUrl(name) {
  if (!name) return;
  return new URL(`../image/${name}`, import.meta.url).href;
}
export function getFileIcon(type = '') {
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
    case 'xlss':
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
export function formatDate(value, type = 'D') {
  if (!value) return '';
  const date = new Date(value);
  const y = date.getFullYear();
  const m = date.getMonth() + 1 < 10 ? `0${date.getMonth() + 1}` : date.getMonth() + 1;
  const d = date.getDate() < 10 ? `0${date.getDate()}` : date.getDate();
  const H = date.getHours() < 10 ? `0${date.getHours()}` : date.getHours();
  const M = date.getMinutes() < 10 ? `0${date.getMinutes()}` : date.getMinutes();
  const S = date.getSeconds() < 10 ? `0${date.getSeconds()}` : date.getSeconds();
  switch (type) {
    case 'D':
      return `${y}-${m}-${d}`;
    case 'T':
      return `${y}-${m}-${d} ${H}:${M}:${S}`;
    case 'H':
      return `${H}:${M}:${S}`;
    default:
      return '';
  }
}
export function getRandomString() {
  const randomNumber = Math.floor(1000 + Math.random() * 9000);
  const randomLetters = Array.from({ length: 3 }, () => {
    const randomCharCode = Math.floor(Math.random() * 26) + 97;
    return String.fromCharCode(randomCharCode);
  }).join('');
  return `${randomNumber}@${randomLetters}`;
}
export function getRandomPassword(length = 8) {
  // 确保长度至少为8
  if (length < 8) length = 8;
  // 定义字符集
  const lowercase = 'abcdefghijklmnopqrstuvwxyz';
  const uppercase = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const numbers = '0123456789';
  const specials = '!@#$%^&*?';
  // 所有字符集
  const allChars = lowercase + uppercase + numbers + specials;
  // 确保包含至少一个字符从每个类别
  const passwordArray = [
    lowercase[Math.floor(Math.random() * lowercase.length)],
    uppercase[Math.floor(Math.random() * uppercase.length)],
    numbers[Math.floor(Math.random() * numbers.length)],
    specials[Math.floor(Math.random() * specials.length)],
  ];
  // 填充剩余字符
  for (let i = 4; i < length; i++) {
    passwordArray.push(allChars[Math.floor(Math.random() * allChars.length)]);
  }
  // 打乱顺序
  for (let i = passwordArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [passwordArray[i], passwordArray[j]] = [passwordArray[j], passwordArray[i]];
  }
  // 返回密码字符串
  return passwordArray.join('');
}
export function searchTree(data, keyword, options = {}) {
  if (!Array.isArray(data)) return [];
  // 空关键字时返回原始数据
  if (!keyword) return data;
  const { keys = ['label'], subKey = 'children' } = options;
  const result = [];
  data.forEach((node) => {
    let isMatch = false;
    // 检查当前节点是否匹配
    keys.forEach((v) => {
      if (
        node[v] &&
        typeof node[v] === 'string' &&
        node[v].toLowerCase().includes(keyword.toLowerCase())
      ) {
        isMatch = true;
      }
    });
    // 检查子节点
    const copyNode = Object.assign({}, node);
    if (node[subKey] && node[subKey].length) {
      const filterChildren = searchTree(node[subKey], keyword, options);
      if (filterChildren.length) {
        isMatch = true;
        copyNode[subKey] = filterChildren;
      } else {
        // 如果子节点没有匹配项，删除children属性
        delete copyNode[subKey];
      }
    }
    // 如果当前节点匹配或子节点有匹配，保留该节点
    if (isMatch) {
      result.push(copyNode);
    }
  });
  return result;
}
export function flatTree(data, options = {}) {
  if (!Array.isArray(data)) return [];
  const { subKey = 'children', cb = () => null } = options;
  return data.reduce((result, node) => {
    const copyNode = Object.assign({}, node);
    delete copyNode[subKey];
    result.push(copyNode);
    if (node[subKey] && node[subKey].length) {
      result.push(...flatTree(node[subKey], options));
    }
    cb(copyNode);
    return result;
  }, []);
}
export function sortByOrderInd(data) {
  if (!Array.isArray(data)) return [];
  return data
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const leftOrder =
        left.item?.orderInd === null || left.item?.orderInd === ''
          ? NaN
          : Number(left.item?.orderInd);
      const rightOrder =
        right.item?.orderInd === null || right.item?.orderInd === ''
          ? NaN
          : Number(right.item?.orderInd);
      const leftHasOrder = Number.isFinite(leftOrder);
      const rightHasOrder = Number.isFinite(rightOrder);
      if (leftHasOrder && rightHasOrder && leftOrder !== rightOrder) {
        return leftOrder - rightOrder;
      }
      if (leftHasOrder !== rightHasOrder) {
        return leftHasOrder ? -1 : 1;
      }
      return left.index - right.index;
    })
    .map(({ item }) => item);
}
export function buildTree(data, options = {}) {
  if (!Array.isArray(data)) return [];
  const { key = 'key', parentKey = 'pid', subKey = 'children', cb = () => null } = options;
  return data.reduce((result, node, index) => {
    const parent = data.find((f) => f[key] === node[parentKey]);
    if (parent) {
      parent[subKey] ? parent[subKey].push(node) : (parent[subKey] = [node]);
    } else {
      result.push(node);
    }
    cb(node, index);
    return result;
  }, []);
}

export function disabledSubs(data, options = {}) {
  if (!data || !Array.isArray(data)) return;
  const { pid = [], key = 'key', parentKey = 'parentKey', cb = () => null } = options;
  data.forEach((v) => {
    if (pid.includes(v[parentKey])) {
      v.disabled = true;
      disabledSubs(data, { ...options, pid: [v[key]] });
    }
    cb(v);
  });
}
export function bottoming(id) {
  const table = document.getElementById(id).getElementsByClassName('ant-table-body');
  setTimeout(() => {
    table[0].scrollTo({
      top: table[0].scrollHeight,
      behavior: 'smooth',
    });
  }, 0);
}
export async function translate(labelName, topUnit) {
  if (!labelName) {
    message.error('名称不能为空');
    return '';
  }
  const { code, data } = await tableApi.translate({
    topUnit,
    labelName,
  });
  if (code === 0) {
    return data.left;
  }
}
/**
 * 后台 tableDesign 格式 → LF graphData 格式
 */
export function toLFGraphData(data) {
  if (!data) return { nodes: [], edges: [] };
  return {
    nodes: (data.tables || []).map(({ info = {}, extends: ext = {} }) => ({
      ...ext,
      properties: {
        tableId: info.tableId || '',
        tableName: info.tableName || '',
        tableLabelName: info.tableLabelName || '',
        tableTag: ext.tableTag || '',
        tableComment: info.tableComment || '',
        metadataJson: info.metadataJson || { columns: [], indexes: [] },
        publishStatus: info.publishStatus || '',
      },
    })),
    edges: (data.relations || []).map(({ info = {}, extends: ext = {} }) => ({
      ...ext,
      properties: {
        relationName: info.relationName || '',
        relationComment: info.relationComment || '',
        referenceColumns: info.referenceColumns || [],
        syncToMetadata: info.syncToMetadata || false,
      },
    })),
  };
}
/**
 * LF graphData 格式 → 后台 tableDesign 格式
 */
export function fromLFGraphData(data) {
  if (!data) return { tables: [], relations: [] };
  const tables = (data.nodes || []).map(({ id, type, x, y, properties = {} }) => {
    return {
      info: {
        tableId: properties.tableId || '',
        tableName: properties.tableName || '',
        tableLabelName: properties.tableLabelName || '',
        tableComment: properties.tableComment || '',
        metadataJson: properties.metadataJson || { columns: [], indexes: [] },
        publishStatus: properties.publishStatus || '',
      },
      extends: {
        id,
        type,
        x,
        y,
        tableTag: properties.tableTag || '',
      },
    };
  });
  const relations = (data.edges || []).map(
    ({ id, type, sourceNodeId, targetNodeId, properties = {}, ...rest }) => ({
      info: {
        relationName: properties.relationName || '',
        relationComment: properties.relationComment || '',
        referenceColumns: properties.referenceColumns || [],
        syncToMetadata: properties.syncToMetadata || false,
      },
      extends: { id, type, sourceNodeId, targetNodeId, ...rest },
    }),
  );
  return { tables, relations };
}
