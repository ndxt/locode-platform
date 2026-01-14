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
          <a-form-item label="附加代码" name="parentCode">
            <a-input v-model:value="formData.fieldDesc.parentCode" placeholder="parentCode" />
          </a-form-item>
          <a-form-item label="附加代码2" name="extraCode2">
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
          <!-- TODO -->
          <Upload osId="locode" path="static" text="导入" :ok="uploadOk" style="margin-right: 10px;" />
          <!-- <SetDictAsyncOperation @ok="addAll" :catalog-code="formData.catalogCode" :data="formData" /> -->
          <!-- <SetDictDetailOperation :field="formData.fieldDesc" @ok="add" /> -->
          <SetDictDetail @ok="set" />
        </div>
        <Table ref="TableRef" column="resourceDictDetailColumn" :data="formData.dataDictionaries">
          <template #dataStatus="row">
            <CheckOutlined v-if="row.dataStatus === 'T'" style="font-size: 16px !important; cursor: default;" />
          </template>
          <template #operation="row">
            <!-- <AddDictDetailOperation v-if="isTree" :row="record" :field="data.fieldDesc" @ok="value => add(value)" />
            <SetDictDetailOperation isEdit :row="record" :field="data.fieldDesc" @ok="value => set(record, value)" /> -->
            <SetDictDetail icon :row="row" />
            <SetDictDetail :row="row" @ok="data => set(data, row.key)" />
            <a-popconfirm :title="`删除明细（${row.dataValue}）？`" @confirm="remove(row)" placement="topRight">
              <DeleteOutlined v-if="!row.children && !row.children?.length" class="red" />
            </a-popconfirm>
          </template>
        </Table>
      </div>
    </div>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { dictApi } from '@/api'
// import { checkLogin, flatTree } from '@/utils'
import { Modal, Table, Upload } from '@/components'
import SetDictDetail from './setDictDetail.vue'
// import SetDictAsyncOperation from "@/components/operations/SetDictAsyncOperation.vue"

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
    const [
      { code: code1, data: data1 },
      { code: code2, data: data2 },
    ] = await Promise.all([dictApi.get(params), dictApi.getDetail(params)])
    if (code1 === 0 && code2 === 0) {
      Object.assign(formData, data1, { dataDictionaries: data2?.dataDictionary })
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
  loading.value = true
  await message.loading('导入成功，即将替换当前字典明细...', 2)
  // formData.dataDictionaries = res.data.data.dataDictionaries
  loading.value = false
}
const isTree = computed(() => formData.catalogType === 'T')
const setIndex = dictionary => {
  // return dictionary.reduce((map, item, index) => {
  //   index++
  //   map.push({
  //     dataDesc: '',
  //     dataOrder: '',
  //     extraCode: '',
  //     extraCode2: '',
  //     ...item,
  //     index,
  //     key: index,
  //   })
  //   return map
  // }, [])
}
const format = dictionary => {
  // return dictionary.reduce((map, item) => {
  //   const parent = dictionary.find(f => f.dataCode === item.extraCode)
  //   if (parent) {
  //     parent.children ? parent.children.push(item) : parent.children = [item]
  //   } else {
  //     map.push(item)
  //   }
  //   return map
  // }, [])
}
const reload = () => {
  // let list = flatTree(formData.dataDictionaries)
  if (isTree.value) {
    list = format(list)
    // list = flatTree(list)
    list = setIndex(list)
    list = format(list)
  }
  formData.dataDictionaries = list
}
const add = async data => {
  // let list = await flatTree(formData.dataDictionaries)
  // list.push(data)
  // list = setIndex(list)
  formData.dataDictionaries.push(data)
  TableRef.value.reload()
}
const addAll = async list => {
  list = setIndex(list)
  formData.dataDictionaries = format(list)
}
const set = (data, key) => {
  if (key) {
    const item = formData.dataDictionaries.find((f, i) => ++i === key)
    if (item) {
      Object.assign(item, data)
    }
  } else {
    formData.dataDictionaries.push(data)
  }
  TableRef.value.reload()
  // reload()
}
const remove = async row => {
  // let list = await flatTree(formData.dataDictionaries)
  // list = setIndex(list)
  // formData.dataDictionaries = format(list)
  formData.dataDictionaries.splice(row.index - 1, 1)
  TableRef.value.reload()
}
const submit = async () => {
  try {
    loading.value = true
    await FormRef.value.validate()
    const value = Object.assign({}, formData)
    // value.dataDictionaries = await flatTree(value.dataDictionaries)
    value.fieldDesc = JSON.stringify(value.fieldDesc)
    const res = !props.row ? await dictApi.add(value) : await dictApi.set(value)
    if (res.data.code === 0) {
      message.success('保存成功')
      emits('ok', res.data.data)
      close()
    }
    loading.value = false
  } catch (e) {
    loading.value = false
    message.error('请检查表单项')
    console.error(e)
  }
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
    padding-left: 10px;
    overflow: hidden;
  }
}
</style>
