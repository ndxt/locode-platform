import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { consumeTemplateImportHandoff } from '@shenbi/editor-plugin-app-settings/template-center';
import { TemplateCenterPage } from '../../locode-shell/src/TemplateCenterPage';
import {
  LOCODE_AUTO_LOGIN_KEY,
  LOCODE_CACHE_KEY,
  LocodeApiClient,
} from '../../locode-shell/src/locode/client';

vi.mock('@shenbi/vditor-tools', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shenbi/vditor-tools')>()),
  VditorPreview: ({ value }: { value: string }) => <div>{value}</div>,
}));

const sendPrivateMessage = vi.hoisted(() => vi.fn());

vi.mock('../../../packages/im/src/core/stomp-client', () => ({
  StompClient: class {
    addListener = () => () => {};
    connect = async () => {};
    disconnect = () => {};
    sendPrivateMessage = sendPrivateMessage;
  },
}));

const approved = {
  templateId: 'approved-app',
  templateName: '采购应用模板',
  templateType: 'T',
  templateTags: ['采购'],
  templateStatus: 'T',
};
const pending = {
  ...approved,
  templateId: 'pending-app',
  templateName: '工单应用模板',
  templateStatus: 'A',
};

beforeEach(() => {
  history.replaceState(null, '', '/template');
  const computedStyle = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element));
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  localStorage.removeItem('vitepress-theme-appearance');
  localStorage.removeItem(LOCODE_CACHE_KEY);
  localStorage.removeItem(LOCODE_AUTO_LOGIN_KEY);
  for (let index = localStorage.length - 1; index >= 0; index -= 1) {
    const key = localStorage.key(index);
    if (key?.startsWith('locode:template-import-handoff:')) {
      localStorage.removeItem(key);
    }
  }
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('template center', () => {
  it('combines partial name and tag searches with the official template filter', async () => {
    const community = {
      ...approved,
      templateId: 'purchasing',
      templateName: '采购订单',
      templateTags: ['ERP采购'],
      templateType: 'F',
    };
    vi.spyOn(LocodeApiClient.prototype, 'request').mockImplementation(async (path) =>
      path === '/app/template/access'
        ? { authenticated: false, manage: false }
        : [{ ...approved, templateTags: ['ERP财务'] }, community],
    );
    render(<TemplateCenterPage />);
    await screen.findByRole('button', { name: approved.templateName });
    const search = screen.getByRole('searchbox');
    const official = screen.getByRole('switch', { name: '仅看官方' });
    expect(official).toBeChecked();
    expect(screen.queryByRole('button', { name: community.templateName })).toBeNull();
    fireEvent.click(official);
    const enter = (value: string) => fireEvent.change(search, { target: { value } });
    enter(' eRp  订单 ');
    expect(screen.getByRole('button', { name: community.templateName })).toBeVisible();
    expect(screen.queryByRole('button', { name: approved.templateName })).toBeNull();
    fireEvent.click(official);
    expect(screen.getByText('暂无匹配的模板')).toBeVisible();
    enter('财务');
    expect(screen.getByRole('button', { name: approved.templateName })).toBeVisible();
    enter('');
    expect(screen.queryByRole('button', { name: community.templateName })).toBeNull();
    fireEvent.click(official);
    expect(screen.getByRole('button', { name: community.templateName })).toBeVisible();
  });

  it('omits the footer and its reserved space when branding is hidden for the build', async () => {
    vi.stubEnv('VITE_SHOW_BRAND_FOOTER', 'false');
    vi.spyOn(LocodeApiClient.prototype, 'request').mockImplementation(async (path) =>
      path === '/app/template/access' ? { authenticated: false, manage: false } : [approved],
    );
    render(<TemplateCenterPage />);
    await screen.findByRole('button', { name: approved.templateName });
    expect(screen.queryByRole('contentinfo')).toBeNull();
    expect(
      screen.getByRole('banner').parentElement?.style.getPropertyValue('--portal-footer-height'),
    ).toBe('');
  });

  it('shows the approved catalog and README to a guest', async () => {
    const request = vi
      .spyOn(LocodeApiClient.prototype, 'request')
      .mockImplementation(async (path) => {
        if (path === '/app/template/access') return { authenticated: false, manage: false };
        if (path === '/app/template') return [approved];
        if (path === '/app/template/approved-app/info/readme.md') return '采购说明正文';
        throw new Error(path);
      });
    render(<TemplateCenterPage />);
    expect(screen.getByRole('main', { name: '模板中心' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '模板中心', level: 1 })).toBeVisible();
    const navigation = within(screen.getByRole('navigation', { name: '站点导航' }));
    expect(navigation.getByRole('link', { name: '文档中心' })).toHaveAttribute(
      'href',
      '/documents/',
    );
    expect(navigation.getByRole('link', { name: '模板中心' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const header = within(screen.getByRole('banner'));
    expect(header.getByRole('link', { name: /^研发中心$/ })).toHaveAttribute('href', '/admin');
    expect(await header.findByRole('link', { name: '登录' })).toHaveAttribute(
      'href',
      expect.stringContaining('#login'),
    );
    expect(header.getByRole('link', { name: '注册' })).toBeInTheDocument();
    const appearance = header.getByRole('switch', { name: '切换到深色主题' });
    expect(appearance).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(appearance);
    expect(appearance).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem('vitepress-theme-appearance')).toBe('dark');
    fireEvent.click(await screen.findByRole('button', { name: '采购应用模板' }));
    const dialog = within(await screen.findByRole('main', { name: '查看模板详情' }));
    expect(await dialog.findByText('采购说明正文')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: '登录后导入' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '审核' })).toBeNull();
    expect(request.mock.calls.some(([path]) => path.endsWith('/manage'))).toBe(false);
  });

  it.each(['卡片', '列表'])('opens template details from the guest %s view', async (layout) => {
    vi.spyOn(LocodeApiClient.prototype, 'request').mockImplementation(async (path) => {
      if (path === '/app/template/access') return { authenticated: false, manage: false };
      if (path === '/app/template') return [approved];
      if (path === '/app/template/approved-app/info/readme.md') return '采购说明正文';
      throw new Error(path);
    });
    render(<TemplateCenterPage />);
    const view = screen.getByRole('radio', { name: layout });
    fireEvent.click(view);
    expect(view).toBeChecked();
    const details = await screen.findByRole('button', { name: '查看模板详情' });
    expect(details).toBeVisible();
    fireEvent.click(details);
    const dialog = within(await screen.findByRole('main', { name: '查看模板详情' }));
    expect(dialog.getByRole('heading', { name: '采购应用模板' })).toBeInTheDocument();
    expect(await dialog.findByText('采购说明正文')).toBeInTheDocument();
  });

  it('lets a maintainer download a pending template and refreshes its synchronized info', async () => {
    const request = vi
      .spyOn(LocodeApiClient.prototype, 'request')
      .mockImplementation(async (path) => {
        if (path === '/app/template/access') return { authenticated: true, manage: true };
        if (path === '/app/template') return [approved];
        if (path === '/app/template/manage') return [pending];
        if (path === '/app/template/pending-app') return { ...pending, lastUpdateTime: 1 };
        if (path === '/app/template/pending-app/info/readme.md') return '审核用工单说明';
        throw new Error(path);
      });
    const download = vi
      .spyOn(LocodeApiClient.prototype, 'downloadProjectArchive')
      .mockResolvedValue();
    render(<TemplateCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: '维护模板' }));
    fireEvent.click(await screen.findByRole('button', { name: '下载模板' }));
    await waitFor(() => {
      expect(download).toHaveBeenCalledExactlyOnceWith('/app/template/pending-app/download');
      expect(request).toHaveBeenCalledWith('/app/template/pending-app');
    });
    fireEvent.click(await screen.findByRole('button', { name: '审核' }));
    const dialog = within(await screen.findByRole('main', { name: '查看模板详情' }));
    expect(await dialog.findByText('审核用工单说明')).toBeInTheDocument();
    expect(dialog.getByText('待审核')).toBeInTheDocument();
  });

  it('opens review directly from a pending card and requires comments before rejection', async () => {
    const request = vi
      .spyOn(LocodeApiClient.prototype, 'request')
      .mockImplementation(async (path) => {
        if (path === '/app/template/access') return { authenticated: true, manage: true };
        if (path === '/app/template') return [approved];
        if (path === '/app/template/manage') return [pending, approved];
        if (path === '/app/template/pending-app/review')
          return { ...pending, templateStatus: 'F', reviewComments: '请补充说明' };
        throw new Error(path);
      });
    render(<TemplateCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: '维护模板' }));
    fireEvent.click(await screen.findByRole('button', { name: '审核' }));
    const dialog = within(await screen.findByRole('main', { name: '查看模板详情' }));
    expect(document.querySelector('.template-detail .template-mast--manage')).toBeInTheDocument();
    expect(dialog.getByText('待审内容尚未拉取')).toBeVisible();
    expect(dialog.getAllByRole('button', { name: '拉取待审内容' }).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(dialog.getByRole('button', { name: '下载模板' })).toBeVisible();
    expect(dialog.getByRole('heading', { level: 1, name: '工单应用模板' })).toBeInTheDocument();
    const submit = dialog.getByRole('button', { name: '提交审核' });
    expect(submit).toBeDisabled();
    fireEvent.click(dialog.getByRole('radio', { name: '审核通过' }));
    expect(dialog.getByText(/访客可以浏览模板信息/)).toBeInTheDocument();
    expect(submit).toBeEnabled();
    fireEvent.click(dialog.getByRole('radio', { name: '驳回申请' }));
    expect(submit).toBeDisabled();
    fireEvent.change(dialog.getByRole('textbox', { name: '审核意见' }), {
      target: { value: '请补充说明' },
    });
    fireEvent.click(submit);
    expect(await dialog.findByText('已驳回')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/app/template/pending-app/review', {
      method: 'POST',
      body: { approve: false, comments: '请补充说明' },
    });
    expect(dialog.queryByRole('button', { name: '提交审核' })).toBeNull();
  });

  it('shows a failed sync on its card and refreshes the documentation after retry', async () => {
    let syncAttempts = 0;
    const request = vi
      .spyOn(LocodeApiClient.prototype, 'request')
      .mockImplementation(async (path) => {
        if (path === '/app/template/access') return { authenticated: true, manage: true };
        if (path === '/app/template') return [approved];
        if (path === '/app/template/manage') return [pending];
        if (path === '/app/template/pending-app/sync') {
          if (++syncAttempts === 1) throw new Error('远程同步失败');
          return { ...pending, lastUpdateTime: 1 };
        }
        if (path === '/app/template/pending-app/info/readme.md') return '审核用工单说明';
        throw new Error(path);
      });
    render(<TemplateCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: '维护模板' }));
    const sync = await screen.findByRole('button', { name: '拉取待审内容' });
    fireEvent.click(sync);
    const toast = await screen.findByRole('alert');
    expect(toast).toHaveTextContent('远程同步失败');
    expect(within(sync.closest('article')!).queryByRole('alert')).toBeNull();
    expect(within(sync.closest('article')!).getByText('待审核')).toBeInTheDocument();
    fireEvent.click(within(toast).getByRole('button', { name: '关闭提示' }));
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(sync);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/app/template/pending-app/sync', { method: 'POST' }),
    );
    fireEvent.click(screen.getByRole('button', { name: '审核' }));
    const dialog = within(await screen.findByRole('main', { name: '查看模板详情' }));
    expect(await dialog.findByText('审核用工单说明')).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: '查看详情' })).toBeNull();
    expect(screen.queryByText('远程同步失败')).toBeNull();
  });

  it('opens the shared recent conversations at the latest applicant and preserves the review draft', async () => {
    vi.stubEnv('VITE_IM_CONNECTION_ENABLED', undefined);
    const request = vi
      .spyOn(LocodeApiClient.prototype, 'request')
      .mockImplementation(async (path, options) => {
        if (path === '/app/template/access')
          return { authenticated: true, manage: true, userCode: 'reviewer-1' };
        if (path === '/app/template') return [approved];
        if (path === '/app/template/manage')
          return [
            {
              ...pending,
              creator: 'original-1',
              creatorName: '首次申请人',
              lastUpdator: 'applicant-1',
              lastUpdatorName: '工单申请人',
            },
          ];
        if (path === '/im/message/chat/conversation' || path === '/im/message/chat/read') return;
        if (path === '/im/message/unread/count') return { totalUnreadCount: 0 };
        if (path === '/im/message/conversations')
          return [
            { conversationType: 'C', targetId: 'other-1', targetName: '其他联系人' },
            { conversationType: 'C', targetId: 'applicant-1', targetName: 'applicant-1' },
          ];
        if (path === '/im/message/chat')
          return options?.query?.otherUser === 'applicant-1'
            ? [
                {
                  msgId: 'existing',
                  msgType: 'C',
                  sender: 'applicant-1',
                  receiver: 'reviewer-1',
                  contentType: 'T',
                  content: '原有沟通记录',
                },
              ]
            : [];
        throw new Error(path);
      });
    render(<TemplateCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: '维护模板' }));
    fireEvent.click(await screen.findByRole('button', { name: '审核' }));
    const review = within(await screen.findByRole('main', { name: '查看模板详情' }));
    fireEvent.change(review.getByRole('textbox', { name: '审核意见' }), {
      target: { value: '等待核对' },
    });
    expect(review.getByText('工单申请人')).toBeInTheDocument();
    expect(request).not.toHaveBeenCalledWith('/im/message/chat/conversation', expect.anything());

    const contact = review.getByRole('button', { name: '联系申请人' });
    contact.focus();
    fireEvent.click(contact);
    const imTitle = await screen.findByText('IM 即时通讯', {}, { timeout: 5000 });
    const im = within(imTitle.closest<HTMLElement>('[role="dialog"]')!);
    const applicant = await im.findByRole('button', { name: '打开与工单申请人的会话' });
    expect(applicant).toHaveAttribute('aria-pressed', 'true');
    const chat = within(im.getByRole('region', { name: '聊天内容' }));
    expect(chat.getByText('工单申请人', { selector: '.chat-panel__title' })).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith(
      '/im/message/chat/conversation',
      expect.objectContaining({ method: 'POST', body: { otherUser: 'applicant-1' } }),
    );
    expect(await chat.findByText('原有沟通记录')).toBeInTheDocument();
    expect(chat.getByText('工单申请人', { selector: '.Message-author' })).toBeInTheDocument();
    const other = await im.findByRole('button', { name: '打开与其他联系人的会话' });
    fireEvent.click(other);
    expect(other).toHaveAttribute('aria-pressed', 'true');
    expect(chat.getByText('其他联系人', { selector: '.chat-panel__title' })).toBeInTheDocument();
    fireEvent.click(im.getByRole('button', { name: /close|关闭/i }));
    await waitFor(() => expect(screen.queryByText('IM 即时通讯')).toBeNull());
    expect(contact).toHaveFocus();
    expect(review.getByRole('textbox', { name: '审核意见' })).toHaveValue('等待核对');
    expect(sendPrivateMessage).not.toHaveBeenCalled();
  });

  it('shows the signed-in account, hides self-contact and returns to browsing after logout', async () => {
    localStorage.setItem(LOCODE_CACHE_KEY, JSON.stringify({ accessToken: 'test-session' }));
    let loggedIn = true;
    const request = vi
      .spyOn(LocodeApiClient.prototype, 'request')
      .mockImplementation(async (path) => {
        if (path === '/sys/auth/currentUser')
          return { userCode: 'self-1', userName: '登录用户', loginName: 'review-login' };
        if (path === '/sys/auth/loginInfo') return {};
        if (path === '/sys/auth/logout') {
          loggedIn = false;
          return undefined;
        }
        if (path === '/app/template/access')
          return {
            authenticated: loggedIn,
            manage: loggedIn,
            userCode: loggedIn ? 'self-1' : null,
          };
        if (path === '/app/template/manage')
          return [
            {
              ...pending,
              creator: 'original-user',
              lastUpdator: 'self-1',
              lastUpdatorName: '模板申请人',
            },
          ];
        if (path === '/app/template') return [approved];
        throw new Error(path);
      });
    render(<TemplateCenterPage />);
    const header = within(screen.getByRole('banner'));
    expect(await header.findByText('登录用户')).toBeInTheDocument();
    expect(header.getByRole('link', { name: /^研发中心$/ })).toHaveAttribute('href', '/admin');
    expect(header.queryByRole('link', { name: '登录' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: '维护模板' }));
    expect(await screen.findByRole('heading', { name: '模板审核与维护' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: /模板记录/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '返回模板中心' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: '审核' }));
    const dialog = within(await screen.findByRole('main', { name: '查看模板详情' }));
    expect(dialog.getByText('模板申请人')).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: '联系申请人' })).toBeNull();
    expect(dialog.queryByRole('button', { name: '查看详情' })).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: '返回模板列表' }));
    fireEvent.click(await screen.findByRole('button', { name: '返回模板中心' }));
    expect(await screen.findByRole('heading', { name: /公开模板/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '维护模板' }));
    expect(await screen.findByRole('heading', { name: /模板记录/ })).toBeInTheDocument();
    fireEvent.click(header.getByRole('button', { name: '退出登录' }));
    expect(await header.findByRole('link', { name: '登录' })).toHaveFocus();
    expect(await screen.findByRole('button', { name: '采购应用模板' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '维护模板' })).toBeNull();
    expect(screen.queryByRole('button', { name: '工单应用模板' })).toBeNull();
    expect(request).toHaveBeenCalledWith('/sys/auth/logout', { method: 'POST' });
  });

  it('filters templates via the tag bar, inline card tags, and empty-state reset', async () => {
    const finance = {
      ...approved,
      templateId: 'finance-app',
      templateName: '费用报销',
      templateTags: ['财务', '审批'],
    };
    const hr = {
      ...approved,
      templateId: 'hr-app',
      templateName: '人事入职',
      templateTags: ['人事'],
    };
    vi.spyOn(LocodeApiClient.prototype, 'request').mockImplementation(async (path) =>
      path === '/app/template/access' ? { authenticated: false, manage: false } : [finance, hr],
    );
    render(<TemplateCenterPage />);
    await screen.findByRole('button', { name: finance.templateName });

    const tagGroup = screen.getByRole('group', { name: '按标签筛选' });
    const financeChip = within(tagGroup).getByRole('button', { name: /财务/ });
    const allChip = within(tagGroup).getByRole('button', { name: '全部' });
    expect(allChip).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(financeChip);
    expect(financeChip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: finance.templateName })).toBeVisible();
    expect(screen.queryByRole('button', { name: hr.templateName })).toBeNull();

    // Clicking the active chip toggles back to all templates
    fireEvent.click(financeChip);
    expect(allChip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: hr.templateName })).toBeVisible();

    // Clicking a card's inline tag pill activates that tag filter
    const hrCard = screen.getByRole('button', { name: hr.templateName }).closest('article')!;
    fireEvent.click(within(hrCard).getByRole('button', { name: '人事' }));
    expect(screen.queryByRole('button', { name: finance.templateName })).toBeNull();
    expect(screen.getByRole('button', { name: hr.templateName })).toBeVisible();

    // Combining with an unmatched search shows empty state with reset action
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '不存在的模板' } });
    expect(screen.getByText('暂无匹配的模板')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '清除筛选' }));
    expect(screen.getByRole('button', { name: finance.templateName })).toBeVisible();
    expect(screen.getByRole('button', { name: hr.templateName })).toBeVisible();

    // Switching to list view preserves interactive row tag pills and detail actions
    fireEvent.click(screen.getByRole('radio', { name: '列表' }));
    const financeRow = screen
      .getByRole('button', { name: finance.templateName })
      .closest('article')!;
    fireEvent.click(within(financeRow).getByRole('button', { name: '审批' }));
    expect(screen.getByRole('button', { name: finance.templateName })).toBeVisible();
    expect(screen.queryByRole('button', { name: hr.templateName })).toBeNull();
    expect(within(financeRow).getByRole('button', { name: '查看模板详情' })).toBeVisible();

    // Clicking a tag pill inside template details returns to catalog filtered by that tag
    fireEvent.click(within(financeRow).getByRole('button', { name: '查看模板详情' }));
    const detail = within(await screen.findByRole('main', { name: '查看模板详情' }));
    expect(detail.getByRole('heading', { name: finance.templateName })).toBeVisible();
    fireEvent.click(detail.getByRole('button', { name: '财务' }));
    await screen.findByRole('main', { name: '模板中心' });
    expect(screen.getByRole('button', { name: finance.templateName })).toBeVisible();
    expect(screen.queryByRole('button', { name: hr.templateName })).toBeNull();
  });

  it('loads the next batch from the button when automatic observation is unavailable', async () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const many = Array.from({ length: 16 }, (_, index) => ({
      ...approved,
      templateId: `batch-${index + 1}`,
      templateName: `业务模板 ${index + 1}`,
      templateTags: ['财务'],
    }));
    vi.spyOn(LocodeApiClient.prototype, 'request').mockImplementation(async (path) =>
      path === '/app/template/access' ? { authenticated: false, manage: false } : many,
    );
    const { container } = render(<TemplateCenterPage />);
    await screen.findByRole('button', { name: '业务模板 1' });

    expect(container.querySelectorAll('.template-grid .template-record')).toHaveLength(12);
    expect(container.querySelectorAll('.template-grid .template-skeleton-card')).toHaveLength(4);
    expect(screen.queryByRole('button', { name: '业务模板 16' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '加载更多' }));
    expect(container.querySelectorAll('.template-grid .template-record')).toHaveLength(16);
    expect(container.querySelectorAll('.template-grid .template-skeleton-card')).toHaveLength(0);
    expect(screen.getByRole('button', { name: '业务模板 16' })).toBeVisible();
    expect(screen.getByText(/已显示全部模板/)).toBeVisible();

    fireEvent.click(screen.getByRole('radio', { name: '列表' }));
    expect(container.querySelectorAll('.template-list .template-record')).toHaveLength(10);
    expect(container.querySelectorAll('.template-list .template-skeleton-row')).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: '加载更多' }));
    expect(container.querySelectorAll('.template-list .template-record')).toHaveLength(16);
    expect(container.querySelectorAll('.template-list .template-skeleton-row')).toHaveLength(0);
  });

  it('shows import progress with cancel, then hands off to a new IDE tab on completion', async () => {
    let resolveFirstImport!: (value: unknown) => void;
    let firstAbortSignal: AbortSignal | undefined;
    let importCalls = 0;
    const preparedPayload = {
      uploadId: 'upload-123',
      counts: { objects: 5 },
      objects: [{ objectKey: { kind: 'page', portableKey: 'p1' } }],
    };
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => ({}) as Window);
    vi.spyOn(LocodeApiClient.prototype, 'request').mockImplementation((path, options) => {
      if (path === '/app/template/access')
        return Promise.resolve({ authenticated: true, manage: false });
      if (path === '/app/template') return Promise.resolve([approved]);
      if (path === '/sys/auth/userTenants')
        return Promise.resolve([{ topUnit: 'tenant-1', unitName: '测试租户' }]);
      if (path === '/app/template/import-targets')
        return Promise.resolve([{ applicationId: 'app-1', applicationName: '采购测试工程' }]);
      if (path === '/app/template/approved-app/imports/app-1') {
        importCalls += 1;
        if (importCalls === 1) {
          firstAbortSignal = options?.signal;
          return new Promise((resolve, reject) => {
            resolveFirstImport = resolve;
            options?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
          });
        }
        return Promise.resolve(preparedPayload);
      }
      return Promise.reject(new Error(path));
    });

    render(<TemplateCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: '导入到现有项目' }));

    const dialog = within(await screen.findByRole('dialog'));
    const projectSelect = dialog.getByRole('combobox', { name: '选择目标项目' });
    await waitFor(() => expect(projectSelect).toBeEnabled());
    fireEvent.mouseDown(projectSelect);
    fireEvent.click(await screen.findByText('采购测试工程'));

    const importBtn = dialog.getByRole('button', { name: /从模板导入/ });
    await waitFor(() => expect(importBtn).toBeEnabled());
    fireEvent.click(importBtn);

    expect(await dialog.findByRole('progressbar')).toBeInTheDocument();
    expect(dialog.getByText('校验目标项目与导入权限')).toBeInTheDocument();
    fireEvent.click(dialog.getByRole('button', { name: '取消等待' }));
    expect(firstAbortSignal?.aborted).toBe(true);
    resolveFirstImport(preparedPayload);
    await waitFor(() => expect(dialog.queryByRole('progressbar')).toBeNull());

    fireEvent.click(dialog.getByRole('button', { name: /从模板导入/ }));
    expect(await dialog.findByText('模板资源包已准备就绪')).toBeInTheDocument();
    expect(dialog.getByText('共 5 项资源待确认导入')).toBeInTheDocument();
    expect(openSpy).toHaveBeenCalledTimes(1);
    const [openedUrl, targetName, features] = openSpy.mock.calls[0]!;
    expect(targetName).toBe('_blank');
    expect(features).toBe('noopener,noreferrer');
    const parsed = new URL(String(openedUrl), 'https://example.test');
    expect(parsed.pathname).toBe('/ide');
    expect(parsed.searchParams.get('id')).toBe('app-1');
    expect(parsed.searchParams.get('templateImport')).toBe('approved-app');
    const handoffToken = parsed.searchParams.get('templateUpload');
    expect(handoffToken).toBeTruthy();
    expect(
      consumeTemplateImportHandoff(handoffToken!, {
        applicationId: 'app-1',
        templateId: 'approved-app',
      }),
    ).toEqual(preparedPayload);
    expect(
      consumeTemplateImportHandoff(handoffToken!, {
        applicationId: 'app-1',
        templateId: 'approved-app',
      }),
    ).toBeUndefined();
  });

  it('offers a manual open-editor button when browser blocks the new window', async () => {
    const openSpy = vi
      .spyOn(window, 'open')
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({} as Window);
    vi.spyOn(LocodeApiClient.prototype, 'request').mockImplementation(async (path) => {
      if (path === '/app/template/access') return { authenticated: true, manage: false };
      if (path === '/app/template') return [approved];
      if (path === '/sys/auth/userTenants') return [{ topUnit: 'tenant-1', unitName: '测试租户' }];
      if (path === '/app/template/import-targets')
        return [{ applicationId: 'app-1', applicationName: '采购测试工程' }];
      if (path === '/app/template/approved-app/imports/app-1') {
        return { uploadId: 'upload-blocked', counts: { objects: 2 } };
      }
      throw new Error(path);
    });

    render(<TemplateCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: '导入到现有项目' }));
    const dialog = within(await screen.findByRole('dialog'));
    const projectSelect = dialog.getByRole('combobox', { name: '选择目标项目' });
    await waitFor(() => expect(projectSelect).toBeEnabled());
    fireEvent.mouseDown(projectSelect);
    fireEvent.click(await screen.findByText('采购测试工程'));
    const importBtn = dialog.getByRole('button', { name: /从模板导入/ });
    await waitFor(() => expect(importBtn).toBeEnabled());
    fireEvent.click(importBtn);

    expect(await dialog.findByText(/浏览器拦截了自动弹出新窗口/)).toBeInTheDocument();
    fireEvent.click(dialog.getByRole('button', { name: /打开工程编辑模式/ }));
    expect(openSpy).toHaveBeenCalledTimes(2);
    expect(
      await dialog.findByText(/已在新窗口打开「采购测试工程」工程编辑模式/),
    ).toBeInTheDocument();
  });

  it('filters maintenance list by status and version upgrade and shows sync only when needed', async () => {
    const communityPending = {
      ...pending,
      templateId: 'community-pending',
      templateName: '社区待审模板',
      templateType: 'F' as const,
      templateTags: ['客服'],
      latestVersionLabel: 'v1.0.0',
    };
    const upgradableApproved = {
      ...approved,
      templateId: 'upgradable-approved',
      templateName: '可升级模板',
      syncedVersionLabel: 'v1.0.0',
      latestVersionLabel: 'v1.2.0',
      hasNewVersion: true,
      lastUpdateTime: 1000,
    };
    const currentApproved = {
      ...approved,
      templateId: 'current-approved',
      templateName: '已最新模板',
      syncedVersionLabel: 'v2.0.0',
      latestVersionLabel: 'v2.0.0',
      hasNewVersion: false,
      lastUpdateTime: 2000,
    };
    const request = vi
      .spyOn(LocodeApiClient.prototype, 'request')
      .mockImplementation(async (path, options) => {
        if (path === '/app/template/access') return { authenticated: true, manage: true };
        if (path === '/app/template') return [upgradableApproved, currentApproved];
        if (path === '/app/template/manage')
          return [communityPending, upgradableApproved, currentApproved];
        if (path === '/app/template/community-pending/review') {
          const body = options?.body as { templateType?: 'T' | 'F'; templateTags?: string[] };
          return {
            ...communityPending,
            templateStatus: 'T',
            templateType: body.templateType ?? 'F',
            templateTags: body.templateTags ?? ['客服'],
            syncedVersionLabel: 'v1.0.0',
            hasNewVersion: false,
            lastUpdateTime: 3000,
          };
        }
        throw new Error(path);
      });

    render(<TemplateCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: '维护模板' }));
    expect(await screen.findByRole('heading', { name: '模板审核与维护' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '社区待审模板' })).toBeVisible();

    const manageOfficialSwitch = screen.getByRole('switch', { name: '仅看官方' });
    expect(manageOfficialSwitch).not.toBeChecked();
    fireEvent.click(manageOfficialSwitch);
    expect(manageOfficialSwitch).toBeChecked();
    expect(screen.queryByRole('button', { name: '社区待审模板' })).toBeNull();
    fireEvent.click(manageOfficialSwitch);
    expect(screen.getByRole('button', { name: '社区待审模板' })).toBeVisible();

    const upgradableRow = screen.getByRole('button', { name: '可升级模板' }).closest('article')!;
    expect(within(upgradableRow).getByRole('button', { name: /同步至 v1\.2\.0/ })).toBeVisible();

    const currentRow = screen.getByRole('button', { name: '已最新模板' }).closest('article')!;
    expect(within(currentRow).queryByRole('button', { name: /同步/ })).toBeNull();

    const statusBar = screen.getByRole('group', { name: '状态' });
    fireEvent.click(within(statusBar).getByRole('button', { name: /有新版本/ }));
    expect(screen.getByRole('button', { name: '可升级模板' })).toBeVisible();
    expect(screen.queryByRole('button', { name: '已最新模板' })).toBeNull();
    expect(screen.queryByRole('button', { name: '社区待审模板' })).toBeNull();

    fireEvent.click(within(statusBar).getByRole('button', { name: /待审核/ }));
    expect(screen.getByRole('button', { name: '社区待审模板' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '审核' }));

    const detail = within(await screen.findByRole('main', { name: '查看模板详情' }));
    expect(detail.getByText('待审版本')).toBeInTheDocument();
    expect(detail.getByText('客服')).toBeInTheDocument();
    fireEvent.click(detail.getByRole('radio', { name: '审核通过' }));
    expect(detail.getByText(/审核通过时可同时确认模板类型与标签/)).toBeInTheDocument();
    fireEvent.click(detail.getByRole('button', { name: '提交审核' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/app/template/community-pending/review', {
        method: 'POST',
        body: {
          approve: true,
          comments: '',
          templateType: 'F',
          templateTags: ['客服'],
        },
      }),
    );
    expect(detail.getByRole('button', { name: '重新拉取快照' })).toBeVisible();
    expect(detail.getByRole('button', { name: '下载模板' })).toBeVisible();
    expect(detail.getByRole('button', { name: '禁用模板' })).toBeVisible();
    expect(detail.getByRole('button', { name: '删除模板' })).toBeVisible();
  });
});
