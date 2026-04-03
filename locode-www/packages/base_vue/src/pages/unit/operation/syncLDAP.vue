<template>
  <Modal :title="'同步用户和机构'" :width="700" :footer="null" :after="after">
    <template #icon>
      <a-button class="orange">同步用户和机构</a-button>
    </template>
    <div style="text-align: right; margin-bottom: 10px">
      <SetSyncLDAP @ok="reload" />
    </div>
    <Table ref="TableRef" column="systemSyncLDAPColumn" :query="ldapApi.list">
      <template #operation="row">
        <SetSyncLDAP :row="row" @ok="reload" />
        <a-popconfirm v-if="!loading" :title="`同步（${row.directoryName}）？`" @confirm="sync(row)">
          <a-tooltip title="同步" placement="right">
            <SyncOutlined class="orange" />
          </a-tooltip>
        </a-popconfirm>
        <LoadingOutlined v-else style="cursor: wait" />
        <a-popconfirm :title="`删除（${row.directoryName}）？`" @confirm="remove(row)">
          <DeleteOutlined class="red" />
        </a-popconfirm>
      </template>
    </Table>
  </Modal>
</template>

<script setup>
import { ref, computed, nextTick } from 'vue';
import { useStore } from 'vuex'
import { message } from 'ant-design-vue';
import { ldapApi } from '@/api';
import { Modal, Table } from '@/components';
import SetSyncLDAP from './setSyncLDAP.vue';

const TableRef = ref(null);
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const loading = ref(false);
const after = (read) => {
  read();
  reload();
};
const reload = async () => {
  await nextTick();
  await TableRef.value.reload({ topUnit: topUnit.value });
};
const sync = async (data) => {
  loading.value = true;
  const { code } = await ldapApi.sync({ id: data.directoryId });
  if (code === 0) {
    message.success('同步成功');
  }
  loading.value = false;
};
const remove = async ({ directoryId }) => {
  const { code } = await ldapApi.remove(directoryId);
  if (code === 0) {
    message.success('删除成功');
    await reload();
  }
};
</script>

<style scoped lang="less"></style>
