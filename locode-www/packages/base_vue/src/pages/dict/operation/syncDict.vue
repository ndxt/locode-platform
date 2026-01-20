<template>
  <Modal title="同步数据字典" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="orange">同步</a-button>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 4 }">
      <a-form-item label="资源" name="resId">
        <a-select v-model:value="formData.resId" showSearch :options="resOptions" optionFilterProp="label"
          @change="changeRes" />
      </a-form-item>
      <a-form-item label="表" name="tableId">
        <a-select v-model:value="formData.tableId" showSearch :options="tableOptions" optionFilterProp="label"
          @change="changeTable" />
      </a-form-item>
      <template v-if="formData.tableId">
        <a-form-item label="值字段" name="valueKey">
          <a-select v-model:value="formData.valueKey" showSearch :options="keyOptions" optionFilterProp="label" />
        </a-form-item>
        <a-form-item label="标题字段" name="titleKey">
          <a-select v-model:value="formData.titleKey" showSearch :options="keyOptions" optionFilterProp="label" />
        </a-form-item>
        <a-form-item label="排序字段" name="sort">
          <a-select v-model:value="formData.sort" showSearch :options="keyOptions" optionFilterProp="label" />
        </a-form-item>
        <a-form-item v-if="formData.sort" label="顺序" name="sort">
          <a-radio-group v-model:value="formData.order">
            <a-radio value="asc">正序</a-radio>
            <a-radio value="desc">倒序</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="过滤参数" name="params">
          <a-textarea v-model:value="formData.params" placeholder="输入形如：name=admin&type=tree" :rows="3" />
        </a-form-item>
      </template>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { metadataApi } from '@/api'
import { Modal } from '@/components'

const props = defineProps({
  parent: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const loading = ref(false)
const resOptions = ref([])
const tableOptions = ref([])
const keyOptions = ref([])
const formData = reactive({
  order: 'asc',
})
const formRule = {
  resId: [{ required: true, message: '请选择资源' }],
  tableId: [{ required: true, message: '请选择表' }],
  valueKey: [{ required: true, message: '请选择值字段' }],
  titleKey: [{ required: true, message: '请选择标题字段' }],
  sort: [{ required: true, message: '请选择排序字段' }],
}
const after = async read => {
  const { code, data: { objList } = {} } = await metadataApi.list({
    sourceType: 'D',
    pageSize: 999,
  })
  if (code === 0) {
    objList.forEach(v => {
      v.value = v.databaseCode
      v.label = v.databaseName
    })
    resOptions.value = objList
  }
  read()
}
const changeRes = async value => {
  formData.tableId = ''
  const { code, data: { objList } = {} } = await metadataApi.listTables({
    databaseCode: value,
    tableType: 'T',
    pageSize: 999,
  })
  if (code === 0) {
    objList.forEach(v => {
      v.value = v.tableId
      v.label = `${v.tableLabelName}（${v.tableName.toUpperCase()}）`
    })
    tableOptions.value = objList
  }
}
const changeTable = async value => {
  const { code, data: { objList } = {} } = await metadataApi.listColumns({
    tableId: value,
    pageSize: 999,
  })
  if (code === 0) {
    objList.forEach(v => {
      v.value = v.propertyName
      v.label = v.fieldLabelName
    })
    keyOptions.value = objList
  }
}
// TODO 暂时不管了
const submit = async () => {
  await FormRef.value.validate()
  const {
    tableId,
    valueKey,
    titleKey,
    order,
    sort,
    params: queryParams,
  } = formData
  const params = {
    pageSize: 99999999,
    order,
    sort,
    ...(queryParams ? queryParams.split('&').reduce((pre, cur) => {
      const [key, value] = cur.split('=')
      return {
        ...pre,
        [key]: value,
      }
    }, {}) : {}),
  }
  const { code, data: { objList } = {} } = await metadataApi.listData({ ...params, tableId })
  if (code === 0) {
    const data = objList.map((o, i) => ({
      dataCode: o[valueKey],
      dataValue: o[titleKey],
      dataOrder: i + 1,
      dataTag: 'T',
      id: props.parent.catalogCode ? {
        dataCode: o[valueKey],
        catalogCode: props.parent.catalogCode,
      } : undefined,
    }))
    message.success('同步成功')
    emits('ok', data)
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.resetFields()
  loading.value = false
}
</script>
