import {
  CheckOutlined,
  CloseOutlined,
  FrownOutlined,
  LogoutOutlined,
  UserOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import {
  Avatar,
  Button,
  Card,
  Descriptions,
  Popconfirm,
  Spin,
  Tag,
  Tooltip,
  Upload,
  message,
} from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { fileApi, personalApi, userApi } from '@/api';
import { Empty } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import JoinTenant from './operation/JoinTenant';
import LoginInfos from './operation/LoginInfos';
import SetEmail from './operation/SetEmail';
import SetInfo from './operation/SetInfo';
import SetPassword from './operation/SetPassword';
import SetPhone from './operation/SetPhone';
import './style.less';
import type { OrgOperateProps, PersonalRow } from './types';

const orgTabs = [
  { key: 'O', label: '机构/组织/团队' },
  { key: 'U', label: '待审核租户' },
  { key: 'T', label: '待确认租户' },
];

export default function PersonalPage() {
  const userInfo = useStore((state) => state.userInfo);
  const reloadUser = useStore((state) => state.reloadUser);
  const info = resolveUserInfo(userInfo);
  const [orgActive, setOrgActive] = useState('O');
  const [orgLoading, setOrgLoading] = useState(false);
  const [orgList, setOrgList] = useState<PersonalRow[]>([]);

  const userTag = useMemo(() => {
    if (info.userStatus === 'T') return { text: '正常', color: 'green' };
    if (info.userStatus === 'F') return { text: '禁用', color: 'red' };
    return { text: '失效', color: 'red' };
  }, [info.userStatus]);

  const sexText = useMemo(() => {
    if (info.userSex === 'M') return '男';
    if (info.userSex === 'W') return '女';
    return '暂无';
  }, [info.userSex]);

  const avatarUrl = info.avatarImage ? fileApi.downloadFile(String(info.avatarImage)) : '';

  const refreshUser = async (mode: 'info' | 'appSet' | 'tenants' = 'info'): Promise<void> => {
    await reloadUser(mode);
  };

  const reloadOrg = async (): Promise<void> => {
    setOrgLoading(true);
    if (orgActive === 'O') {
      const response = await userApi.listTenant();
      const payload = response?.data as { code?: number; data?: PersonalRow[] } | undefined;
      setOrgList(payload?.code === 0 && Array.isArray(payload.data) ? payload.data : []);
    } else {
      const response = await personalApi.applyList({
        topUnit: info.topUnit,
        applyType: orgActive,
        applyStates: orgActive === 'U' ? ['A', 'R'] : ['A'],
      });
      const payload = response?.data as { code?: number; data?: PersonalRow[] } | undefined;
      setOrgList(payload?.code === 0 && Array.isArray(payload.data) ? payload.data : []);
    }
    setOrgLoading(false);
  };

  const quitOrg = async (topUnit: string): Promise<void> => {
    const response = await personalApi.quitTenant({ topUnit });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('已退出');
      await reloadOrg();
      await refreshUser('tenants');
    }
  };

  const revokeOrg = async (topUnit: string): Promise<void> => {
    const response = await personalApi.cancelJoinTenant({ topUnit, userCode: info.userCode });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('已撤销');
      await reloadOrg();
      await refreshUser('tenants');
    }
  };

  const replyOrg = async (topUnit: string, accept: boolean): Promise<void> => {
    const params = { topUnit, userCode: info.userCode };
    const response = accept
      ? await personalApi.acceptTenant(params)
      : await personalApi.rejectTenant(params);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success(accept ? '已同意' : '已拒绝');
      await reloadOrg();
      await refreshUser('tenants');
    }
  };

  useEffect(() => {
    void reloadOrg();
  }, [orgActive, info.topUnit]);

  return (
    <div className="personal_panel">
      <div className="title">
        <div>
          <label>基本信息</label>
          <Tag variant="filled" color={userTag.color}>
            {userTag.text}
          </Tag>
        </div>
      </div>
      <div className="user-header">
        <div className="avatar-wrapper">
          <Avatar size={80} {...(avatarUrl ? { src: avatarUrl } : {})} icon={<UserOutlined />} />
          <Upload
            beforeUpload={(file) => {
              if (!file.type.startsWith('image/')) {
                message.error('只能上传图片文件');
                return Upload.LIST_IGNORE;
              }
              if (file.size / 1024 / 1024 >= 2) {
                message.error('图片大小不能超过2MB');
                return Upload.LIST_IGNORE;
              }
              return true;
            }}
            customRequest={async ({ file, onSuccess, onError }: any) => {
              try {
                const formData = new FormData();
                formData.append('file', file);
                const response = await fileApi.whole(formData, {
                  topUnit: 'system',
                  applicationId: 'locode',
                  libraryId: 'locode',
                  folderPath: 'avatar',
                  fileName: file.name,
                });
                const payload = response?.data as
                  | { code?: number; data?: { fileId?: string }; message?: string }
                  | undefined;
                if (payload?.code === 0) {
                  const updateResponse = await personalApi.updateSelf({
                    ...info,
                    avatarImage: payload.data?.fileId,
                  });
                  const updatePayload = updateResponse?.data as
                    | { code?: number; message?: string }
                    | undefined;
                  if (updatePayload?.code === 0) {
                    message.success('头像更新成功');
                    await refreshUser();
                    onSuccess?.(payload.data);
                    return;
                  }
                }
                onError?.(new Error(payload?.message || '头像更新失败'));
                message.error(payload?.message || '头像更新失败');
              } catch (error) {
                onError?.(error as Error);
                message.error('上传失败');
              }
            }}
            showUploadList={false}
            accept="image/*"
          >
            <Button size="small" className="avatar-btn">
              更换头像
            </Button>
          </Upload>
        </div>
        <div className="user-info">
          <Descriptions
            size="small"
            items={[
              { key: 'userName', label: '姓名', children: String(info.userName ?? '') },
              { key: 'userSex', label: '性别', children: sexText },
              {
                key: 'userBirthday',
                label: '生日',
                children: info.userBirthday ? String(info.userBirthday).substring(0, 10) : '暂无',
              },
              {
                key: 'phoneNumber',
                label: '手机',
                children: (
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    {String(info.phoneNumber ?? '暂无')}
                    <SetPhone userInfo={info} onOk={() => void refreshUser()} />
                  </div>
                ),
              },
              {
                key: 'emailId',
                label: '邮箱',
                children: (
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    {String(info.emailId ?? '暂无')}
                    <SetEmail userInfo={info} onOk={() => void refreshUser()} />
                  </div>
                ),
              },
              {
                key: 'password',
                label: '密码',
                children: (
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    ******
                    <SetPassword userInfo={info} />
                  </div>
                ),
              },
              {
                key: 'userDesc',
                label: '描述',
                span: 2,
                children: String(info.userDesc ?? '暂无'),
              },
              {
                key: 'operation',
                children: <SetInfo userInfo={info} onOk={() => void refreshUser()} />,
              },
            ]}
          />
        </div>
      </div>
      <Card
        activeTabKey={orgActive}
        tabList={orgTabs}
        tabBarExtraContent={
          <div style={{ display: 'flex' }}>
            <Button size="small" style={{ margin: '0 5px' }} onClick={() => void reloadOrg()}>
              刷新
            </Button>
            <JoinTenant onOk={() => void reloadOrg()} />
          </div>
        }
        onTabChange={setOrgActive}
      >
        {orgLoading ? (
          <Spin className="center" />
        ) : orgList.length ? (
          orgList.map((item, index) => (
            <Card.Grid key={String(item.topUnit ?? index)}>
              <b>{String(item.tenantName ?? '暂无名称')}</b>
              <p>{String(item.tenantDesc ?? '')}</p>
              <div className="operate">
                <OrgOperate
                  item={item}
                  active={orgActive}
                  onQuit={quitOrg}
                  onRevoke={revokeOrg}
                  onReply={replyOrg}
                />
              </div>
              {info.topUnit === item.topUnit ? (
                <span className="current green">当前登录</span>
              ) : null}
            </Card.Grid>
          ))
        ) : (
          <Empty className="center" />
        )}
      </Card>
      <div className="title login_info">
        <label>登录信息</label>
      </div>
      <LoginInfos />
    </div>
  );
}

