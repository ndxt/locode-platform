<template>
  <div class="panel_div">
    <Form
      layout="inline"
      :items="reloadDatabaseItem({ reload })"
      :data="params"
      @finish="reload"
      style="margin-bottom: 10px"
    >
      <template #operation>
        <SetDatabase v-if="isSA" @ok="reload" />
      </template>
    </Form>
    <Table ref="TableRef" column="resourceDatabaseColumn" :query="serviceApi.list">
      <template #serviceType="row">
        <DictSelect v-model:value="row.serviceType" readonly catalogCode="DATABASE_CATEGORY" />
      </template>
      <template #operation="row">
        <template v-if="isSA">
          <SetDatabase :row="row" @ok="reload" />
          <GetTable v-if="row.serviceType === 'D'" :database="row" />
          <a-popconfirm
            :title="`删除资源库（${row.serviceName}）？`"
            placement="topRight"
            @confirm="remove(row)"
          >
            <DeleteOutlined class="red" />
          </a-popconfirm>
        </template>
      </template>
    </Table>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { serviceApi } from '@/api';
import { Form, Table, DictSelect } from '@/components';
import { reloadDatabaseItem } from './form_items';
import SetDatabase from './operation/setDatabase.vue';
import GetTable from './operation/getTable.vue';

const TableRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const isSA = computed(() => store.state.isSystem || store.state.isAdmin);
const params = reactive({});
const reload = async () => {
  const { serviceName, serviceType, applicationId } = params;
  await TableRef.value.reload({
    topUnit: topUnit.value,
    serviceType,
    applicationId,
    '(like)serviceName_lk': serviceName,
  });
};
const remove = async ({ serviceId }) => {
  const { code } = await serviceApi.remove(serviceId);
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
}
</style>
