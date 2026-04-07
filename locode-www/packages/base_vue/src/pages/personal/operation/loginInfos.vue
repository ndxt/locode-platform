<template>
  <a-table
    size="small"
    :loading="loading"
    :columns="columns"
    :dataSource="list"
    :rowKey="(row) => row.accessToken"
    :pagination="false"
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.dataIndex === 'loginTime'">
        {{ record.loginTime ? new Date(record.loginTime).toLocaleString() : '-' }}
      </template>
      <template v-if="column.dataIndex === 'loginSource'">
        {{ record.loginSource || '-' }}
      </template>
      <template v-if="column.dataIndex === 'loginType'">
        {{ loginTypeMap[record.loginType] || record.loginType || '-' }}
      </template>
      <template v-if="column.dataIndex === 'autoLogin'">
        <a-tag :color="record.autoLogin ? 'green' : ''">{{
          record.autoLogin ? '已开启' : '未开启'
        }}</a-tag>
      </template>
      <template v-if="column.dataIndex === 'operate'">
        <a-popconfirm
          v-if="record.autoLogin"
          title="确定关闭自动登录？"
          @confirm="cancelAutoLogin(record)"
        >
          <a-button type="link" size="small">关闭自动登录</a-button>
        </a-popconfirm>
        <a-popconfirm title="确定删除该登录信息？" @confirm="deleteLoginInfo(record)">
          <a-button type="link" size="small" danger>删除</a-button>
        </a-popconfirm>
      </template>
    </template>
    <template #emptyText>
      <a-empty :image="Empty.PRESENTED_IMAGE_SIMPLE" description="暂无登录信息" />
    </template>
  </a-table>
</template>

<script setup>
import { ref, onMounted } from 'vue';
import { message, Empty } from 'ant-design-vue';
import { personalApi } from '@/api';

const loading = ref(false);
const list = ref([]);

const loginTypeMap = {
  A: '自动登录',
  P: '密码',
  T: '第三方认证',
  E: '企业认证',
  K: 'USB_KEY',
  B: '生物认证',
};

const columns = [
  { title: '登录时间', dataIndex: 'loginTime', width: 180 },
  { title: '登录设备', dataIndex: 'loginSource', width: 150 },
  { title: '验证方式', dataIndex: 'loginType', width: 120 },
  { title: '自动登录', dataIndex: 'autoLogin', width: 100 },
  { title: '操作', dataIndex: 'operate', width: 200 },
];

const reload = async () => {
  loading.value = true;
  const { code, data } = await personalApi.loginInfos();
  if (code === 0) {
    list.value = Array.isArray(data) ? data : [];
  }
  loading.value = false;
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

const deleteLoginInfo = async (row) => {
  const { code } = await personalApi.deleteLoginInfo(row.loginSource);
  if (code === 0) {
    message.success('已删除');
    reload();
  }
};

onMounted(reload);
</script>
