<template>
  <Modal :title="`${row ? '修改' : '新建'}字典`" wrapClassName="full-modal" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <div class="panel_div">
      <div class="left">
        <Form ref="FormRef" :items="row ? setDictItem : addDictItem({ isSystem })" :data="formData" :disabled="loading"
          :labelCol="{ span: 6 }" />
      </div>
      <div class="right">
        <div class="title">
          <a-button @click="download" style="margin-right: 10px;">导出</a-button>
          <!-- TODO 暂时不管了 -->
          <Upload applicationId="locode" path="static" text="导入" :ok="uploadOk" style="margin-right: 10px;" />
          <SyncDict :parent="formData" />
          <SetDictDetail @ok="setDetail" />
        </div>
        <Table ref="TableRef" defaultExpandAllRows v-model:expandedRowKeys="expandKeys"
          column="resourceDictDetailColumn" :data="formData.dataDictionaries">
          <template #dataStatus="row">
            <CheckOutlined v-if="row.dataStatus === 'T'" style="font-size: 16px !important; cursor: default;" />
          </template>
          <template #operation="row">
            <SetDictDetail icon :row="row" @ok="setDetail" />
            <SetDictDetail :row="row" @ok="data => setDetail(data, row)" />
            <a-popconfirm :title="`删除明细（${row.dataValue}）？`" @confirm="removeDetail(row)" placement="topRight">
              <DeleteOutlined v-if="!row.children && !row.children?.length" class="red" />
            </a-popconfirm>
          </template>
        </Table>
      </div>
    </div>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed, nextTick } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { dictApi } from '@/api'
import { flatTree, buildTree } from '@/utils'
import { Modal, Table, Upload, Form } from '@/components'
import SyncDict from './syncDict.vue'
import SetDictDetail from './setDictDetail.vue'
import { addDictItem, setDictItem } from '../form_items'

const props = defineProps({
  row: Object,
  topOptId: String,
  appInfo: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const TableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const isSystem = computed(() => store.state.isSystem)
const loading = ref(false)
const formData = reactive({
  topUnit: userInfo.value.topUnit,
  // optId: '',
  catalogStyle: 'F',
  catalogType: 'L',
  fieldDesc: {
    dataCode: '',
    dataValue: '',
    dataOrder: '',
    parentCode: '',
    extraCode2: '',
    dataDesc: '',
    dataStatus: 'F',
  },
  dataDictionaries: [],
})
const after = async read => {
  const { row, appInfo } = props
  if (row) {
    const { code, data } = await dictApi.get({
      topUnit: userInfo.value.topUnit,
      catalogCode: row.catalogCode,
    })
    read()
    if (code === 0) {
      Object.assign(formData, data)
      const { dataDictionaries } = data
      if (dataDictionaries && dataDictionaries.length) {
        reloadDetail(dataDictionaries)
      }
    }
  } else {
    read()
  }
  appInfo && (formData.applicationId = appInfo.applicationId)
}
const download = async () => {
  window.open(dictApi.export({
    topUnit: userInfo.value.topUnit,
    catalogCode: props.row.catalogCode,
  }))
}
const uploadOk = async file => {
  debugger
  await message.loading('导入成功，即将替换当前字典明细...', 2)
  // formData.dataDictionaries = res.data.data.dataDictionaries
}
const expandKeys = ref([])
const reloadDetail = async data => {
  formData.dataDictionaries = buildTree(data, {
    key: 'dataCode',
    parentKey: 'parentCode',
    cb: (node, i) => {
      node.id = i + 1
    },
  }).sort((a, b) => a.dataOrder - b.dataOrder)
  expandKeys.value = formData.dataDictionaries.map((m, i) => i + 1)
  await nextTick()
  TableRef.value.reload()
}
const setDetail = async (data, { id } = {}) => {
  const list = flatTree(formData.dataDictionaries)
  if (id) {
    const item = list.find(f => id === f.id)
    if (item) {
      Object.assign(item, data)
    }
  } else {
    list.push(data)
  }
  reloadDetail(list)
}
const removeDetail = async ({ id }) => {
  const list = flatTree(formData.dataDictionaries)
  list.splice(list.indexOf(list.find(f => f.id === id)), 1)
  reloadDetail(list)
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const { dataDictionaries, fieldDesc } = formData
  const data = {
    ...formData,
    dataDictionaries: flatTree(dataDictionaries),
    fieldDesc: JSON.stringify(fieldDesc)
  }
  const { code } = await (props.row ? dictApi.set(data) : dictApi.add(data))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
  formData.fieldDesc = {
    dataCode: '',
    dataValue: '',
    dataOrder: '',
    parentCode: '',
    extraCode2: '',
    dataDesc: '',
    dataStatus: 'F',
  }
  formData.dataDictionaries = []
  loading.value = false
}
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
    width: 350px;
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
