import React, { useState } from 'react';
import { Play, X, Sliders } from 'lucide-react';
import { usePageDebugStore } from '../store/pageDebugStore';

export interface PageDebugParamsModalProps {
  fileId: string;
  onClose: () => void;
}

export function PageDebugParamsModal({ fileId, onClose }: PageDebugParamsModalProps) {
  const currentParamsJson = usePageDebugStore((state) => state.files[fileId]?.mockParamsJson || '{}');
  const setMockParamsJson = usePageDebugStore((state) => state.setMockParamsJson);
  
  const [paramsJson, setParamsJson] = useState(currentParamsJson);
  const [errorObj, setErrorObj] = useState<string | null>(null);

  const handleApply = () => {
    try {
      const parsed = JSON.parse(paramsJson || '{}');
      if (typeof parsed !== 'object' || Array.isArray(parsed)) {
        setErrorObj('Params JSON must be a JSON object.');
        return;
      }
      setErrorObj(null);
      setMockParamsJson(fileId, paramsJson);
      onClose();
    } catch {
      setErrorObj('Invalid JSON format.');
    }
  };

  return (
    <div className="gateway-test-panel-overlay p-[5%] items-start">
      <div className="gateway-test-panel shadow-2xl border border-border-default max-w-2xl w-full">
        <div className="gateway-test-panel__header">
          <div className="gateway-test-panel__title">
            <Sliders size={16} />
            <span>模拟测试控制台: 页面参数 (Mock Params)</span>
          </div>
          <button type="button" className="gateway-test-panel__close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="gateway-test-panel__body">
          <div className="gateway-test-panel__section">
            <div className="gateway-test-panel__section-title flex justify-between items-center">
              <span>页面参数 (Params Object)</span>
              <span className="text-[10px] text-text-muted font-normal normal-case">
                每次 Apply 将自动用新参数重新渲染页面
              </span>
            </div>
            <textarea
              className="gateway-config__textarea gateway-config__textarea--code"
              value={paramsJson}
              onChange={(e) => setParamsJson(e.target.value)}
              rows={8}
              spellCheck={false}
              placeholder={'{\n  "id": "mock_id"\n}'}
            />
            {errorObj && <div className="gateway-config__error mt-2">{errorObj}</div>}
          </div>

          <div style={{ marginTop: 16 }} className="flex gap-2">
            <button
              type="button"
              className="gateway-test-panel__run-btn"
              onClick={handleApply}
            >
              <Play size={14} /> Apply & Re-run
            </button>
            <button
              type="button"
              className="flex items-center gap-1.5 rounded px-4 py-1.5 text-[13px] font-medium transition-colors border-2 border-border-default hover:bg-hover-bg"
              onClick={onClose}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
