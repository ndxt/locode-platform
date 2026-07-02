import { createRef, type ComponentProps } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PreviewToolbar } from './PreviewToolbar';

type PreviewToolbarProps = ComponentProps<typeof PreviewToolbar>;

const translations: Record<string, string> = {
  scenario: '场景',
  'aria.scenarioSwitch': '场景切换',
  'toolbar.save': '保存 (Ctrl+S)',
  'toolbar.saving': '保存中...',
  'toolbar.importJSON': '导入 JSON 文件',
  'toolbar.importFigmaSample': '导入 Figma',
  'toolbar.importFigmaPixel': '像素级还原',
  'toolbar.importFigmaEditable': '大概可编辑还原',
  'toolbar.exportJSON': '导出 JSON 文件',
  'toolbar.downloadMarkdown': '下载 Markdown 文件',
  'toolbar.undo': '撤销 (Ctrl+Z)',
  'toolbar.redo': '重做 (Ctrl+Shift+Z)',
};

function renderToolbar(overrides: Partial<PreviewToolbarProps> = {}) {
  const props: PreviewToolbarProps = {
    previewT: (key: string) => translations[key] ?? key,
    appMode: 'shell',
    activeScenario: 'user-management',
    scenarioOptions: [{ label: '用户管理场景', value: 'user-management' }],
    onActiveScenarioChange: vi.fn(),
    fileInputRef: createRef<HTMLInputElement>(),
    onImportJSONFile: vi.fn(),
    onImportFigmaSample: vi.fn(),
    onExportJSON: vi.fn(),
    isDirty: true,
    isSaving: false,
    canUndo: true,
    canRedo: true,
    shellGenerationLock: false,
    onSave: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    ...overrides,
  };

  render(<PreviewToolbar {...props} />);
  return props;
}

describe('PreviewToolbar', () => {
  it('renders save button in shell mode', () => {
    renderToolbar();

    expect(screen.getByRole('button', { name: '保存 (Ctrl+S)' })).toBeInTheDocument();
  });

  it('saves even when the current tab is clean', () => {
    const onSave = vi.fn();
    renderToolbar({ isDirty: false, onSave });

    const saveButton = screen.getByRole('button', { name: '保存 (Ctrl+S)' });
    expect(saveButton).not.toBeDisabled();

    fireEvent.click(saveButton);

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('shows pending state while saving', () => {
    const onSave = vi.fn();
    renderToolbar({ isSaving: true, onSave });

    const saveButton = screen.getByRole('button', { name: '保存 (Ctrl+S)' });
    expect(saveButton).toBeDisabled();
    expect(saveButton).toHaveAttribute('aria-busy', 'true');
    expect(saveButton).not.toHaveAttribute('title');

    fireEvent.click(saveButton);

    expect(onSave).not.toHaveBeenCalled();
  });

  it('keeps save enabled during generation lock and delegates guard handling', () => {
    const onSave = vi.fn();
    renderToolbar({ shellGenerationLock: true, onSave });

    const saveButton = screen.getByRole('button', { name: '保存 (Ctrl+S)' });
    expect(saveButton).not.toBeDisabled();

    fireEvent.click(saveButton);

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('shows markdown download action when enabled', () => {
    const onDownloadMarkdown = vi.fn();
    renderToolbar({ showDownloadMarkdown: true, onDownloadMarkdown });

    const downloadButton = screen.getByRole('button', { name: '下载 Markdown 文件' });
    fireEvent.click(downloadButton);

    expect(onDownloadMarkdown).toHaveBeenCalledTimes(1);
  });

  it('hides markdown download action by default', () => {
    renderToolbar();

    expect(screen.queryByRole('button', { name: '下载 Markdown 文件' })).not.toBeInTheDocument();
  });

  it('imports the Figma sample with pixel mode from the mode menu when no package input is provided', () => {
    const onImportFigmaSample = vi.fn();
    renderToolbar({ onImportFigmaSample });

    const button = screen.getByRole('button', { name: '导入 Figma' });
    fireEvent.click(button);
    fireEvent.click(screen.getByRole('menuitem', { name: '像素级还原' }));

    expect(onImportFigmaSample).toHaveBeenCalledWith('pixel');
  });

  it('imports the Figma sample with editable mode from the mode menu', () => {
    const onImportFigmaSample = vi.fn();
    renderToolbar({ onImportFigmaSample });

    fireEvent.click(screen.getByRole('button', { name: '导入 Figma' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '大概可编辑还原' }));

    expect(onImportFigmaSample).toHaveBeenCalledWith('editable');
  });

  it('opens the Figma link import dialog when URL import is available', () => {
    const onOpenFigmaImport = vi.fn();
    renderToolbar({ onOpenFigmaImport });

    fireEvent.click(screen.getByRole('button', { name: '导入 Figma' }));

    expect(onOpenFigmaImport).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('opens a Figma package file input when package import is available', () => {
    const figmaFileInputRef = createRef<HTMLInputElement>();
    const onImportFigmaFile = vi.fn();
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    renderToolbar({ figmaFileInputRef, onImportFigmaFile });

    fireEvent.click(screen.getByRole('button', { name: '导入 Figma' }));
    fireEvent.click(screen.getByRole('menuitem', { name: '像素级还原' }));

    expect(figmaFileInputRef.current).toHaveAttribute('accept', '.figma-import.zip,.zip,.json');
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });
});
