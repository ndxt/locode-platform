<template>
  <!--  编辑表  -->
  <div class="panel_div">
    <div class="left">
      <Form ref="FormRef" :items="updateTableItem" :data="formData" :disabled="loading" :labelCol="{ span: 6 }" />
    </div>
    <div class="right">
      <a-tabs v-model:activeKey="active" @change="reload">
        <a-tab-pane key="1" tab="字段明细" />
        <a-tab-pane key="2" tab="关联关系" />
      </a-tabs>
      <Table v-if="active === '1'" ref="FieldRef" column="metadataFieldInfoColumn" :query="metaApi.listField">
        <template #mandatory="row">
          <CheckOutlined v-if="row.mandatory" class="mark_check" />
        </template>
        <template #primaryKey="row">
          <CheckOutlined v-if="row.primaryKey" class="mark_check" />
        </template>
        <template #autoCreateRule="row">
          {{AUTO_RULE_TYPE.find(f => f.dataCode === row.autoCreateRule)?.dataValue}}
        </template>
        <template #operation="row">
          <SetFieldInfo :parent="formData" :row="row" @ok="reload" />
        </template>
      </Table>
      <template v-else>
        <div style="margin-bottom: 10px;">
          <SetFieldRel :parent="formData" :parentFields="fieldList" @ok="reload" />
        </div>
        <Table ref="RelRef" column="metadataFieldRelColumn" :query="metaApi.listRel">
          <template #relationDetail="row">{{ row.relationDetail ? JSON.stringify(row.relationDetail) : '' }}</template>
          <template #operation="row">
            <SetFieldRel :parent="formData" :parentFields="fieldList" :row="row" @ok="reload" />
            <a-popconfirm :title="`删除（${row.relationName}）？`" @confirm="removeRel(row)" placement="topRight">
              <DeleteOutlined class="red" />
            </a-popconfirm>
          </template>
        </Table>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, nextTick, onMounted } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { metaApi } from '@/api'
import { Form, Table } from '@/components'
import { updateTableItem } from './form_items'
import SetFieldInfo from './operation/setFieldInfo.vue'
import SetFieldRel from './operation/setFieldRel.vue'

const props = defineProps({
  loading: { type: Boolean, default: false },
  formData: { type: Object, default: () => { } },
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const FieldRef = ref(null)
const RelRef = ref(null)
const store = useStore()
const AUTO_RULE_TYPE = store.getters.getDict('AUTO_RULE_TYPE')
const active = ref('1')
const fieldList = ref([])
const init = () => {
  reload()
}
const reload = async () => {
  await nextTick()
  const params = {
    tableId: props.formData.tableId,
  }
  if (active.value === '1') {
    fieldList.value = await FieldRef.value.reload(params)
  } else {
    await RelRef.value.reload(params)
  }
}
const removeRel = async ({ relationId }) => {
  const { code } = await metaApi.removeRel(relationId)
  if (code === 0) {
    message.success('删除成功')
    await reload()
  }
}

onMounted(init)
defineExpose({
  Form: () => FormRef.value?.Form,
})
</script>

<style scoped lang="less">
.panel_div {
  flex: auto;
  display: flex;
  overflow: hidden;

  .title {
    margin-bottom: 10px;
  }

  .left {
    width: 400px;
    flex: none;
    padding-right: 10px;
    overflow: hidden auto;
  }

  .right {
    flex: auto;
    display: flex;
    flex-direction: column;
    padding-left: 10px;
    overflow: hidden;
  }
}
</style>
