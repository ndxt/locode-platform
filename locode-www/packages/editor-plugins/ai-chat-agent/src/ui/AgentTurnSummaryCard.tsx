import type { AgentSummaryFileChange, AgentTurnSummary } from '../agent/types';

interface AgentTurnSummaryCardProps {
  summary: AgentTurnSummary;
  onOpenFile?: (file: AgentSummaryFileChange) => void;
}

function summarizeChanges(
  files: AgentSummaryFileChange[],
  change: AgentSummaryFileChange['change'],
): AgentSummaryFileChange[] {
  return files.filter((file) => file.change === change);
}

function describeStatus(status: AgentTurnSummary['status']): string {
  switch (status) {
    case 'completed':
      return '已完成';
    case 'completed_no_writes':
      return '已回复，未写入';
    case 'cancelled':
      return '已取消';
    case 'failed':
      return '未完整完成';
    default:
      return '已完成';
  }
}

function describeChange(change: AgentSummaryFileChange['change']): string {
  if (change === 'created') {
    return '新增';
  }
  if (change === 'deleted') {
    return '删除';
  }
  return '修改';
}

function describeDocType(docType: AgentSummaryFileChange['docType']): string {
  switch (docType) {
    case 'page':
      return 'Page';
    case 'api':
      return 'API';
    case 'model':
      return 'Model';
    default:
      return 'Doc';
  }
}

export function AgentTurnSummaryCard({ summary, onOpenFile }: AgentTurnSummaryCardProps) {
  const createdFiles = summarizeChanges(summary.changedFiles, 'created');
  const modifiedFiles = summarizeChanges(summary.changedFiles, 'modified');
  const deletedFiles = summarizeChanges(summary.changedFiles, 'deleted');

  return (
    <div className="mt-3 rounded-lg border border-cyan-500/20 bg-bg-canvas p-3 text-[12px] text-text-primary">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">本轮总结</div>
        <div className="rounded-full border border-border-ide px-2 py-0.5 text-[10px] text-text-secondary">
          {describeStatus(summary.status)}
        </div>
      </div>

      <div className="rounded border border-border-ide bg-bg-panel px-3 py-2">
        <div className="text-[10px] uppercase tracking-wider text-text-secondary">Outcome</div>
        <div className="mt-1 text-[12px] leading-5 text-text-primary">{summary.outcome}</div>
      </div>

      <div className="mt-2 rounded border border-border-ide bg-bg-panel px-3 py-2">
        <div className="text-[10px] uppercase tracking-wider text-text-secondary">Changed</div>
        {summary.changedFiles.length === 0 ? (
          <div className="mt-1 text-[12px] leading-5 text-text-secondary">本轮有回复，但未实际创建、修改或删除文档。</div>
        ) : (
          <div className="mt-2 flex flex-col gap-2">
            {createdFiles.length > 0 ? (
              <div className="flex flex-col gap-1">
                <div className="text-[11px] text-text-secondary">新增文档</div>
                {createdFiles.map((file) => (
                  <SummaryFileRow
                    key={`${file.change}-${file.fileId}`}
                    file={file}
                    {...(onOpenFile ? { onOpenFile } : {})}
                  />
                ))}
              </div>
            ) : null}
            {modifiedFiles.length > 0 ? (
              <div className="flex flex-col gap-1">
                <div className="text-[11px] text-text-secondary">修改文档</div>
                {modifiedFiles.map((file) => (
                  <SummaryFileRow
                    key={`${file.change}-${file.fileId}`}
                    file={file}
                    {...(onOpenFile ? { onOpenFile } : {})}
                  />
                ))}
              </div>
            ) : null}
            {deletedFiles.length > 0 ? (
              <div className="flex flex-col gap-1">
                <div className="text-[11px] text-text-secondary">删除文档</div>
                {deletedFiles.map((file) => (
                  <SummaryFileRow key={`${file.change}-${file.fileId}`} file={file} />
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div className="mt-2 rounded border border-border-ide bg-bg-panel px-3 py-2">
        <div className="text-[10px] uppercase tracking-wider text-text-secondary">Next</div>
        <div className="mt-2 flex flex-col gap-1.5">
          {summary.nextSuggestions.map((suggestion) => (
            <div key={suggestion} className="text-[12px] leading-5 text-text-primary">
              {suggestion}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-2 space-y-1 text-[11px] leading-5 text-text-secondary">
        <div>{summary.notice}</div>
        {summary.debugLogName ? (
          <div>
            调试日志：<span className="font-medium text-text-primary">{summary.debugLogName}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SummaryFileRow({
  file,
  onOpenFile,
}: {
  file: AgentSummaryFileChange;
  onOpenFile?: (file: AgentSummaryFileChange) => void;
}) {
  const label = `${describeChange(file.change)} ${describeDocType(file.docType)}`;

  return (
    <div className="flex items-center justify-between gap-3 rounded border border-border-ide bg-bg-canvas px-2.5 py-2">
      <div className="min-w-0">
        <div className="text-[11px] text-text-secondary">{label}</div>
        {onOpenFile && file.change !== 'deleted' ? (
          <button
            type="button"
            className="truncate text-left text-[12px] text-cyan-300 hover:text-cyan-200"
            onClick={() => onOpenFile(file)}
          >
            {file.name}
          </button>
        ) : (
          <div className="truncate text-[12px] text-text-primary">{file.name}</div>
        )}
      </div>
      <div className="shrink-0 rounded-full border border-border-ide px-2 py-0.5 text-[10px] text-text-secondary">
        {describeDocType(file.docType)}
      </div>
    </div>
  );
}