function OrgOperate({ item, active, onQuit, onRevoke, onReply }: OrgOperateProps) {
  const topUnit = String(item.topUnit ?? '');
  const tenantName = String(item.tenantName ?? '暂无名称');

  if (item.applyState === 'R') {
    return (
      <Tooltip title={`拒绝：${String(item.approveRemark ?? '')}`} placement="bottom">
        <FrownOutlined className="red" style={{ cursor: 'default' }} />
      </Tooltip>
    );
  }

  if (active === 'O') {
    return (
      <Popconfirm title={`退出租户（${tenantName}）?`} onConfirm={() => void onQuit(topUnit)}>
        <Tooltip title="退出" placement="bottom">
          <LogoutOutlined className="red" style={{ fontSize: 18 }} />
        </Tooltip>
      </Popconfirm>
    );
  }

  if (active === 'U') {
    return (
      <Popconfirm title={`撤销申请加入（${tenantName}）?`} onConfirm={() => void onRevoke(topUnit)}>
        <Tooltip title="撤销" placement="bottom">
          <UndoOutlined className="orange" style={{ fontSize: 18 }} />
        </Tooltip>
      </Popconfirm>
    );
  }

  return (
    <>
      <Popconfirm
        title={`同意加入租户（${tenantName}）?`}
        onConfirm={() => void onReply(topUnit, true)}
      >
        <Tooltip title="同意" placement="bottom">
          <CheckOutlined className="green" style={{ fontSize: 18 }} />
        </Tooltip>
      </Popconfirm>
      <Popconfirm
        title={`拒绝加入租户（${tenantName}）?`}
        onConfirm={() => void onReply(topUnit, false)}
      >
        <Tooltip title="拒绝" placement="bottom">
          <CloseOutlined className="red" style={{ fontSize: 18 }} />
        </Tooltip>
      </Popconfirm>
    </>
  );
}
