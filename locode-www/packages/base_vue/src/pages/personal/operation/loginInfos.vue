<template>
  <Table ref="TableRef" column="personalLoginInfosColumn" :query="personalApi.loginInfos" style="overflow: initial;">
    <template #loginType="row">{{ loginTypeMap[row.loginType] || row.loginType || '-' }}</template>
    <template #autoLogin="row">
      <a-tag :color="row.autoLogin ? 'green' : ''">{{ row.autoLogin ? '已开启' : '未开启' }}</a-tag>
    </template>
    <template #operation="row">
      <a-popconfirm title="关闭自动登录？" @confirm="cancelAutoLogin(row)">
        <a-tooltip title="关闭自动登录" placement="left">
          <CloseCircleOutlined v-if="row.autoLogin" class="blue" />
        </a-tooltip>
      </a-popconfirm>
      <a-popconfirm title="删除该登录信息？" @confirm="deleteLoginInfo(row)">
        <DeleteOutlined class="red" />
      </a-popconfirm>
    </template>
  </Table>
</template>

<script setup>
import { ref, onMounted, nextTick } from 'vue';
import { message } from 'ant-design-vue';
import { personalApi } from '@/api';
import { Table } from '@/components';

const TableRef = ref(null)
const loginTypeMap = {
  A: '自动登录',
  P: '密码',
  T: '第三方认证',
  E: '企业认证',
  K: 'USB_KEY',
  B: '生物认证',
};
const reload = async () => {
  await nextTick()
  await TableRef.value.reload()
};
const cancelAutoLogin = async (row) => {
  const { code } = await personalApi.cancelAutoLogin({
    accessToken: row.accessToken,
    userCode: row.userCode,
    loginSource: row.loginSource,
  });
  if (code === 0) {
    message.success('已关闭自动登录');
    reload();
  }
};

const deleteLoginInfo = async ({ loginSource }) => {
  const { code } = await personalApi.deleteLoginInfo(loginSource);
  if (code === 0) {
    message.success('已删除');
    reload();
  }
};

onMounted(reload);
</script>
