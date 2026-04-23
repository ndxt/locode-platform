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
    onExportJSON: vi.fn(),
    isDirty: true,
    isSaving: false,
    canUndo: true,
    canRedo: true,
    shellGenerationLock: false,
    onSave: vi.fn(),
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onClearLocalDatabases: vi.fn(),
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
    expect(saveButton).toHaveAttribute('title', '保存中...');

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
});
