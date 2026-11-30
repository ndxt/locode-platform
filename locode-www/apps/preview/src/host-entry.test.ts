import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openHostEntry } from '../../documents/homepage/client';
import homepageTemplate from '../../documents/homepage/index.html?raw';
import { renderPortalHeader } from '../../documents/src/portal-layout';
import { watchDocumentUser } from '../../documents/src/portal-session';

vi.mock('../../documents/src/portal-session', () => ({ watchDocumentUser: vi.fn() }));

function hostWindow(address: string) {
  const location = Object.assign(new URL(address, 'https://host.example'), {
    reload: vi.fn(),
    replace: vi.fn(),
  });
  const host = Object.assign(new EventTarget(), { location });
  vi.stubGlobal('window', host);
  return host;
}

describe('product homepage and host entries', () => {
  const start = { workbench: vi.fn(), specialty: vi.fn(), template: vi.fn() };

  beforeEach(() => {
    const header = renderPortalHeader({ active: 'home', base: '/', logoUrl: '/logo.png' });
    document.body.innerHTML =
      homepageTemplate.replace('{{PORTAL_HEADER}}', () => header) + '<div id="root"></div>';
  });

  afterEach(async () => {
    await vi.dynamicImportSettled();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
    document.body.replaceChildren();
  });

  it.each([
    ['/', '/home'],
    ['/locode2/', '/locode2/home'],
    ['/locode/shenbi/', '/locode/shenbi/home?source=docs#content'],
  ])('shows the static homepage at base %s for %s', (base, address) => {
    hostWindow(address);
    openHostEntry(base, start);
    expect(document.getElementById('product-homepage')).not.toBeNull();
    expect(start.workbench).not.toHaveBeenCalled();
  });

  it.each([
    ['/', '/ide'],
    ['/locode/shenbi/', '/locode/shenbi/ide/'],
    ['/', '/ide?id=app-1'],
    ['/', '/ide?id=app-1&templateImport=template-1'],
    ['/', '/helpdoc?id=app-1'],
    ['/locode2/', '/locode2/admin?topUnit=tenant-1'],
    ['/', '/admin'],
    ['/', '/admin#login'],
    ['/locode2/', '/locode2/admin?redirect=%2Flocode2%2Fdocuments%2F#register'],
  ])('starts the workbench at base %s for %s', (base, address) => {
    hostWindow(address);
    openHostEntry(base, start);
    expect(start.workbench).toHaveBeenCalledOnce();
    expect(watchDocumentUser).not.toHaveBeenCalled();
    expect(document.getElementById('product-homepage')).toBeNull();
    expect(document.getElementById('public-portal-header')).toBeNull();
    expect(document.getElementById('root')).not.toBeNull();
  });

  it.each([
    ['/', '/template'],
    ['/', '/template?topUnit=tenant-1'],
    ['/locode2/', '/locode2/template/'],
  ])('starts the template center independently at base %s for %s', (base, address) => {
    hostWindow(address);
    openHostEntry(base, start);
    expect(start.template).toHaveBeenCalledOnce();
    expect(start.workbench).not.toHaveBeenCalled();
    expect(start.specialty).not.toHaveBeenCalled();
    expect(document.getElementById('product-homepage')).toBeNull();
    expect(document.getElementById('public-portal-header')).not.toBeNull();
    expect(document.getElementById('root')).not.toBeNull();
  });

  it.each([
    ['/', '/specialty'],
    ['/locode2/', '/locode2/specialty/'],
    ['/locode/shenbi/', '/locode/shenbi/specialty/categories'],
    ['/locode/shenbi/', '/locode/shenbi/specialty/search?query=审批'],
    ['/locode/shenbi/', '/locode/shenbi/specialty/entry?entryId=a'],
    ['/locode/shenbi/', '/locode/shenbi/specialty/manage/'],
  ])('loads the independent knowledge UI at base %s for %s', (base, address) => {
    hostWindow(address);
    openHostEntry(base, start);
    expect(start.specialty).toHaveBeenCalledOnce();
    expect(start.workbench).not.toHaveBeenCalled();
    expect(document.getElementById('product-homepage')).toBeNull();
  });

  it('uses the host prefix for the knowledge center link', () => {
    const header = renderPortalHeader({
      active: 'home',
      base: '/locode/shenbi/',
      logoUrl: '/logo.png',
    });
    expect(header).toContain('href="/locode/shenbi/specialty"');
  });

  it('updates the account area as the shared session changes', async () => {
    hostWindow('/home');
    const logout = vi.fn().mockResolvedValue(undefined);
    vi.mocked(watchDocumentUser).mockReturnValue({ logout, stop: vi.fn() });
    openHostEntry('/', start);
    await vi.dynamicImportSettled();
    const update = vi.mocked(watchDocumentUser).mock.calls[0]![0];
    const account = document.querySelector<HTMLElement>('[data-portal-user-actions]')!;
    const button = document.querySelector<HTMLButtonElement>('.portal-logout')!;
    update({ displayName: '文档读者', loginName: 'reader' });
    expect(account.hidden).toBe(false);
    expect(account.querySelector('[data-portal-user-name]')?.textContent).toBe('文档读者');
    expect(account.querySelector('[data-portal-user-initial]')?.textContent).toBe('文');
    expect(
      document.querySelectorAll('[data-portal-login][hidden], [data-portal-register][hidden]'),
    ).toHaveLength(2);
    button.click();
    expect(logout).toHaveBeenCalledOnce();
    update(null);
    expect(account.hidden).toBe(true);
    expect(
      document.querySelectorAll('[data-portal-login][hidden], [data-portal-register][hidden]'),
    ).toHaveLength(0);
  });

  it.each([
    '/ide?id=',
    '/ide?id=%20',
    '/helpdoc',
    '/helpdoc?id=%20',
    '/ide?applicationId=old',
    '/specialty/browse',
    '/unknown',
    '/?id=old',
  ])('opens the error page if a static host sends the workbench HTML for %s', (address) => {
    const host = hostWindow(address);
    openHostEntry('/', start);
    expect(start.workbench).not.toHaveBeenCalled();
    expect(host.location.replace).toHaveBeenCalledWith('/404.html');
  });

  it('restores the static homepage when browser history returns from the workbench', async () => {
    const host = hostWindow('/home');
    const stop = vi.fn();
    vi.mocked(watchDocumentUser).mockReturnValue({ stop, logout: vi.fn() });
    openHostEntry('/', start);
    await vi.dynamicImportSettled();
    host.location.pathname = '/admin';
    host.dispatchEvent(new Event('popstate'));
    expect(start.workbench).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
    host.location.pathname = '/home';
    host.dispatchEvent(new Event('popstate'));
    expect(host.location.reload).toHaveBeenCalledOnce();
  });
});
