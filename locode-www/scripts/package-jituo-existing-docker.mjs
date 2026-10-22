/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hashFile, writeChecksums } from './package-jituo-offline.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const profile = 'ubuntu26.04-existing-docker';

export function packageExistingDocker({ base, output, archive = true }) {
  base = path.resolve(base);
  output = path.resolve(output);
  if (output === base || output.startsWith(`${base}${path.sep}`)) throw new Error('Output must be separate from the base release.');
  if (fs.existsSync(output)) throw new Error('Output already exists; use a new directory.');
  const entries = fs.readFileSync(path.join(base, 'SHA256SUMS'), 'utf8').trim().split(/\r?\n/);
  for (const entry of entries) {
    const match = /^([a-f0-9]{64})  (.+)$/.exec(entry);
    if (!match) throw new Error('Malformed base checksum.');
    const target = path.resolve(base, match[2]);
    if (!target.startsWith(`${base}${path.sep}`) || !fs.lstatSync(target).isFile() || hashFile(target) !== match[1]) throw new Error(`Base verification failed: ${match[2]}`);
  }
  for (const item of ['.env', 'data', 'state', 'backups']) if (fs.existsSync(path.join(base, item))) throw new Error('Base contains private runtime content.');
  const baseRelease = JSON.parse(fs.readFileSync(path.join(base, 'release.json'), 'utf8'));
  if (baseRelease.platform !== 'linux/amd64' || baseRelease.images.length !== 5) throw new Error('Expected five amd64 release images.');
  fs.mkdirSync(output, { recursive: true });
  const excluded = new Set(['host-packages', 'verification', 'docs', 'README.zh-CN.md', '包内容与运行环境.md', 'SHA256SUMS', 'release.json']);
  for (const item of fs.readdirSync(base)) {
    if (!excluded.has(item)) fs.cpSync(path.join(base, item), path.join(output, item), { recursive: true });
  }
  fs.mkdirSync(path.join(output, 'docs'), { recursive: true });
  fs.mkdirSync(path.join(output, 'verification'), { recursive: true });
  fs.cpSync(path.join(base, 'verification'), path.join(output, 'verification/baseline-ubuntu24'), { recursive: true });
  const manual = path.resolve(root, '../document/operations/Description/jituo-ubuntu26-existing-docker.md');
  fs.copyFileSync(manual, path.join(output, 'README.zh-CN.md'));
  fs.copyFileSync(manual, path.join(output, 'docs/installation.md'));
  const handover = fs.readFileSync(path.join(base, 'docs/site-handover.md'), 'utf8').replaceAll('24.04', '26.04（已有 Docker 版）');
  fs.writeFileSync(path.join(output, 'docs/site-handover.md'), handover);
  fs.copyFileSync(path.join(root, 'docker/jituo/bin/locode.sh'), path.join(output, 'bin/locode.sh'));
  const releaseEnv = fs.readFileSync(path.join(base, 'release.env'), 'utf8').replace(/^TARGET_HOST_PROFILE=.*\r?\n/gm, '');
  fs.writeFileSync(path.join(output, 'release.env'), `${releaseEnv.trim()}\nTARGET_HOST_PROFILE=${profile}\n`);
  const deploymentSources = ['bin/locode.sh', 'compose.yml', 'config/application-jituo.yaml', 'env.example', 'release.env', 'docs/installation.md'].map(name => ({ path: name, sha256: hashFile(path.join(output, name)) }));
  const deploymentFingerprint = createHash('sha256').update(JSON.stringify(deploymentSources)).digest('hex');
  const release = {
    ...baseRelease,
    createdAt: new Date().toISOString(),
    hostPackages: { mode: 'existing-docker-only', supplied: false, os: 'Ubuntu 26.04', architecture: 'amd64', observedDockerVersion: '29.7.2', observedComposeVersion: '5.5.0' },
    delivery: { profile, documentationRevision: 3, baseReleaseSHA256: hashFile(path.join(base, 'release.json')), deploymentFingerprint, deploymentSources, imagesRebuilt: false, imageArchiveSHA256: hashFile(path.join(output, 'images/all.tar')) },
    sourceNotice: `${baseRelease.sourceNotice} This Ubuntu 26.04 existing-Docker delivery reuses the exact base business images; delivery.deploymentSources separately records the adapted installer and manual. No Ubuntu 24.04 host packages are supplied.`,
  };
  fs.writeFileSync(path.join(output, 'release.json'), `${JSON.stringify(release, null, 2)}\n`);
  fs.writeFileSync(path.join(output, '包内容与运行环境.md'), `# 济拓离线包：Ubuntu 26.04 已有 Docker 版\n\n本包用于 Ubuntu 26.04 / amd64 的首次安装，要求已有可用 Docker Engine 与 Compose。本次测试主机的版本为 Ubuntu 26.04.1、Docker 29.7.2、Compose 5.5.0。宿主机无需 JDK、Maven、Node 或 pnpm。默认入口端口8088，安装下限10GiB空闲磁盘，正式容量按工作量规划。\n\n**本版不包含主机 Docker 安装包，不可用于未安装 Docker 的空白主机，也不混入 Ubuntu 24.04 deb。** 现有 Docker、系统服务及其他项目容器保留。\n\n| 内容 | 用途 |\n| --- | --- |\n| images/all.tar | 后台、Web、Node Agent、MySQL8.4、Redis7.4 五个固定镜像 |\n| compose.yml、config/ | 独立项目服务编排、后台配置与持久化 |\n| bin/locode.sh、install.sh、lib/ | 预检、镜像导入、初始化、检查、启停、备份恢复、诊断 |\n| release.json、release.env、images.tsv、image-descriptors.tsv | 业务镜像与派生部署包的来源、身份和系统适配档案 |\n| env.example | 现场私密参数模板；configure生成.env和随机DB/Redis密码 |\n| docs/installation.md、README.zh-CN.md | 本版详细安装手册，含解压及校验命令 |\n| docs/site-handover.md | 现场交接与待验收项目 |\n| verification/ | 本轮实际主机验收与问题记录；baseline-ubuntu24是先前专项证据，不代替26.04验收 |\n| third-party/ | 原业务镜像第三方版本及已有许可声明 |\n| SHA256SUMS | 全部静态交付文件的完整性校验 |\n\n严格按[本版手册](docs/installation.md)先核对环境、校验归档、解压到专用目录、校验包内文件，再configure并编辑.env，最后执行sudo bash install.sh。现场来源填写 http://192.168.137.58:8088，默认账号admin和jituo-admin，初始化后随机口令仅保存在私密state/credentials.json。模型参数留空，后续另配并验收。\n\n安装过程中产生.env、state/、data/、backups/，均含私密配置或数据，不属于公共分发包。服务器整机重启与客户内网模型仍须另行验收；本轮不重启全局Docker或其他既有容器。\n`);
  fs.writeFileSync(path.join(output, 'verification/README.zh-CN.md'), `# Ubuntu 26.04 实机验收\n\n本版按既有 Docker 条件制作，原始24.04包在目标主机经归档及文件校验后于OS预检正确退出，未创建业务容器。\n\n目标：192.168.137.58，Ubuntu26.04.1 / x86_64，Docker29.7.2 / Compose5.5.0。初始现有3个容器保持运行，8088空闲。23项安装/打包专项测试通过，含按发布清单限定OS及拒绝私密配置绕过。\n\n当前新包实机安装与浏览器验收尚待执行，实际结果将追加到本目录；不得把baseline-ubuntu24证据当成26.04结果。内网模型暂不配置，整机/全局Docker重启不在本次有其他业务容器的测试动作内。\n`);
  const checksumCount = writeChecksums(output);
  if (archive) {
    execFileSync('tar', ['-czf', `${output}.tar.gz`, '-C', path.dirname(output), path.basename(output)], { stdio: 'inherit' });
    fs.writeFileSync(`${output}.tar.gz.sha256`, `${hashFile(`${output}.tar.gz`)}  ${path.basename(output)}.tar.gz\n`);
  }
  return { output, archive: archive ? `${output}.tar.gz` : null, profile, checksumCount, deploymentFingerprint };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = { archive: true };
    for (let index = 2; index < process.argv.length; index++) {
      const arg = process.argv[index];
      if (arg === '--no-archive') options.archive = false;
      else if (arg === '--base' || arg === '--output') options[arg.slice(2)] = process.argv[++index];
      else throw new Error(`Unknown argument: ${arg}`);
    }
    if (!options.base || !options.output) throw new Error('Usage: node scripts/package-jituo-existing-docker.mjs --base <verified-base-directory> --output <new-directory> [--no-archive]');
    console.log(JSON.stringify(packageExistingDocker(options), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
