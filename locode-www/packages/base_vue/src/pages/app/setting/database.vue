<template>
  <Form
    layout="inline"
    :items="settingItems.reloadDatabaseItem({ reload })"
    :data="params"
    @finish="reload"
    style="margin-bottom: 10px"
  >
    <template #operation>
      <a-button class="orange" style="margin-right: 5px" @click="create"
        >一键生成文件数据库</a-button
      >
      <SetDatabase @ok="({ serviceId }) => dispense({ serviceId })" />
    </template>
  </Form>
  <Table ref="TableRef" column="settingDatabaseColumn" :query="appApi.listServices">
    <template #serviceType="row">
      <DictSelect v-model:value="row.serviceType" readonly catalogCode="DATABASE_CATEGORY" />
    </template>
    <template #operation="row">
      <SetDatabase :row="row" @ok="reload" />
      <GetTable v-if="row.serviceType === 'D'" :database="row" />
    </template>
  </Table>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { useStore } from 'vuex';
import { serviceApi, appApi } from '@/api';
import { Form, Table, DictSelect } from '@/components';
import { settingItems } from '../form_items';
import SetDatabase from '../../database/operation/setDatabase.vue';
import GetTable from '../../database/operation/getTable.vue';

const emits = defineEmits(['ok']);
const TableRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const appInfo = computed(() => store.state.appInfo);
const params = reactive({});
const reload = async () => {
  const { serviceName, serviceType } = params;
  await TableRef.value.reload({
    topUnit: topUnit.value,
    applicationId: appInfo.value.applicationId,
    resourceType: 'D',
    pageSize: -1,
    '(like)serviceName_lk': serviceName,
    serviceType,
  });
};
const create = async () => {
  const { code, data } = await serviceApi.create(appInfo.value.applicationId);
  if (code === 0) {
    await dispense({ serviceId: data?.id });
  }
};
const dispense = async ({ serviceId }) => {
  emits('ok', { serviceId, resourceType: '1', reload });
};

onMounted(reload);
</script>

<style scoped lang="less">
.panel_div {
  flex-direction: column;
}
</style>
