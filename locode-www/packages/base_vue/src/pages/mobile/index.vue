<template>
  <div class="panel_div">
    <div class="search">
      <a-radio-group v-model:value="params" @change="reload">
        <a-radio value="Android">Android</a-radio>
        <a-radio value="IOS">IOS</a-radio>
      </a-radio-group>
      <SetMobile :applicationId="applicationId" @ok="reload" />
    </div>
    <Table ref="TableRef" column="systemMobileColumn" :query="queryList">
      <template #:operation="row">
        <a download :href="fileApi.download(row.apkFileId)">
          <CloudDownloadOutlined />
        </a>
        <a-popconfirm
          :title="`删除（${row.apkVersion}）？`"
          placement="topRight"
          @confirm="remove(row)"
        >
          <DeleteOutlined class="red" />
        </a-popconfirm>
      </template>
    </Table>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue';
import { message } from 'ant-design-vue';
import { useStore } from 'vuex';
import { mobileApi, fileApi } from '@/api';
import { Table } from '@/components';
import SetMobile from './operation/setMobile.vue';

const store = useStore();
const TableRef = ref(null);
const params = ref('Android');
const applicationId = computed(() => store.state.appInfo?.applicationId || '');
const queryList = (p = {}) => mobileApi.list({ ...p, applicationId: applicationId.value });
const reload = async () => {
  if (!applicationId.value) return;
  await TableRef.value.reload(
    {
      apkType: params.value,
    },
    null,
    {
      sort: 'createTime',
      order: 'desc',
    },
  );
};
const remove = async ({ apkId }) => {
  const { code } = await mobileApi.remove(apkId);
  if (code === 0) {
    message.success('删除成功');
    await reload();
  }
};

onMounted(reload);
</script>

<style scoped lang="less">
.panel_div {
  flex-direction: column;

  .search {
    margin-bottom: 10px;
  }
}
</style>
