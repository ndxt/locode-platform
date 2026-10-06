import { applicationsText } from '../../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import type { ReactNode } from 'react';

/** Present native result fields without inferring business success from field names or HTTP status. */
export function AgentReceiptData({ value }: { value: unknown }) {
  useCurrentLocale();
  const render = (item: unknown, depth: number): ReactNode => {
    if (item === null) return applicationsText('null');
    if (typeof item !== 'object') return String(item ?? '');
    if (depth >= 4) {
      const text = JSON.stringify(item);
      return (
        <span>
          {text.slice(0, 2000)}
          {text.length > 2000 && applicationsText('theContentIsLongViewTheFull')}
        </span>
      );
    }
    if (Array.isArray(item))
      return (
        <div>
          <span>{applicationsText('returnedItemCount', { count: item.length })}</span>
          <ol aria-label={applicationsText('individualReturnedItems')}>
            {item.slice(0, 30).map((row, index) => (
              <li key={index}>{render(row, depth + 1)}</li>
            ))}
          </ol>
          {item.length > 30 && <span>{applicationsText('onlyTheFirst30ItemsAreShown')}</span>}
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
        {entries.length > 30 && <div>{applicationsText('onlyTheFirst30FieldsAreShown')}</div>}
      </dl>
    );
  };
  return (
    <div
      aria-label={applicationsText('aPIResponseData')}
      style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
    >
      {render(value, 0)}
    </div>
  );
}
