import { createEditorCoreDisplayError } from './i18n';

/** Compare document bodies, independently of revision counters and property order. */
export function sameFileContent(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) || Array.isArray(right))
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((value, index) => sameFileContent(value, right[index]))
    );
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;
  const keys = Object.keys(a).filter((key) => a[key] !== undefined);
  return (
    keys.length === Object.keys(b).filter((key) => b[key] !== undefined).length &&
    keys.every((key) => Object.hasOwn(b, key) && sameFileContent(a[key], b[key]))
  );
}

/** No merging: retain an edit, adopt a newer body, or ask for an explicit choice. */
export function getFileSaveAction(
  baseline: unknown,
  submitted: unknown,
  current: unknown,
): 'write' | 'adopt-current' | 'conflict' {
  if (sameFileContent(current, baseline)) return 'write';
  if (sameFileContent(submitted, baseline) || sameFileContent(submitted, current))
    return 'adopt-current';
  return 'conflict';
}

/** File CAS/body conflicts only; transport, auth and publication failures are unrelated. */
export function isFileSaveConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error)) return false;
  return [
    'WORKSPACE_SESSION_STALE',
    'AGENT_WRITE_CONFLICT',
    'WORKSPACE_LOCAL_REVISION_CHANGED',
  ].includes(String(error.code));
}

export function createFileSaveConflict(
  fileId: string,
  file = fileId,
): Error & { code: string; fileId: string } {
  return Object.assign(
    createEditorCoreDisplayError(
      `文件「${file}」保存冲突：本地编辑与最新已保存内容不同。未保存修改已保留，请比较后选择本地或服务器内容；关闭对话框不会丢弃本地编辑。`,
      'save.externalConflict',
      { file },
    ),
    { code: 'WORKSPACE_SESSION_STALE', fileId },
  );
}
