import { beforeEach, describe, expect, it } from 'vitest';
import type { IdeHistoryOwner } from '@shenbi/editor-core';
import { buildApplicationCatalog, selectRecentProjects } from './project-catalog';
import { readProjectLastOpenedAt, recordRecentProject } from './recent-project-history';

const appA = { applicationId: 'app-a', topUnit: 'tenant-1', appName: 'A', raw: {} };
const appB = { applicationId: 'app-b', topUnit: 'tenant-2', appName: 'B', raw: {} };
const appC = { ...appA, applicationId: 'app-c', appName: 'C' };

describe('recent applications in the IDE project picker', () => {
  let currentUser: string;
  function owner(userCode: string, environment = '/apis/locode'): IdeHistoryOwner {
    return { environment, userCode, isCurrent: () => userCode === currentUser };
  }
  function recent(
    user: IdeHistoryOwner | undefined,
    topUnit: string,
    applications = [appA, appB, appC],
  ) {
    return selectRecentProjects(
      buildApplicationCatalog(applications, topUnit, (tenant, id) =>
        readProjectLastOpenedAt(user, tenant, id),
      ),
    ).map((project) => project.projectName);
  }
  beforeEach(() => {
    window.localStorage.clear();
    currentUser = 'u';
  });

  it('keeps each opened application in its own tenant and uses current directory metadata', () => {
    const u = owner('u');
    recordRecentProject(u, appA);
    recordRecentProject(u, appB);
    expect(recent(u, 'tenant-1')).toEqual(['A']);
    expect(recent(u, 'tenant-2')).toEqual(['B']);
    expect(recent(u, 'tenant-1', [appC])).toEqual([]);
    expect(recent(u, 'tenant-1', [{ ...appA, appName: 'Renamed A' }])).toEqual(['Renamed A']);
    expect(recent(u, 'tenant-2', [{ ...appA, topUnit: 'tenant-2' }])).toEqual([]);
  });

  it('switches accounts, rejects a late open and restores the original account on return', () => {
    const u = owner('u');
    recordRecentProject(u, appA);
    currentUser = 'v';
    const v = owner('v');
    recordRecentProject(u, appC);
    expect(recent(v, 'tenant-1')).toEqual([]);
    recordRecentProject(v, appC);
    expect(recent(v, 'tenant-1')).toEqual(['C']);
    currentUser = 'u';
    expect(recent(u, 'tenant-1')).toEqual(['A']);
    expect(recent(owner('u', '/another-deployment'), 'tenant-1')).toEqual([]);
  });

  it('requires an owner and both application coordinates before writing', () => {
    recordRecentProject(undefined, appA);
    recordRecentProject(owner('u'), { applicationId: appA.applicationId });
    recordRecentProject(owner('u'), { topUnit: appA.topUnit });
    expect(localStorage.length).toBe(0);
    expect(recent(undefined, 'tenant-1')).toEqual([]);
  });
});
