import type { IssueClass, IssueListFilter, IssuePriority } from './types';

const TYPE_MAP: Record<string, IssueClass> = {
  bug: 'B',
  feature: 'F',
  task: 'T',
  b: 'B',
  f: 'F',
  t: 'T',
};

function unquote(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith('"') && trimmed.endsWith('"') ? trimmed.slice(1, -1) : trimmed;
}

export function parseIssueQuery(query: string, currentUserCode?: string): IssueListFilter {
  const filters: IssueListFilter = {};
  const freeText: string[] = [];
  const tokens = query.match(/[^\s"]+:"[^"]*"|\S+/g) ?? [];

  for (const token of tokens) {
    if (/^#\d+$/.test(token)) {
      filters.issueNo = Number(token.slice(1));
      continue;
    }
    const separator = token.indexOf(':');
    if (separator < 1) {
      freeText.push(token);
      continue;
    }
    const key = token.slice(0, separator).toLowerCase();
    const value = unquote(token.slice(separator + 1));
    switch (key) {
      case 'is':
        if (value.toLowerCase() === 'open') filters.taskState = 'O';
        else if (value.toLowerCase() === 'closed') filters.taskState = 'C';
        else if (value.toLowerCase() === 'all') filters.taskState = 'all';
        else freeText.push(token);
        break;
      case 'type': {
        const taskClass = TYPE_MAP[value.toLowerCase()];
        if (taskClass) filters.taskClass = taskClass;
        else freeText.push(token);
        break;
      }
      case 'priority': {
        const priority = value.toUpperCase();
        if (/^[A-E]$/.test(priority)) filters.taskPriority = priority as IssuePriority;
        else freeText.push(token);
        break;
      }
      case 'label':
        if (value) filters.label = value;
        break;
      case 'assignee':
        if (value === '@me') {
          filters.mine = true;
          if (currentUserCode) filters.assignee = currentUserCode;
        } else if (value.toLowerCase() === 'none') {
          filters.unassigned = true;
        } else if (value) {
          filters.assignee = value;
        }
        break;
      case 'author':
        if (value) filters.reporter = value;
        break;
      default:
        freeText.push(token);
    }
  }
  const keyword = freeText.join(' ').trim();
  if (keyword) filters.keyword = keyword;
  return filters;
}

export function appendIssueQueryToken(query: string, token: string): string {
  const normalized = query
    .split(/\s+/)
    .filter(Boolean)
    .filter((item) => item.split(':', 1)[0] !== token.split(':', 1)[0]);
  normalized.push(token);
  return normalized.join(' ');
}
