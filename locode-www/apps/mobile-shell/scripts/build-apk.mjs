import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  closeSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverDeployment, parseOptions } from './build-apk-options.mjs';

const appRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(join(appRoot, 'package.json'));
const pkg = JSON.parse(readFileSync(join(appRoot, 'package.json'), 'utf8'));
const lockPath = join(appRoot, '.apk-build.lock');
let locked = false;
try {
  const options = parseOptions(process.argv.slice(2), process.env, appRoot, pkg.version);
  if (options.Keystore && !existsSync(options.Keystore)) throw new Error('Keystore 文件不存在');
  try {
    closeSync(openSync(lockPath, 'wx'));
    locked = true;
  } catch {
    throw new Error(
      '另一个 APK 构建正在运行；若进程已退出，删除 apps/mobile-shell/.apk-build.lock 后重试',
    );
  }
  const deployment = await discoverDeployment(options, async (url) => {
    let response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(30000) });
    } catch (error) {
      throw new Error(`读取 ${url} 失败：${error.cause?.code || error.message}`);
    }
    if (!response.ok) throw new Error(`读取网页配置失败：HTTP ${response.status}`);
    const body = await response.text();
    if (body.length > 20 * 1024 * 1024) throw new Error('网页配置资源超过 20 MiB');
    return body;
  });
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    // Reuse cached Expo template metadata before contacting npm on every prebuild.
    npm_config_prefer_offline: 'true',
    // Ignore workstation .env files; release inputs must come from this invocation.
    EXPO_NO_DOTENV: '1',
    EXPO_PUBLIC_MOBILE_SHELL_URL: deployment.Url,
    EXPO_PUBLIC_MOBILE_SHELL_API_URL: deployment.ApiUrl,
    EXPO_PUBLIC_MOBILE_SHELL_H5_URL: deployment.H5Url,
    EXPO_PUBLIC_MOBILE_SHELL_VERSION: options.VersionName,
    EXPO_PUBLIC_MOBILE_SHELL_RUNTIME_APPLICATION_ID: options.RuntimeApplicationId || 'Pntkpkaw',
    EXPO_PUBLIC_MOBILE_SHELL_ENTRY_PAGE_ID: options.EntryPageId || '',
    ORG_GRADLE_PROJECT_mobileShellApplicationId: options.ApplicationId,
    ORG_GRADLE_PROJECT_mobileShellAppName: options.AppName,
    ORG_GRADLE_PROJECT_mobileShellVersionName: options.VersionName,
    ORG_GRADLE_PROJECT_mobileShellVersionCode: options.VersionCode,
    MOBILE_SHELL_STORE_FILE: options.Keystore || '',
    MOBILE_SHELL_STORE_PASSWORD: options.StorePassword || '',
    MOBILE_SHELL_KEY_ALIAS: options.KeyAlias || '',
    MOBILE_SHELL_KEY_PASSWORD: options.KeyPassword || '',
  };
  if (options.Architectures)
    env.ORG_GRADLE_PROJECT_reactNativeArchitectures = options.Architectures;
  console.log(
    `环境：${deployment.Url}\nAPI：${deployment.ApiUrl}\nH5：${deployment.H5Url}\nAndroid 包名：${options.ApplicationId}`,
  );
  console.log(
    options.Keystore ? '签名：使用指定 keystore' : '签名：沿用工程 release 配置（默认 debug 签名）',
  );
  const run = (command, args, cwd = appRoot) => {
    const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`构建步骤失败，退出码 ${result.status}`);
  };
  const androidRoot = join(appRoot, 'android');
  const appGradle = join(androidRoot, 'app/build.gradle');
  const nativeReady =
    existsSync(appGradle) &&
    readFileSync(appGradle, 'utf8').includes('apply from: "../../scripts/android-release.gradle"');
  // Reuse the current native project, including any existing release signing.
  // Bootstrap only a fresh/unconfigured checkout; allow explicit native regeneration.
  if (!nativeReady || env.MOBILE_SHELL_PREBUILD === '1') {
    run(process.execPath, [
      require.resolve('expo/bin/cli'),
      'prebuild',
      '--platform',
      'android',
      '--no-install',
      '--template',
      'expo-template-bare-minimum@sdk-56',
    ]);
  } else {
    console.log('复用已配置的 Android 工程；原生图标/插件配置变化后需重新 prebuild');
  }
  const gradleArgs = [':app:assembleRelease', '--console=plain', '--max-workers=4'];
  if (env.MOBILE_SHELL_GRADLE_OFFLINE === '1') gradleArgs.push('--offline');
  if (process.platform === 'win32') {
    // Only fixed arguments enter cmd.exe. All caller values travel in env.
    run('cmd.exe', ['/d', '/c', 'gradlew.bat', ...gradleArgs], androidRoot);
  } else {
    run('sh', ['./gradlew', ...gradleArgs], androidRoot);
  }
  const releaseDir = join(androidRoot, 'app/build/outputs/apk/release');
  const metadata = JSON.parse(readFileSync(join(releaseDir, 'output-metadata.json'), 'utf8'));
  const artifact = metadata.elements.find((item) => item.filters.length === 0);
  if (
    metadata.applicationId !== options.ApplicationId ||
    !artifact ||
    artifact.versionName !== options.VersionName ||
    Number(artifact.versionCode) !== Number(options.VersionCode)
  )
    throw new Error('APK 元数据与构建参数不符');
  mkdirSync(options.OutputDir, { recursive: true });
  const fileName = `${options.ApplicationId}-${options.VersionName}-${options.VersionCode}-release.apk`;
  const apkPath = join(options.OutputDir, fileName);
  copyFileSync(join(releaseDir, artifact.outputFile), apkPath);
  const bytes = readFileSync(apkPath);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const report = {
    url: deployment.Url,
    apiUrl: deployment.ApiUrl,
    h5Url: deployment.H5Url,
    applicationId: options.ApplicationId,
    appName: options.AppName,
    runtimeApplicationId: env.EXPO_PUBLIC_MOBILE_SHELL_RUNTIME_APPLICATION_ID,
    versionName: options.VersionName,
    versionCode: Number(options.VersionCode),
    signing: options.Keystore ? 'provided-keystore' : 'project-default',
    architectures: options.Architectures || 'project-default',
    size: bytes.length,
    sha256,
    builtAt: new Date().toISOString(),
  };
  writeFileSync(`${apkPath}.json`, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    `APK：${apkPath}\n大小：${bytes.length} 字节（${(bytes.length / 1024 / 1024).toFixed(2)} MiB）\nSHA256：${sha256}`,
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (locked) unlinkSync(lockPath);
}
