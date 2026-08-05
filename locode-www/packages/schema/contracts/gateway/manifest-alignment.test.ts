import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const scriptPath = path.resolve(here, '../../../../scripts/check-dde-operator-manifest.mjs');
const repoRoot = path.resolve(here, '../../../..');

describe('DDE operator manifest alignment', () => {
  it('is up to date with no drift between backend, gateway, fixtures and prompt', () => {
    // 直接运行校验脚本：manifest 漂移时脚本以非零退出，execFileSync 抛错使测试失败，
    // 从而把四源对齐纳入 vitest 红线。
    const output = execFileSync('node', [scriptPath], {
      encoding: 'utf8',
      cwd: repoRoot,
    });
    expect(output).toContain('DDE operator manifest is up to date.');
    // 阶段 2 后三个新原语已注册，后端具体算子数为 85、运行时类型 92。
    expect(output).toContain('backend=85');
    expect(output).toContain('runtime=92');
  });
});
