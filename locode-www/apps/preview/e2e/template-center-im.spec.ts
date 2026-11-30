import { expect, test } from '@playwright/test';

test('模板审核 IM 定位申请人、支持跨租户工作组并在关闭后返回审核', async ({ page }) => {
  const applicant = { userCode: 'applicant', userName: '最近申请人' };
  const workGroups = [
    { groupId: 'project-a', groupType: 'W', groupName: '甲项目群', topUnit: 'tenant-a' },
    { groupId: 'project-b', groupType: 'W', groupName: '乙项目群', topUnit: 'tenant-b' },
  ];
  const groupQueries = new Set<string>();
  const responses: Record<string, unknown> = {
    '/app/template/access': { authenticated: true, manage: true, userCode: 'reviewer' },
    '/app/template/manage': [
      {
        templateId: 'template-focus',
        templateName: '工单模板',
        templateStatus: 'A',
        templateType: 'T',
        templateTags: [],
        lastUpdator: applicant.userCode,
        lastUpdatorName: applicant.userName,
      },
    ],
    '/im/message/unread/count': { totalUnreadCount: 0 },
    '/im/message/conversations': [
      { conversationType: 'C', targetId: applicant.userCode, targetName: applicant.userName },
    ],
    '/im/message/chat': [],
    '/im/message/chat/conversation': null,
    '/im/message/chat/read': null,
    '/im/group/my': workGroups,
    '/im/group/project-b': workGroups[1],
    '/im/group/project-b/members': [],
    '/im/message/group/project-b': [],
    '/im/message/group/project-b/read': null,
  };
  await page.route('**/apis/locode/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice('/apis/locode'.length);
    if (path === '/im/group/my') groupQueries.add(url.searchParams.toString());
    return route.fulfill({ json: { code: 0, data: responses[path] } });
  });
  await page.goto('/template');
  await page.getByRole('button', { name: '审核', exact: true }).click();
  const review = page.getByRole('dialog', { name: /审核/ });
  const comments = review.getByRole('textbox', { name: '审核意见' });
  await comments.fill('请核对说明');
  const contact = review.getByRole('button', { name: '联系申请人' });
  await contact.click();

  const im = page.getByRole('dialog', { name: /IM 即时通讯/ });
  const chat = im.getByRole('region', { name: '聊天内容' });
  const rail = im.getByRole('navigation', { name: '聊天目录' });
  await expect(rail.getByRole('button', { name: '消息' })).toHaveAttribute('aria-pressed', 'true');
  await expect(rail.getByRole('button', { name: '组织/机构' })).toHaveCount(0);
  await expect(im.getByRole('button', { name: '打开与最近申请人的会话' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const composer = chat.getByRole('textbox');
  await composer.click();
  await expect(composer).toBeFocused();
  await page.keyboard.type('draft message');
  await expect(composer).toHaveValue('draft message');
  await rail.getByRole('button', { name: '工作组' }).click();
  await expect(im.getByRole('button', { name: '打开与甲项目群的会话' })).toBeVisible();
  await im.getByRole('button', { name: '打开与乙项目群的会话' }).click();
  await expect(chat.getByText('乙项目群', { exact: true })).toBeVisible();
  expect([...groupQueries]).toEqual(['groupType=W']);
  await im.getByRole('button', { name: /Close|关闭/i }).click();
  await expect(im).toBeHidden();
  await expect(contact).toBeFocused();
  await expect(comments).toHaveValue('请核对说明');
});
