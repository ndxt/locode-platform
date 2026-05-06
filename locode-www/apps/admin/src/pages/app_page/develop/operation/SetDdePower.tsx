import { DeleteOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { Popconfirm, Tooltip, Tree, message } from 'antd';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ddeScopeApi, powerApi } from '@/api';
import { Table, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { developDdePowerColumns } from '../../columns';
import type { RoleNode, ScopeOperationProps, SetDdePowerProps, TreeKeyList } from '../../types';
import SetDdeScope from './SetDdeScope';

export default function SetDdePower({ row }: SetDdePowerProps) {
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [searchParams] = useSearchParams();
  const moduleId = searchParams.get('moduleId') || '';
  const [roleData, setRoleData] = useState<RoleNode[]>([]);
  const [checkedKeys, setCheckedKeys] = useState<TreeKeyList>([]);
  const [selectedKeys, setSelectedKeys] = useState<TreeKeyList>([]);
  const [powerMap, setPowerMap] = useState<Record<string, Record<string, unknown>>>({});
  const [scopeRows, setScopeRows] = useState<Record<string, unknown>[]>([]);

  const reloadRoles = async (): Promise<void> => {
    const [roleResponse, powerResponse] = await Promise.all([
      powerApi.listRole({ topUnit: String(row.topUnit ?? topUnit) }),
      powerApi.listApiPower({ optApiId: row.optApiId }),
    ]);
    const rolePayload = roleResponse?.data as
      | { code?: number; data?: Array<Record<string, unknown>> }
      | undefined;
    const powerPayload = powerResponse?.data as
      | { code?: number; data?: Array<Record<string, unknown>> }
      | undefined;
    if (rolePayload?.code !== 0 || powerPayload?.code !== 0) return;

    const powers: Record<string, Record<string, unknown>> = {};
    (powerPayload.data ?? []).forEach((item) => {
      powers[String(item.roleCode ?? '')] = {
        roleCode: item.roleCode,
        optApiId: row.optApiId,
        optScopeCodes: item.optScopeCodes || '',
      };
    });
    const roles = (rolePayload.data ?? []).map((item) => ({
      key: String(item.roleCode ?? ''),
      title: String(item.roleName ?? ''),
      isLeaf: true,
    }));
    setPowerMap(powers);
    setRoleData(roles);
    const nextCheckedKeys = Object.keys(powers);
    setCheckedKeys(nextCheckedKeys);
    const firstCheckedKey = nextCheckedKeys[0];
    setSelectedKeys(firstCheckedKey ? [firstCheckedKey] : roles[0]?.key ? [roles[0].key] : []);
  };

  const reloadScopes = async (): Promise<void> => {
    const response = await ddeScopeApi.list(moduleId);
    const payload = response?.data as
      | { code?: number; data?: Array<Record<string, unknown>> }
      | undefined;
    setScopeRows(payload?.code === 0 ? (payload.data ?? []) : []);
  };

  const changeRolePower = async (keys: unknown, info: any): Promise<void> => {
    const roleCode = String(info?.node?.key ?? '');
    if (!roleCode) return;
    const previousCheckedKeys = checkedKeys;
    const keyPayload = keys as TreeKeyList | { checked?: TreeKeyList };
    const nextCheckedKeys = Array.isArray(keyPayload) ? keyPayload : (keyPayload.checked ?? []);
    let response;
    if (info.checked) {
      response = await powerApi.addRolePower(
        powerMap[roleCode] ?? {
          topUnit,
          roleCode,
          optApiId: row.optApiId,
          optScopeCodes: '',
        },
      );
    } else {
      response = await powerApi.removeRolePower(roleCode, String(row.optApiId ?? ''));
    }
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('设置成功');
      setCheckedKeys(nextCheckedKeys);
      await reloadRoles();
    } else {
      message.error(payload?.message || '设置失败');
      setCheckedKeys(previousCheckedKeys);
    }
  };

  const removeScope = async (scope: Record<string, unknown>): Promise<void> => {
    const response = await ddeScopeApi.remove(String(scope.optScopeCode ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reloadScopes();
    }
  };

  const afterOpen = async (read: () => void): Promise<void> => {
    await Promise.all([reloadRoles(), reloadScopes()]);
    read();
  };

  const handleClose = (): void => {
  setRoleData([]);
  setCheckedKeys([]);
  setSelectedKeys([]);
  setPowerMap({});
  setScopeRows([]);
  };

  return (
    <Modal
      title={`设置（${String(row.optName ?? '')}）权限角色`}
      width={1000}
      footer={null}
      styles={{ body: { display: 'flex', maxHeight: 600 } }}
      after={afterOpen}
      close={handleClose}
    >
      <Tooltip key="trigger" title="权限角色">
        <SafetyCertificateOutlined className="orange" />
      </Tooltip>
      <div className="dde_power_panel panel_div">
        <div className="left">
          <Tree
            blockNode
            checkable
            treeData={roleData}
            checkedKeys={checkedKeys}
            selectedKeys={selectedKeys}
            onSelect={(keys) => setSelectedKeys(keys)}
            onCheck={(keys, info) => void changeRolePower(keys, info)}
          />
        </div>
        <div className="right">
          <div className="title">
            数据范围权限
            <SetDdeScope onOk={() => void reloadScopes()} />
          </div>
          <Table data={scopeRows} columns={developDdePowerColumns}>
            <ScopeOperation key="operation" onReload={reloadScopes} onRemove={removeScope} />
          </Table>
        </div>
      </div>
    </Modal>
  );
}

function ScopeOperation({ row, onReload, onRemove }: ScopeOperationProps) {
  if (!row) return null;

  return (
    <>
      <SetDdeScope row={row} onOk={() => void onReload()} />
      <Popconfirm
        title={`删除（${String(row.scopeName ?? '')}）？`}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </>
  );
}
