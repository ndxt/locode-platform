<template>
  <Modal title="同步数据字典" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-button class="orange">同步</a-button>
    </template>
    <Form ref="FormRef" :items="syncDictItem({ resOptions, tableOptions, keyOptions, changeRes, changeTable })"
      :data="formData" :disabled="loading" :labelCol="{ span: 4 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { metadataApi } from '@/api'
import { Modal, Form } from '@/components'
import { syncDictItem } from '../form_items'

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
const after = async read => {
  const { code, data: { objList } = {} } = await metadataApi.list({
    sourceType: 'database',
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
  await FormRef.value.Form.validateFields()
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
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>
