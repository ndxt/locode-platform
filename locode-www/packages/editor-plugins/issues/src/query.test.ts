import { describe, expect, it } from 'vitest';
import { appendIssueQueryToken, parseIssueQuery } from './query';

describe('Issue structured query', () => {
  it('parses GitHub-style filters and keeps free text', () => {
    expect(
      parseIssueQuery(
        'is:closed type:bug priority:A label:"need-review" assignee:@me author:u2 #123 保存失败',
        'u1',
      ),
    ).toEqual({
      taskState: 'C',
      taskClass: 'B',
      taskPriority: 'A',
      label: 'need-review',
      mine: true,
      assignee: 'u1',
      reporter: 'u2',
      issueNo: 123,
      keyword: '保存失败',
    });
  });

  it('recognizes unassigned and replaces an existing state token', () => {
    expect(parseIssueQuery('is:open assignee:none')).toMatchObject({
      taskState: 'O',
      unassigned: true,
    });
    expect(appendIssueQueryToken('is:open label:bug', 'is:closed')).toBe('label:bug is:closed');
  });
});
