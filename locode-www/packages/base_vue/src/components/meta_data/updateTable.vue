<template>
  <!--  编辑表  -->
  <div class="panel_div">
    <div class="left">
      <Form ref="FormRef" :items="updateTableItem" :data="formData" :disabled="loading" :labelCol="{ span: 6 }" />
    </div>
    <div class="right">
      <a-tabs v-model:activeKey="active" @change="reload">
        <a-tab-pane key="1" tab="字段信息" />
        <a-tab-pane key="2" tab="关联关系" />
        <template #rightExtra>
          <SetFieldRel v-if="active === '2'" :parant="formData" @ok="reload" />
        </template>
      </a-tabs>
      <Table v-if="active === '1'" ref="FieldRef" column="resourceTableField2Column" :query="metaApi.listField">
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
          <SetFieldInfo :database="database" :row="row" @ok="reload" />
        </template>
      </Table>
      <Table v-else ref="RelRef" column="resourceTableRelColumn" :query="metaApi.listRel">
        <template #operation="row">
          <SetFieldRel :parant="formData" :row="row" @ok="reload" />
          <a-popconfirm :title="`删除关联（${row.relationName}）？`" @confirm="removeRel(row)" placement="topRight">
            <DeleteOutlined class="red" />
          </a-popconfirm>
        </template>
      </Table>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, nextTick, onMounted } from 'vue'
import { useStore } from 'vuex'
import { metaApi } from '@/api'
import { Form, Table } from '@/components'
import { updateTableItem } from './form_items'
import SetFieldInfo from './operation/setFieldInfo.vue'
import SetFieldRel from './operation/setFieldRel.vue'

const props = defineProps({
  loading: { type: Boolean, default: false },
  data: { type: Object, default: () => { } },
  database: { type: Object, default: () => { } },
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const FieldRef = ref(null)
const RelRef = ref(null)
const store = useStore()
const AUTO_RULE_TYPE = store.getters.getDict('AUTO_RULE_TYPE')
const active = ref('1')
const formData = reactive({})
const init = () => {
  const { data, database } = props
  debugger
  const { serviceId, serviceName } = database
  Object.assign(formData, { metaColumns: [] }, data, { serviceId, serviceName })
  reload()
}
const reload = async () => {
  await nextTick()
  const params = {
    tableId: formData.tableId,
  }
  if (active.value === '1') {
    await FieldRef.value.reload(params)
  } else {
    await RelRef.value.reload(params)
  }
}
const removeRel = async () => {

}

onMounted(init)
defineExpose({
  Form: FormRef.value?.Form,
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
