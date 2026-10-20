/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hashFile, writeChecksums } from './package-jituo-offline.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const profile = 'ubuntu22.04-existing-docker';
export const runtimeBaseline = { os: 'Ubuntu 22.04', architecture: 'amd64', dockerVersion: '28.3.2', dockerClientBuild: '578ccf6', composeVersion: '2.24.7', source: 'customer-provided' };

export function verifyBase(base) {
  for (const name of ['.env', 'data', 'state', 'backups', 'host-packages']) {
    if (fs.existsSync(path.join(base, name))) throw new Error(`Use the verified existing-Docker base without private state or host packages: ${name}`);
  }
  const entries = fs.readFileSync(path.join(base, 'SHA256SUMS'), 'utf8').trim().split(/\r?\n/);
  const names = new Set();
  for (const entry of entries) {
    const match = /^([a-f0-9]{64})  (.+)$/.exec(entry);
    if (!match) throw new Error('Malformed base checksum');
    const target = path.resolve(base, match[2]);
    if (path.isAbsolute(match[2]) || !target.startsWith(`${base}${path.sep}`) || names.has(match[2]) || !fs.lstatSync(target).isFile() || hashFile(target) !== match[1]) throw new Error(`Base verification failed: ${match[2]}`);
    names.add(match[2]);
  }
  for (const required of ['release.json', 'release.env', 'images/all.tar', 'images.tsv', 'image-descriptors.tsv', 'compose.yml', 'env.example', 'install.sh', 'config/application-jituo.yaml', 'lib/probe.mjs', 'bin/locode.sh']) {
    if (!names.has(required)) throw new Error(`Unchecksummed required base file: ${required}`);
  }
  const release = JSON.parse(fs.readFileSync(path.join(base, 'release.json'), 'utf8'));
  if (release.platform !== 'linux/amd64' || release.images.length !== 5 || release.delivery?.profile !== 'ubuntu26.04-existing-docker') throw new Error('Expected verified five-image Ubuntu26 existing-Docker baseline');
  return release;
}

export function refreshManifest(output) {
  for (const name of ['.env', 'data', 'state', 'backups', 'host-packages']) if (fs.existsSync(path.join(output, name))) throw new Error(`Private or forbidden delivery path: ${name}`);
  const release = JSON.parse(fs.readFileSync(path.join(output, 'release.json'), 'utf8'));
  if (release.delivery?.profile !== profile) throw new Error('Wrong delivery profile');
  if (hashFile(path.join(output, 'images/all.tar')) !== release.delivery.imageArchiveSHA256) throw new Error('Image archive changed');
  release.delivery.deploymentSources = ['bin/locode.sh', 'compose.yml', 'config/application-jituo.yaml', 'env.example', 'release.env', 'docs/installation.md'].map(name => ({ path: name, sha256: hashFile(path.join(output, name)) }));
  release.delivery.deploymentFingerprint = createHash('sha256').update(JSON.stringify(release.delivery.deploymentSources)).digest('hex');
  fs.writeFileSync(path.join(output, 'release.json'), `${JSON.stringify(release, null, 2)}\n`);
  return writeChecksums(output);
}

