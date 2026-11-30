import { resolve } from 'node:path';

export const optionEnvironment = {
  Url: 'MOBILE_SHELL_URL',
  ApplicationId: 'MOBILE_SHELL_APPLICATION_ID',
  AppName: 'MOBILE_SHELL_APP_NAME',
  VersionName: 'MOBILE_SHELL_VERSION_NAME',
  VersionCode: 'MOBILE_SHELL_VERSION_CODE',
  OutputDir: 'MOBILE_SHELL_OUTPUT_DIR',
  Keystore: 'MOBILE_SHELL_STORE_FILE',
  StorePassword: 'MOBILE_SHELL_STORE_PASSWORD',
  KeyAlias: 'MOBILE_SHELL_KEY_ALIAS',
  KeyPassword: 'MOBILE_SHELL_KEY_PASSWORD',
  ApiUrl: 'MOBILE_SHELL_API_URL',
  H5Url: 'MOBILE_SHELL_H5_URL',
  RuntimeApplicationId: 'MOBILE_SHELL_RUNTIME_APPLICATION_ID',
  EntryPageId: 'MOBILE_SHELL_ENTRY_PAGE_ID',
  Architectures: 'MOBILE_SHELL_ARCHITECTURES',
};

export function httpUrl(value, name = 'Url') {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} 必须是完整的 HTTP(S) URL`);
  }
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(`${name} 只接受 HTTP(S)，不能包含账号密码、查询参数或片段`);
  }
  return url.href.replace(/\/+$/, '');
}

export function parseOptions(args, env, appRoot, version) {
  const values = Object.fromEntries(
    Object.entries(optionEnvironment).map(([key, name]) => [key, env[name]]),
  );
  for (let i = 0; i < args.length; i += 2) {
    const name = args[i].replace(/^-{1,2}/, '');
    if (!Object.hasOwn(optionEnvironment, name) || !args[i + 1] || args[i + 1].startsWith('-')) {
      throw new Error(`未知参数或缺少参数值：${args[i]}`);
    }
    values[name] = args[i + 1];
  }
  values.Url = httpUrl(values.Url);
  values.ApplicationId ||= 'net.locode.mobileshell';
  const javaKeywords = new Set(
    'abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null _'.split(
      ' ',
    ),
  );
  if (
    !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(values.ApplicationId) ||
    values.ApplicationId.length > 150 ||
    values.ApplicationId.split('.').some((part) => javaKeywords.has(part))
  ) {
    throw new Error(
      'ApplicationId 必须是至少两段的小写 Android 包名，例如 com.centit.locode.shenbi',
    );
  }
  values.AppName ||= 'Locode';
  if (values.AppName.length > 80 || /[\x00-\x1f\\"'&<>@?]/.test(values.AppName))
    throw new Error('AppName 包含 Android 资源不支持的字符或超过 80 字符');
  values.VersionName ||= version;
  if (!/^[0-9][a-zA-Z0-9._-]{0,49}$/.test(values.VersionName))
    throw new Error('VersionName 格式无效');
  values.VersionCode ||= '1';
  if (
    !/^\d+$/.test(values.VersionCode) ||
    Number(values.VersionCode) < 1 ||
    Number(values.VersionCode) > 2100000000
  )
    throw new Error('VersionCode 必须是 1 到 2100000000 的整数');
  values.OutputDir = resolve(appRoot, values.OutputDir || 'output/apk');
  for (const name of ['ApiUrl', 'H5Url'])
    if (values[name]) values[name] = httpUrl(values[name], name);
  const signing = ['Keystore', 'StorePassword', 'KeyAlias', 'KeyPassword'];
  if (signing.some((key) => values[key]) && !signing.every((key) => values[key]))
    throw new Error('正式签名必须同时提供 Keystore、StorePassword、KeyAlias、KeyPassword');
  if (values.Keystore) values.Keystore = resolve(values.Keystore);
  if (
    values.Architectures &&
    !/^(armeabi-v7a|arm64-v8a|x86|x86_64)(,(armeabi-v7a|arm64-v8a|x86|x86_64))*$/.test(
      values.Architectures,
    )
  )
    throw new Error('Architectures 必须是逗号分隔的 Android ABI');
  for (const name of ['RuntimeApplicationId', 'EntryPageId'])
    if (values[name] && !/^[a-zA-Z0-9_-]+$/.test(values[name]))
      throw new Error(`${name} 仅接受字母、数字、下划线和横线`);
  return values;
}

// Read declarative Vite public values only. Never execute downloaded JavaScript.
export function readPublishedPaths(source) {
  const result = {};
  for (const [key, name] of [
    ['ApiUrl', 'VITE_LOCODE_API_PREFIX'],
    ['H5Url', 'VITE_APPLICATIONS_PUBLIC_BASE'],
  ]) {
    const matches = [
      ...source.matchAll(new RegExp(`${name}["']?\\s*:\\s*["']([^"'\\\\]+)["']`, 'g')),
    ];
    const values = [...new Set(matches.map((match) => match[1]))];
    if (values.length > 1) throw new Error(`网页存在多个 ${name}，请显式指定 ${key}`);
    if (values.length) result[key] = values[0];
  }
  return result;
}

export async function discoverDeployment(options, fetchText) {
  if (options.ApiUrl && options.H5Url) return options;
  const html = await fetchText(options.Url);
  const paths = readPublishedPaths(html);
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)];
  for (const [, src] of scripts.slice(0, 8)) {
    const assetUrl = new URL(src, `${options.Url}/`);
    if (assetUrl.origin !== new URL(options.Url).origin) continue;
    Object.assign(paths, readPublishedPaths(await fetchText(assetUrl.href)));
    if ((options.ApiUrl || paths.ApiUrl) && (options.H5Url || paths.H5Url)) break;
  }
  for (const key of ['ApiUrl', 'H5Url']) {
    if (!options[key] && paths[key])
      options[key] = httpUrl(new URL(paths[key], `${options.Url}/`).href, key);
    if (!options[key])
      throw new Error(`无法从网页发布配置识别 ${key}，请通过 -ApiUrl 和 -H5Url 指定实际地址`);
  }
  return options;
}
