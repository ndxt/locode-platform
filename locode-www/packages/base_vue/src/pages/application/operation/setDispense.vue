<template>
  <Modal title="资源分配" :width="1000" :footer="false" :after="after" :close="close">
    <template #icon>
      <a-tooltip title="资源分配">
        <DatabaseOutlined class="blue" />
      </a-tooltip>
    </template>
    <Form
      ref="FormRef"
      class="inline_form"
      :items="setDispenseItem"
      :data="formData"
      :disabled="loading"
      :labelCol="{ span: 4 }"
    >
      <template #creator>
        <a-input-group compact>
          <UserSelect
            v-model:value="formData.creator"
            :allowClear="false"
            :disabledOption="[formData.creator]"
          />
          <a-button class="blue" :loading="loading" @click="transfer">保存</a-button>
        </a-input-group>
      </template>
    </Form>
    <div class="title">
      资源配置
      <div>
        <PullDispense
          :app="app"
          resourceType="1"
          :disabledData="databaseList"
          @ok="reloadDatabase"
        />
        <SetDatabase
          @ok="({ serviceId }) => dispense({ serviceId, resourceType: '1', reloadDatabase })"
        />
      </div>
    </div>
    <Table ref="DatabaseRef" column="appDatabaseColumn" :query="appApi.listServices">
      <template #serviceType="row">
        <DictSelect v-model:value="row.serviceType" readonly catalogCode="DATABASE_CATEGORY" />
      </template>
      <template #operation="row">
        <a-popconfirm
          :title="`解除关联资源（${row.serviceName}）？`"
          @confirm="unlock(row, reloadDatabase)"
        >
          <a-tooltip title="解除关联" placement="right">
            <UnlockOutlined class="red" />
          </a-tooltip>
        </a-popconfirm>
      </template>
    </Table>
    <div class="title">
      字典配置
      <div>
        <PullDispense :app="app" resourceType="2" :disabledData="dictList" @ok="reloadDict" />
        <SetDict
          @ok="
            ({ catalogCode }) =>
              dispense({ resourceId: catalogCode, resourceType: '2', reloadDict })
          "
        />
      </div>
    </div>
    <Table ref="DictRef" column="appDictColumn" :query="appApi.listDictionaries">
      <template #operation="row">
        <a-popconfirm
          :title="`解除关联字典（${row.catalogName}）？`"
          @confirm="unlock(row, reloadDict)"
        >
          <a-tooltip title="解除关联" placement="right">
            <UnlockOutlined class="red" />
          </a-tooltip>
        </a-popconfirm>
      </template>
    </Table>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed, nextTick } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { appApi } from '@/api';
import { Modal, Form, Table, UserSelect, DictSelect } from '@/components';
import { setDispenseItem } from '../form_items';
import PullDispense from './pullDispense.vue';
import SetDatabase from '../../database/operation/setDatabase.vue';
import SetDict from '../../dict/operation/setDict.vue';

const props = defineProps({
  app: Object,
});
const emits = defineEmits(['ok']);
const FormRef = ref(null);
const DatabaseRef = ref(null);
const DictRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const loading = ref(false);
const formData = reactive({});
const databaseList = ref([]);
const dictList = ref([]);
const after = async (read) => {
  const { app } = props;
  if (app) {
    const { code, data } = await appApi.get(app.applicationId);
    if (code === 0) {
      Object.assign(formData, data);
    }
  }
  read();
  await nextTick();
  reloadDatabase();
  reloadDict();
};
const transfer = async () => {
  const { applicationId, creator } = props.app;
  const { creator: newManagerId } = formData;
  if (creator === newManagerId) return;
  loading.value = true;
  const { code } = await appApi.chgPM({
    applicationId,
    newManagerId,
  });
  if (code === 0) {
    message.success('转交成功');
  }
  loading.value = false;
};
const reloadDatabase = async () => {
  databaseList.value = await DatabaseRef.value.reload({
    applicationId: props.app.applicationId,
  });
};
const reloadDict = async () => {
  dictList.value = await DictRef.value.reload({
    applicationId: props.app.applicationId,
  });
};
const dispense = async ({ serviceId, resourceType, reload = () => null }) => {
  const { code } = await appApi.addDispense({
    topUnit: topUnit.value,
    applicationId: props.app.applicationId,
    resourceId: serviceId,
    resourceType,
    associationType: 'W',
  });
  if (code === 0) {
    message.success('引入成功');
    reload();
  }
};
const unlock = async ({ applicationId, resourceId }, reload = () => null) => {
  const { code } = await appApi.removeDispense(applicationId, resourceId);
  if (code === 0) {
    message.success('解除成功');
    reload();
  }
};
const close = () => {
  FormRef.value?.Form.resetFields();
  emits('ok');
};
</script>

<style scoped lang="less">
.ant-input-group {
  display: flex;

  .ant-select {
    flex: auto;
  }
}

.title {
  margin: 10px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
</style>
