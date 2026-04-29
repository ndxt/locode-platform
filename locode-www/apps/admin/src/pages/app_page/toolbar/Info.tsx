import { PlayCircleOutlined, QuestionCircleOutlined, SettingOutlined } from '@ant-design/icons';
import { Avatar, Drawer, Dropdown, Spin, Tooltip, message } from 'antd';
import { forwardRef, useImperativeHandle, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { appApi, groupApi } from '@/api';
import { Empty } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import type { MemberRow, ToolbarPanelRef } from '../types';
import SetMember from './operation/SetMember';

const colorList = ['#7e96c6', '#597ef7', '#13a8a8', '#fa8c16', '#884898'];

const Info = forwardRef<ToolbarPanelRef>(function Info(_, ref) {
  const navigate = useNavigate();
  const { applicationId = '' } = useParams();
  const appInfo = useStore((state) => state.appInfo);
  const userInfo = useStore((state) => state.userInfo);
  const themeDark = useStore((state) => state.themeDark);
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<MemberRow[]>([]);

  const memberCodes = useMemo(() => members.map((item) => item.userCode), [members]);

  const reload = async (): Promise<void> => {
    setLoading(true);
    const response = await groupApi.list({
      topUnit: resolveUserInfo(userInfo).topUnit,
      groupId: appInfo.applicationId || applicationId,
      pageSize: -1,
    });
    const payload = response?.data as
      | { code?: number; data?: { objList?: MemberRow[] } | MemberRow[] }
      | undefined;
    if (payload?.code === 0) {
      const data = Array.isArray(payload.data) ? payload.data : payload.data?.objList;
      setMembers(data ?? []);
    }
    setLoading(false);
  };

  const open = (): void => {
    setVisible(true);
    void reload();
  };

  const removeMember = async (row: MemberRow): Promise<void> => {
    const groupId = String(appInfo.applicationId || applicationId || '');
    const userCode = String(row.userCode ?? '');
    if (!groupId || !userCode) return;

    const response = await groupApi.remove({
      topUnit: resolveUserInfo(userInfo).topUnit,
      groupId,
      userCode,
    });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
      return;
    }

    message.error(payload?.message || '删除失败');
  };

  useImperativeHandle(ref, () => ({ open }));

  return (
    <Drawer
      title={String(appInfo.appName ?? '') || '应用信息'}
      placement="right"
      size={500}
      closable={false}
      styles={{ mask: { background: 'transparent' } }}
      className={themeDark ? 'app_toolbar_drawer useDark' : 'app_toolbar_drawer'}
      open={visible}
      onClose={() => setVisible(false)}
    >
      <div className="info_panel">
        <div className="operate">
          <div style={{ display: 'flex' }}>
            <SetMember disabledOption={memberCodes} onOk={() => void reload()} />
            <Tooltip title="运行">
              <PlayCircleOutlined
                className="green"
                onClick={() =>
                  window.open(appApi.preview(String(appInfo.applicationId ?? applicationId)))
                }
              />
            </Tooltip>
            <Tooltip title="设置">
              <SettingOutlined
                className="orange"
                onClick={() => navigate(`/app/${applicationId}/setting`)}
              />
            </Tooltip>
            <Tooltip title="帮助">
              <QuestionCircleOutlined
                className="gray"
                onClick={() => window.open(`/locode/doc/#/PageKnowedgeBase/${applicationId}/`)}
              />
            </Tooltip>
          </div>
        </div>
        {loading ? (
          <Spin className="center" />
        ) : members.length ? (
          <ul className="members">
            {members.map((item, index) => {
              const name = String(item.userName || item.userCode || '');
              const authDesc = String(item.authDesc ?? '').trim();
              const isManager = String(item.roleCode ?? '').toLowerCase() === 'manager';
              const memberContent = (
                <li onContextMenu={(event) => event.stopPropagation()}>
                  <Tooltip title={authDesc || undefined}>
                    <div className="member_inner">
                      <Avatar
                        className="avatar"
                        style={{
                          backgroundColor:
                            item.userCode === appInfo.creator
                              ? '#884898'
                              : colorList[index % colorList.length],
                        }}
                      >
                        {name.slice(0, 1)}
                      </Avatar>
                      <div className="member_info">
                        <span>{name}</span>
                        <span>{String(item.roleCode ?? '')}</span>
                      </div>
                    </div>
                  </Tooltip>
                </li>
              );

              if (isManager) {
                return <div key={String(item.userCode ?? index)}>{memberContent}</div>;
              }

              return (
                <Dropdown
                  key={String(item.userCode ?? index)}
                  trigger={['contextMenu']}
                  menu={{
                    items: [{ key: 'remove', label: '删除', danger: true }],
                    onClick: ({ domEvent }) => {
                      domEvent.stopPropagation();
                      void removeMember(item);
                    },
                  }}
                >
                  {memberContent}
                </Dropdown>
              );
            })}
          </ul>
        ) : (
          <Empty className="center" />
        )}
      </div>
    </Drawer>
  );
});

export default Info;

