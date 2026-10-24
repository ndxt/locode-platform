import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ValidationIssue } from '@shenbi/schema';
import { formatValidationIssue, validationIssueKey } from '@shenbi/editor-ui/validation';
import { LocateFixed } from 'lucide-react';
import { erText, useErLocale } from '../i18n';
import {
  DatabaseProblems,
  databaseProblemCount,
  getDatabaseProblemDescription,
  getDatabaseProblemLabel,
  isDatabaseProblemDiagnostic,
} from '../database-problems';
import '../styles/database-problems.css';
import '../styles/er.css';

export function DatabaseProblemsPanel({
  reports,
  fileId,
  diagnostics = [],
}: {
  reports: DatabaseProblems;
  fileId: string;
  diagnostics?: readonly ValidationIssue[] | undefined;
}) {
  useErLocale();
  const report = useSyncExternalStore(
    reports.subscribe,
    () => reports.getReport(fileId),
    () => reports.getReport(fileId),
  );
  const [locating, setLocating] = useState<string>();
  const [locationMessage, setLocationMessage] = useState<string>();
  const requestId = useRef(0);
  useEffect(() => {
    setLocating(undefined);
    setLocationMessage(undefined);
    return () => {
      requestId.current += 1;
    };
  }, [fileId, reports]);
  const others = diagnostics.filter((diagnostic) => !isDatabaseProblemDiagnostic(diagnostic));
  const locate = async (key: string) => {
    const request = ++requestId.current;
    setLocating(key);
    setLocationMessage(undefined);
    try {
      const result = await reports.locate(fileId, key);
      if (requestId.current !== request) return;
      if (result === 'not-found') setLocationMessage('ui.tableProblemTargetMissing');
      if (result === 'unavailable') setLocationMessage('ui.tableProblemCanvasUnavailable');
    } catch {
      if (requestId.current === request) setLocationMessage('ui.tableProblemCanvasUnavailable');
    } finally {
      if (requestId.current === request) setLocating(undefined);
    }
  };

  return (
    <section className="er-problems" aria-label={erText('ui.tableProblems')}>
      <div className="er-problems__summary">
        {erText('ui.tableProblemsSummary', {
          tables: report.tables.length,
          problems: databaseProblemCount(report),
        })}
      </div>
      {report.message ? <p className="er-problems__notice">{report.message}</p> : null}
      {!report.tables.length ? (
        <p className="er-problems__empty">
          {erText(
            report.readStatus === 'loading'
              ? 'ui.tableProblemsLoading'
              : report.readStatus === 'error'
                ? 'ui.tableProblemsReadIncomplete'
                : 'ui.tableProblemsEmpty',
          )}
        </p>
      ) : (
        <table className="er-problems__table">
          <thead>
            <tr>
              <th>{erText('ui.database')}</th>
              <th>{erText('ui.tableName')}</th>
              <th>{erText('ui.tableProblems')}</th>
              <th>{erText('ui.tableProblemAction')}</th>
            </tr>
          </thead>
          <tbody>
            {report.tables.map((table) => (
              <tr key={table.key}>
                <td>{table.resourceName}</td>
                <td>
                  <strong>{table.tableName}</strong>
                  {table.tableLabelName ? <small>{table.tableLabelName}</small> : null}
                  {table.unsaved ? (
                    <small className="er-problems__unsaved">
                      {erText('ui.tableProblemsUnsaved')}
                    </small>
                  ) : null}
                </td>
                <td>
                  <ul className="er-problems__items">
                    {table.problems.map((problem, index) => (
                      <li
                        key={`${problem.code}:${index}`}
                        className={`er-structure-status er-structure-status--${problem.code}`}
                        title={getDatabaseProblemDescription(problem)}
                      >
                        {getDatabaseProblemLabel(problem)}
                      </li>
                    ))}
                  </ul>
                </td>
                <td>
                  <button
                    type="button"
                    className="er-problems__locate"
                    aria-label={erText('ui.tableProblemLocateTable', {
                      resource: table.resourceName,
                      table: table.tableName,
                    })}
                    disabled={locating !== undefined}
                    onClick={() => void locate(table.key)}
                  >
                    <LocateFixed size={13} aria-hidden="true" />
                    {erText('ui.tableProblemLocate')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {locationMessage ? <p role="status">{erText(locationMessage)}</p> : null}
      {others.length ? (
        <div className="er-problems__file-issues">
          <strong>{erText('ui.tableProblemsOtherIssues', { count: others.length })}</strong>
          {others.map((diagnostic) => (
            <p key={validationIssueKey(diagnostic)}>
              <span>{erText(`ui.tableProblemLevel_${diagnostic.level}`)}</span>{' '}
              {formatValidationIssue(diagnostic)}
              {diagnostic.target.path ? <small>{diagnostic.target.path}</small> : null}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
