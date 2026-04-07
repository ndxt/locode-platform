<template>
  <div class="panel_div">
    <a-descriptions v-if="Object.keys(current).length">
      <a-descriptions-item label="Logo">
        <a-avatar :src="fileApi.preview(current.logoFileId)">
          <template #icon>
            <UsergroupAddOutlined />
          </template>
        </a-avatar>
      </a-descriptions-item>
      <a-descriptions-item label="编码">{{ current.topUnit }}</a-descriptions-item>
      <a-descriptions-item label="名称">{{ current.tenantName }}</a-descriptions-item>
      <a-descriptions-item label="归属人">
        <UserSelect v-model:value="current.ownUser" readonly />
      </a-descriptions-item>
      <a-descriptions-item label="状态">
        <a-tag :bordered="false" :color="tenantStatus.color">{{ tenantStatus.text }}</a-tag>
      </a-descriptions-item>
      <a-descriptions-item label="应用数量">{{ current.appNumberLimit || 0 }}</a-descriptions-item>
      <a-descriptions-item label="数据库数量">{{
        current.databaseNumberLimit || 0
      }}</a-descriptions-item>
      <a-descriptions-item label="用户数量">{{ current.userNumberLimit || 0 }}</a-descriptions-item>
      <a-descriptions-item label="机构数量">{{ current.unitNumberLimit || 0 }}</a-descriptions-item>
      <a-descriptions-item label="数据空间">{{ current.dataSpaceLimit || 0 }}</a-descriptions-item>
      <a-descriptions-item label="文件空间" :span="2">{{
        current.fileSpaceLimit || 0
      }}</a-descriptions-item>
      <a-descriptions-item label="描述">{{ current.remarks }}</a-descriptions-item>
    </a-descriptions>
    <Empty v-else class="center" />
    <div class="title">
      管理员
      <SetAdmin
        ref="SetAdminRef"
        :row="current"
        :admins="admins"
        :edit-row="editRow"
        @ok="reloadAdmin"
        @close="editRow = null"
      />
    </div>
    <Table
      ref="TableRef"
      column="systemLesseeAdminColumn"
      :query="() => tenantApi.listAdmin(userInfo.topUnit)"
    >
      <template #operation="row">
        <a @click="handleEdit(row)" v-if="row.roleCode !== 'tenantOwner'">修改</a>
        <span v-else class="disabled-text">修改</span>
        <a-divider type="vertical" />
        <a-popconfirm
          v-if="row.roleCode !== 'tenantOwner'"
          :title="`删除管理员（${row.userName}）？`"
          @confirm="removeAdmin(row)"
        >
          <a class="red">删除</a>
        </a-popconfirm>
        <span v-else class="disabled-text">删除</span>
      </template>
    </Table>
    <div class="warn">
      <TransferTenant :row="current" @ok="reload" />
      <RemoveTenant :row="current" />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { fileApi, tenantApi } from '@/api';
import { Empty, Table, UserSelect } from '@/components';
import SetAdmin from './operation/setAdmin.vue';
import TransferTenant from './operation/transferTenant.vue';
import RemoveTenant from './operation/removeTenant.vue';

const TableRef = ref(null);
const SetAdminRef = ref(null);
const store = useStore();
const userInfo = computed(() => store.getters.userInfo);
const current = ref({});
const admins = ref([]);
const editRow = ref(null);
const tenantStatus = computed(() => {
  switch (current.value.tenantStatus) {
    case 'T':
      return { text: '正常', color: 'green' };
    case 'F':
      return { text: '异常', color: 'red' };
  }
});
const reload = async () => {
  const { code, data } = await tenantApi.get(userInfo.value.topUnit);
  if (code === 0) {
    current.value = data;
  }
  await reloadAdmin();
};
const reloadAdmin = async () => {
  editRow.value = null;
  admins.value = await TableRef.value.reload();
};
const removeAdmin = async ({ userCode }) => {
  const { code } = await tenantApi.removeAdmin(userInfo.value.topUnit, userCode);
  if (code === 0) {
    message.success('删除成功');
    await reloadAdmin();
  }
};
const handleEdit = (row) => {
  editRow.value = row;
  SetAdminRef.value?.open();
};

watch(
  () => userInfo.value.topUnit,
  async (value) => value && (await reload()),
  { immediate: true },
);
</script>

<style scoped lang="less">
.panel_div {
  width: 900px;
  margin: 0 auto;
  flex: none !important;
  flex-direction: column;

  .title {
    margin: 10px 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .warn {
    margin-top: 50px;
    justify-content: space-evenly;
    display: flex;
  }
}

.disabled-text {
  color: #ccc;
  cursor: not-allowed;
}
</style>
