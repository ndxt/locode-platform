import type { ReactNode } from 'react';

/** Present native result fields without inferring business success from field names or HTTP status. */
export function AgentReceiptData({ value }: { value: unknown }) {
  const render = (item: unknown, depth: number): ReactNode => {
    if (item === null) return '空值';
    if (typeof item !== 'object') return String(item ?? '');
    if (depth >= 4) {
      const text = JSON.stringify(item);
      return (
        <span>
          {text.slice(0, 2000)}
          {text.length > 2000 && '…（内容较长，请在业务页面查看完整结果）'}
        </span>
      );
    }
    if (Array.isArray(item))
      return (
        <div>
          <span>共 {item.length} 项返回</span>
          <ol aria-label="逐项返回结果">
            {item.slice(0, 30).map((row, index) => (
              <li key={index}>{render(row, depth + 1)}</li>
            ))}
          </ol>
          {item.length > 30 && <span>仅展示前 30 项，请在业务页面查看其余结果。</span>}
        </div>
      );
    const entries = Object.entries(item);
    return (
      <dl>
        {entries.slice(0, 30).map(([key, child]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{render(child, depth + 1)}</dd>
          </div>
        ))}
        {entries.length > 30 && <div>仅展示前 30 个字段，请在业务页面查看完整结果。</div>}
      </dl>
    );
  };
  return (
    <div aria-label="接口返回数据" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      {render(value, 0)}
    </div>
  );
}
