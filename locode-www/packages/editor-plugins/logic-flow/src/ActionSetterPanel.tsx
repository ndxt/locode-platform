import React, { useState, useEffect } from 'react';
import type { Action } from '@shenbi/schema';
import { Save, AlertCircle } from 'lucide-react';

export interface ActionSetterPanelProps {
  action: Action;
  index: number;
  onUpdate: (index: number, newAction: Action) => void;
}

export function ActionSetterPanel({ action, index, onUpdate }: ActionSetterPanelProps) {
  const [editingContent, setEditingContent] = useState('');
  const [errorStatus, setErrorStatus] = useState<string | null>(null);

  useEffect(() => {
    // Populate form fields based on action type
    setEditingContent(JSON.stringify(action, null, 2));
    setErrorStatus(null);
  }, [action]);

  const handleSave = () => {
    try {
      const parsed = JSON.parse(editingContent);
      onUpdate(index, parsed);
      setErrorStatus(null);
    } catch (e: any) {
      setErrorStatus(e.message ?? 'Invalid JSON format');
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-bg-panel text-text-primary">
      <div className="h-9 shrink-0 px-4 border-b border-border-ide flex items-center justify-between">
        <span className="text-[12px] font-semibold text-text-secondary tracking-wide uppercase">
          动作配置: {action.type}
        </span>
        <span className="text-[10px] text-text-secondary/50 font-mono">
          Seq: #{index + 1}
        </span>
      </div>
      
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {/* Placeholder for specific Form rendered per action type */}
        <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-md text-[11px] text-blue-500/80 mb-2">
          这是一个临时配置面板。后续可根据 {action.type} 种类渲染结构化的表单。当前支持直接使用 JSON 修改。
        </div>
        
        <div className="flex flex-col gap-1.5 flex-1 min-h-[300px]">
          <label className="text-[11px] font-medium text-text-secondary">Actions JSON payload</label>
          <textarea
            value={editingContent}
            onChange={(e) => setEditingContent(e.target.value)}
            className="flex-1 w-full bg-bg-canvas/50 border border-border-ide rounded-md p-3 font-mono text-[12px] focus:outline-none focus:border-primary/50"
            spellCheck={false}
          />
        </div>
        
        {errorStatus && (
          <div className="flex items-center gap-2 text-red-400 text-[11px] bg-red-400/10 border border-red-400/20 px-3 py-2 rounded">
            <AlertCircle size={14} className="shrink-0" />
            <span className="truncate">{errorStatus}</span>
          </div>
        )}
        
        <div className="pt-2 border-t border-border-ide/50 flex justify-end shrink-0">
          <button
            onClick={handleSave}
            className="bg-primary hover:bg-primary/90 text-white rounded px-4 py-1.5 text-[12px] font-medium flex items-center gap-1.5 transition-colors"
          >
            <Save size={14} /> 保存至流
          </button>
        </div>
      </div>
    </div>
  );
}
