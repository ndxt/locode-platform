import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const scriptPath = path.resolve(here, '../../../../scripts/check-dde-operator-manifest.mjs');
const repoRoot = path.resolve(here, '../../../..');

describe('DDE operator manifest alignment', () => {
  it('is up to date with no drift between backend, gateway and fixtures', () => {
    // 直接运行校验脚本：manifest 漂移时脚本以非零退出，execFileSync 抛错使测试失败，
    // 检查真正参与注册、生成与运行验证的三个来源。
    const output = execFileSync('node', [scriptPath], {
      encoding: 'utf8',
      cwd: repoRoot,
    });
    expect(output).toContain('DDE operator manifest is up to date.');
    // 后端具体算子与七种控制类型共同构成当前运行时算子清单。
    expect(output).toContain('backend=91');
    expect(output).toContain('runtime=98');
  });
});
