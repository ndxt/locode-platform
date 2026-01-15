<template>
  <Modal :title="`${row ? '修改' : '新建'}字典`" wrapClassName="full-modal" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <div class="panel_div">
      <div class="left">
        <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 6 }">
          <div class="title">基本信息</div>
          <a-form-item v-if="row" label="编码">{{ formData.catalogCode }}</a-form-item>
          <a-form-item v-else-if="isSystem" label="编码" name="catalogCode">
            <a-input v-model:value="formData.catalogCode" />
          </a-form-item>
          <a-form-item label="名称" name="catalogName">
            <a-input v-model:value="formData.catalogName" />
          </a-form-item>
          <a-form-item label="类型" name="catalogStyle">
            <a-select v-model:value="formData.catalogStyle" :options="options" />
          </a-form-item>
          <a-form-item label="模块" name="optId">
            <!-- <MenuSelect v-model="formData.optId" :topOptId="topOptId" /> -->
          </a-form-item>
          <a-form-item v-if="!row" label="类别" name="catalogType">
            <a-radio-group v-model:value="formData.catalogType">
              <a-radio value="L">列表</a-radio>
              <a-radio value="T">树型</a-radio>
            </a-radio-group>
          </a-form-item>
          <a-form-item label="描述" name="catalogDesc">
            <a-textarea v-model:value="formData.catalogDesc" :rows="3" />
          </a-form-item>
          <div class="title">业务字段</div>
          <a-form-item label="数据代码" name="dataCode">
            <a-input v-model:value="formData.fieldDesc.dataCode" placeholder="dataCode" />
          </a-form-item>
          <a-form-item label="数据值" name="dataValue">
            <a-input v-model:value="formData.fieldDesc.dataValue" placeholder="dataValue" />
          </a-form-item>
          <a-form-item label="数据排序" name="dataOrder">
            <a-input-number v-model:value="formData.fieldDesc.dataOrder" min="1" placeholder="dataOrder" />
          </a-form-item>
          <a-form-item label="父级代码" name="parentCode">
            <a-input v-model:value="formData.fieldDesc.parentCode" placeholder="parentCode" />
          </a-form-item>
          <a-form-item label="附加代码" name="extraCode2">
            <a-input v-model:value="formData.fieldDesc.extraCode2" placeholder="extraCode2" />
          </a-form-item>
          <a-form-item label="备注" name="dataDesc">
            <a-input v-model:value="formData.fieldDesc.dataDesc" placeholder="dataDesc" />
          </a-form-item>
        </a-form>
      </div>
      <div class="right">
        <div class="title" style="text-align: right;">
          <a-button @click="download" style="margin-right: 10px;">导出</a-button>
          <!-- TODO 暂时不管了 -->
          <Upload osId="locode" path="static" text="导入" :ok="uploadOk" style="margin-right: 10px;" />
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
import { Modal, Table, Upload } from '@/components'
import SyncDict from './syncDict.vue'
import SetDictDetail from './setDictDetail.vue'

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
const options = [
  { value: 'F', label: '框架固有的' },
  { value: 'D', label: '租户' },
  { value: 'S', label: '系统' },
  { value: 'G', label: '国标' },
]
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
const formRule = {
  catalogCode: [{ required: true, message: '请输入编码' }],
  catalogName: [{ required: true, message: '请输入名称' }],
}
const after = async read => {
  const { row, appInfo } = props
  if (row) {
    const params = {
      topUnit: userInfo.value.topUnit,
      catalogCode: row.catalogCode,
    }
    // TODO 可能一个dictApi.get就全拿到了，不需要getDetail
    const [
      { code: code1, data: data1 },
      { code: code2, data: data2 },
    ] = await Promise.all([dictApi.get(params), dictApi.getDetail(params)])
    if (code1 === 0 && code2 === 0) {
      Object.assign(formData, data1)
      if (data2?.dataDictionary) {
        reloadDetail(data2?.dataDictionary)
      }
    }
  }
  read()
  appInfo && (formData.appId = appInfo.appId)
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
  })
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
  await FormRef.value.validate()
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
  FormRef.value.resetFields()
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
