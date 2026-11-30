import { useState } from 'react';
import { AppWindow, Layers3 } from 'lucide-react';
import './portal-artwork.css';

const subjects = [
  /报销|费用|expense/i,
  /合同|contract/i,
  /交办|任务|task/i,
  /考勤|attendance/i,
  /商机|opportunity/i,
  /文件|档案|file/i,
];

// Match the name first so a secondary tag cannot override the main subject.
// Indices correspond to the six illustrations in portal-business-art.webp.
const templateSubjects = [
  /报销|费用|出差|预算|发票|财务|应收|对账|expense|budget|invoice/i,
  /合同|履约|会签|签署|contract/i,
  /任务|里程碑|设备|质量|隐患|工单|订单|审批|巡检|project|task|workflow/i,
  /工时|考勤|预约|访客|排程|培训|入职|人事|行政|attendance|schedule/i,
  /客户|商机|供应商|采购|服务评价|线索|销售|CRM|supplier|opportunity/i,
  /文件|档案|仓储|库存|出入库|资产|需求|资料|file|archive|inventory/i,
];

export function PortalArtwork({
  name,
  src,
  cover = false,
  tags = [],
}: {
  name: string;
  src?: string | undefined;
  cover?: boolean;
  tags?: readonly string[];
}) {
  const [failed, setFailed] = useState<string>();
  const [loadedSrc, setLoadedSrc] = useState<string>();
  const patterns = cover ? templateSubjects : subjects;
  let subject = patterns.findIndex((pattern) => pattern.test(name));
  if (cover && subject < 0) {
    const labels = tags.join(' ');
    subject = patterns.findIndex((pattern) => pattern.test(labels));
  }
  const hasImage = Boolean(src && src !== failed);
  const coverKind = cover
    ? hasImage
      ? 'image'
      : subject >= 0
        ? 'illustration'
        : 'fallback'
    : undefined;
  const Icon = cover ? Layers3 : AppWindow;
  return (
    <span
      aria-hidden="true"
      className={cover ? 'portal-art portal-art--cover' : 'portal-art'}
      data-subject={cover && subject >= 0 ? subject : undefined}
      data-kind={coverKind}
    >
      {hasImage ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          data-loaded={loadedSrc === src || undefined}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailed(src)}
        />
      ) : subject >= 0 ? (
        <span
          className="portal-art__illustration"
          style={{ backgroundPosition: `${(subject % 3) * 50}% ${Math.floor(subject / 3) * 100}%` }}
        />
      ) : (
        <Icon className="portal-art__symbol" strokeWidth={cover ? 1.35 : 1.2} />
      )}
    </span>
  );
}
