import { ConfigProvider } from 'antd';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { ChatFocusTarget } from '@shenbi/im/types';
import { createRoot } from 'react-dom/client';
import { readPortalAppearance } from '../../apps/documents/src/portal-appearance';
import type { DocumentUser } from '../../apps/documents/src/portal-session';
import { PortalLayout } from '../../apps/locode-shell/src/PortalLayout';
import { Categories, EntryPage, Home, Search } from './catalog';
import { Maintenance } from './maintenance';
import { filterSelectTheme } from './select-field';
import { Account, Guest, HostContext, Loading, message, url } from './shared';
import type { Host, Identity } from './types';
import './style.css';

const Chat = lazy(() => import('@shenbi/im/runtime-chat').then(({ Chat }) => ({ default: Chat })));

function returnToSpecialtyHome() {
  window.location.assign(url());
}

function SpecialtyCenter({ host }: { host: Host }) {
  const path = window.location.pathname.replace(/\/$/, '');
  const [appearance, setAppearance] = useState(readPortalAppearance);
  const [portalUser, setPortalUser] = useState<DocumentUser | null>();
  const sessionUser =
    portalUser === undefined ? undefined : (portalUser?.userCode ?? portalUser?.loginName ?? null);
  const [access, setAccess] = useState<{
    sessionUser: string | null;
    data?: Identity;
    error?: string;
  }>();
  const account = access?.sessionUser === sessionUser ? access : undefined;
  const [imSlot, setImSlot] = useState<HTMLDivElement | null>(null);
  const chat = useRef<{ openConversation: (target: ChatFocusTarget) => void }>(null);
  useEffect(() => {
    if (sessionUser === undefined) return;
    let latest: AbortController | undefined;
    const refresh = () => {
      latest?.abort();
      const controller = new AbortController();
      latest = controller;
      host.request<Identity>('capabilities', {}, controller.signal).then(
        (data) => {
          if (!controller.signal.aborted) setAccess({ sessionUser, data });
        },
        (err) => {
          if (!controller.signal.aborted) setAccess({ sessionUser, error: message(err) });
        },
      );
    };
    const storage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== 'locode2_store' && event.key !== 'locode2_autologin')
        return;
      setAccess(undefined);
      refresh();
    };
    refresh();
    window.addEventListener('storage', storage);
    window.addEventListener('focus', refresh);
    return () => {
      latest?.abort();
      window.removeEventListener('storage', storage);
      window.removeEventListener('focus', refresh);
    };
  }, [host, sessionUser]);
  const user = account?.data || Guest;
  const canMaintain = Boolean(user.id && user.actions.includes('candidate_list'));
  const onMaintenancePage = path === url('manage');
  useEffect(() => {
    if (onMaintenancePage && account?.data && !canMaintain) window.location.replace(url());
  }, [onMaintenancePage, account, canMaintain]);
  const nav = {
    '': '首页',
    categories: '知识分类',
    search: '知识检索',
    ...(canMaintain && { manage: '维护工作台' }),
  };
  const activeNav = Object.entries(nav).find(
    ([page]) => path === url(page) || (path === url('entry') && page === 'search'),
  );
  const navigation = (
    <nav className="specialty-nav" aria-label="领域导航">
      <div className="specialty-nav-segments">
        {Object.entries(nav).map(([page, label]) => (
          <a
            key={page}
            href={url(page)}
            aria-current={page === activeNav?.[0] ? 'page' : undefined}
          >
            {label}
          </a>
        ))}
      </div>
      {user.id && (
        <div ref={setImSlot}>
          <Suspense fallback={null}>
            <Chat
              key={user.id}
              ref={chat}
              {...host.im}
              currentUserCode={user.id}
              currentUserName={
                portalUser?.userCode === user.id ? portalUser.displayName : undefined
              }
              placement="header"
              headerContainer={imSlot}
              showWorkGroups
            />
          </Suspense>
        </div>
      )}
    </nav>
  );
  return (
    <HostContext.Provider value={host}>
      <Account.Provider value={user}>
        <PortalLayout
          active="specialty"
          appearance={appearance}
          base={host.portalBase}
          onUserChange={setPortalUser}
          onAppearanceChange={setAppearance}
          onLogout={returnToSpecialtyHome}
        >
          <div className="specialty">
            <main className="portal-content" aria-label={activeNav?.[1] ?? '领域中心'}>
              {activeNav?.[0] && (
                <div className="knowledge-topline">
                  <nav className="portal-crumb" aria-label="面包屑">
                    <a href={url()}>领域中心</a>
                    <span aria-hidden="true">›</span>
                    <span>{activeNav[1]}</span>
                  </nav>
                  {path !== url('categories') && navigation}
                </div>
              )}
              {onMaintenancePage ? (
                !canMaintain ? (
                  <Loading error={account?.error} />
                ) : (
                  <Maintenance
                    key={user.id || 'anonymous'}
                    onContact={async (target) => {
                      const session = chat.current;
                      if (!session) throw new Error('即时通讯尚未就绪，请稍后重试。');
                      const { createApi } = await import('@shenbi/im/api');
                      await createApi(host.im.request).openPrivateConversation(target.id);
                      if (chat.current === session) session.openConversation(target);
                    }}
                  />
                )
              ) : path === url('categories') ? (
                <Categories navigation={navigation} />
              ) : path === url('search') ? (
                <ConfigProvider theme={filterSelectTheme}>
                  <Search />
                </ConfigProvider>
              ) : path === url('entry') ? (
                <EntryPage />
              ) : (
                <Home navigation={navigation} />
              )}
            </main>
          </div>
        </PortalLayout>
      </Account.Provider>
    </HostContext.Provider>
  );
}
export function mountSpecialty(host: Host) {
  const root = document.getElementById('root');
  if (!root) throw new Error('领域中心挂载节点不存在。');
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.href = host.logoUrl;
  document.head.appendChild(icon);
  createRoot(root).render(<SpecialtyCenter host={host} />);
}