export function createUbuntu22({ base, output }) {
  base = path.resolve(base); output = path.resolve(output);
  if (output === base || output.startsWith(`${base}${path.sep}`) || fs.existsSync(output)) throw new Error('Use a new output directory separate from the base');
  const release = verifyBase(base);
  fs.mkdirSync(output, { recursive: true });
  for (const item of ['images', 'third-party', 'images.tsv', 'image-descriptors.tsv', 'install.sh']) fs.cpSync(path.join(base, item), path.join(output, item), { recursive: true });
  for (const item of ['bin', 'config', 'lib', 'compose.yml', 'env.example']) fs.cpSync(path.join(root, 'docker/jituo', item), path.join(output, item), { recursive: true });
  fs.mkdirSync(path.join(output, 'docs'));
  fs.mkdirSync(path.join(output, 'verification'));
  fs.cpSync(path.join(base, 'verification'), path.join(output, 'verification/baseline-ubuntu26'), { recursive: true });
  const manual = path.resolve(root, '../document/operations/Description/jituo-ubuntu22-existing-docker.md');
  for (const name of ['README.zh-CN.md', 'docs/installation.md']) fs.copyFileSync(manual, path.join(output, name));
  const releaseEnv = fs.readFileSync(path.join(base, 'release.env'), 'utf8').replace(/^TARGET_HOST_PROFILE=.*\r?\n?/gm, '').trim();
  fs.writeFileSync(path.join(output, 'release.env'), `${releaseEnv}\nTARGET_HOST_PROFILE=${profile}\n`);
  release.createdAt = new Date().toISOString();
  release.hostPackages = { mode: 'existing-docker-only', supplied: false, os: 'Ubuntu 22.04', architecture: 'amd64', customerDockerVersion: '28.3.2', customerDockerBuild: '578ccf6', customerComposeVersion: '2.24.7' };
  release.delivery = { id: '0.1.67-ubuntu22.04-existing-docker-r1-20261020', profile, runtimeBaseline, baseReleaseSHA256: hashFile(path.join(base, 'release.json')), imagesRebuilt: false, imageArchiveSHA256: hashFile(path.join(output, 'images/all.tar')), documentationRevision: 1 };
  release.sourceNotice += ' Ubuntu22 delivery reuses the exact five baseline images. Its adapted installer, environment requirements and documentation are recorded separately under delivery. No Docker/Compose executable or host deb is supplied. Business defects listed in the acceptance report are unchanged.';
  fs.writeFileSync(path.join(output, 'release.json'), `${JSON.stringify(release, null, 2)}\n`);
  fs.writeFileSync(path.join(output, '包内容与运行环境.md'), `# 济拓 Ubuntu 22.04 离线安装资料\n\n交付日期：2026-10-20。首次安装，业务镜像版本0.1.67，架构amd64/x86_64。客户环境为Ubuntu22.04、Docker28.3.2（build 578ccf6）、Docker Compose v2.24.7。已有Docker版，不携带或安装主机Docker/Compose/deb，不升级或重启现有Docker。\n\n| 内容 | 用途 |\n| --- | --- |\n| images/all.tar | 后台、Web、Agent、MySQL8.4、Redis7.4五个固定linux/amd64镜像 |\n| install.sh、bin/locode.sh、lib/ | 安装、初始化、检查、启停、备份恢复、诊断 |\n| compose.yml、config/ | Compose2.24.7支持的编排及后台配置，只暴露Web默认8088 |\n| env.example | configure生成现场私密.env的模板；内网模型按约定以后配置 |\n| release.*、images.tsv、image-descriptors.tsv、SHA256SUMS | 发布身份、镜像身份、目标环境与完整性校验 |\n| docs/、01-安装手册.pdf | 详细安装、现场参数、初始账号和运维说明 |\n| verification/、02-验证手册.pdf | 兼容性验证结果、现场验收步骤及待办；baseline-*为历史证据 |\n| third-party/ | 镜像内第三方版本和已有许可材料 |\n\n将安装归档及同名.sha256放在实施用户主目录，按01-安装手册.pdf校验并安装。安装目录示例/opt/jituo-locode，至少10GiB可用空间为安装下限，正式容量按业务安排。现场.env的LOCODE_PUBLIC_ORIGIN填写客户实际来源，不能沿用测试机IP。\n\n宿主机无需JDK、Maven、Node.js、pnpm或Python。默认admin和jituo-admin选择个人登录；随机口令只在安装后服务器私密state/credentials.json。不要把.env、state、data、backups放入分发包。\n\n当前为安装验证交付候选，四项既有业务问题仍待修复，完整业务验收尚未通过。客户实机内核、systemd/整机重启、真实内网模型及客户业务以验证手册的待验项为准。\n`);
  fs.writeFileSync(path.join(output, 'docs/site-handover.md'), `# 济拓 Ubuntu22.04 现场交接单\n\n环境：Ubuntu22.04/amd64；客户Docker28.3.2 build578ccf6，Composev2.24.7。核对实际服务端版本、端口、来源、容量和已有业务。\n\n- 安装目录、归档SHA256、release身份：现场填写，不记录口令。\n- 初始admin/jituo-admin：在服务器私密state/credentials.json交接，个人登录并保持验证码启用。\n- 租户配额和有效期：按合同核对，模板仅为初始样例。\n- 模型：以后配置内网地址、模型ID和私密密钥，验收对话/流式/工具调用。\n- 网页、权限、项目/页面/API/流程、文件、备份恢复及systemd/重启：按02-验证手册执行并填写结果。\n- 当前四项业务遗留：见verification/README.zh-CN.md，未修复不作完整功能放行。\n`);
  fs.writeFileSync(path.join(output, 'verification/README.zh-CN.md'), '# Ubuntu22.04验证结果待生成\n\n本文件必须由本轮实际兼容性验证结果替换，不得把baseline-*作为22.04实机已通过证明。\n');
  return { output, profile, checksumCount: refreshManifest(output) };
}

export function archiveUbuntu22(output) {
  output = path.resolve(output);
  const checksumCount = refreshManifest(output);
  const archive = `${output}.tar.gz`;
  if (fs.existsSync(archive)) throw new Error('Archive already exists; refusing to overwrite');
  execFileSync('tar', ['-czf', archive, '-C', path.dirname(output), path.basename(output)], { stdio: 'inherit' });
  const sha256 = hashFile(archive);
  fs.writeFileSync(`${archive}.sha256`, `${sha256}  ${path.basename(archive)}\n`);
  return { archive, sha256, bytes: fs.statSync(archive).size, checksumCount };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args[0] === '--archive' && args.length === 2) console.log(JSON.stringify(archiveUbuntu22(args[1]), null, 2));
    else if (args.length === 4 && args[0] === '--base' && args[2] === '--output') console.log(JSON.stringify(createUbuntu22({ base: args[1], output: args[3] }), null, 2));
    else throw new Error('Usage: --base <verified26dir> --output <new22dir> OR --archive <completed22dir>');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
