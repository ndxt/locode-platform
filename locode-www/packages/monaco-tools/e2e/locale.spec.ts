import { expect, test } from '@playwright/test';

test('switches an existing Monaco editor, open menu and find widget without replacing editing state', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => { errors.push(error.message); console.log('Monaco page error:', error.message); });
  await page.goto('/e2e/locale.html');
  await page.waitForFunction(() => Boolean((window as any).localeTest));
  await page.evaluate(() => {
    const editor = (window as any).localeTest.editor;
    (window as any).originalEditor = editor;
    (window as any).originalModel = editor.getModel();
    editor.setSelection({ startLineNumber: 1, startColumn: 7, endLineNumber: 1, endColumn: 10 });
    editor.executeEdits('locale-test', [{ range: { startLineNumber: 2, startColumn: 1, endLineNumber: 2, endColumn: 1 }, text: '// unsaved\n' }]);
    editor.pushUndoStop();
    (window as any).originalSelection = editor.getSelection();
    (window as any).localeChangeEdits = 0;
    editor.onDidChangeModelContent(() => (window as any).localeChangeEdits++);
    editor.focus();
    editor.trigger('locale-test', 'editor.action.showContextMenu', {});
  });
  await expect(page.getByRole('menuitem', { name: /^命令面板/ })).toBeVisible();
  await page.evaluate(() => (window as any).localeTest.changeLanguage('en-US'));
  await expect(page.getByRole('menuitem', { name: /^Command Palette/ })).toBeVisible();
  expect(await page.evaluate(() => (window as any).localeTest.editor.getSelection())).toEqual(
    await page.evaluate(() => (window as any).originalSelection),
  );
  expect(await page.evaluate(() => (window as any).localeChangeEdits)).toBe(0);
  await page.keyboard.press('Escape');
  await page.evaluate(() => (window as any).localeTest.editor.trigger('locale-test', 'actions.find', {}));
  await expect(page.getByPlaceholder('Find', { exact: true })).toBeVisible();
  await page.getByPlaceholder('Find', { exact: true }).fill('raw');
  await page.evaluate(() => (window as any).localeTest.changeLanguage('zh-CN'));
  await expect(page.getByPlaceholder('查找', { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder('查找', { exact: true })).toHaveValue('raw');
  await expect(page.getByRole('button', { name: /^下一个匹配项/ })).toBeVisible();
  expect(await page.evaluate(() => (window as any).localeChangeEdits)).toBe(0);
  const state = await page.evaluate(async () => {
    const editor = (window as any).localeTest.editor;
    const sameEditor = editor === (window as any).originalEditor;
    const sameModel = editor.getModel() === (window as any).originalModel;
    const unsaved = editor.getValue().includes('// unsaved');
    await editor.getModel().undo();
    return { sameEditor, sameModel, unsaved, restored: !editor.getValue().includes('// unsaved'), raw: editor.getValue().includes('业务数据 source English') };
  });
  expect(state).toEqual({ sameEditor: true, sameModel: true, unsaved: true, restored: true, raw: true });
  expect(errors).toEqual([]);
});
