<template>
  <Modal ref="ModalRef" title="导入应用" :width="750" :after="after" :close="cancel">
    <template #icon>
      <a-button type="primary" class="edit">
        <ImportOutlined />导入应用
      </a-button>
    </template>
    <a-steps :current="current">
      <a-step title="选择文件/模板" />
      <a-step title="编辑数据库" />
      <a-step title="运行DDL" />
      <a-step title="确认信息" />
    </a-steps>
    <a-form ref="FormRef" :model="data" :rules="rule">
      <template v-if="current === 0">
        <div style="position: relative;">
          <a-alert showIcon message="备份当前应用" description="导入应用前，建议先备份当前应用。" type="warning" style="margin-bottom: 25px;">
            <template #icon>
              <AlertOutlined />
            </template>
          </a-alert>
          <a-button type="link" :loading="exporting" @click="prepareExport"
            style="position: absolute; bottom: 5px; right: 0;">
            <ExportOutlined v-if="!exporting" />{{ exporting ? '导出中...' : '备份' }}
          </a-button>
        </div>
        <a-form-item ref="type" label="导入类型" name="type">
          <a-radio-group v-model:value="data.type">
            <a-radio value="file">文件导入</a-radio>
            <a-radio value="template">模板导入</a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item v-if="data.type === 'file'" ref="file" label="导入文件" name="file">
          <a-upload v-model:fileList="data.file" accept=".zip,.rar,.iso" :action="appApisk.action" :headers="headers"
            :beforeUpload="() => true" :remove="() => data.file = []" @change="changeFile">
            <a-button>
              <CloudUploadOutlined />上传文件
            </a-button>
          </a-upload>
        </a-form-item>
        <a-form-item v-else ref="template" label="应用模板" name="template">
          <a-select v-model:value="data.template" :options="templateOptions" placeholder="请选择应用模板"
            @change="changeTemplate" />
        </a-form-item>
      </template>

      <template v-else-if="current === 2">
        <a-form-item ref="runDDL" label="是否运行DDL脚本" name="runDDL">
          <a-switch v-model:checked="data.runDDL" />
        </a-form-item>
        <div v-if="data.runDDL" class="database_script">
          <a-form-item v-for="(v, i) in data.DDL" :key="i" :label="v.key" style="margin-left: 20px;">
            <a-textarea v-model:value="v.value" :autoSize="{ minRows: 5, maxRows: 10 }"
              :placeholder="`请输入 ${v.key} 的脚本`" />
          </a-form-item>
        </div>
      </template>

      <template v-else-if="current === 3">
        <a-alert showIcon message="覆盖当前应用" description="一旦导入应用成功，将会覆盖当前应用所有信息，请确认是否进行导入操作。" type="error"
          style="margin-bottom: 25px;">
          <template #icon>
            <AlertOutlined />
          </template>
        </a-alert>
        <a-row>
          <a-col :span="12">
            <a-form-item label="是否导入元数据">
              <a-switch name="runMetaData" v-model:checked="data.runMetaData"></a-switch>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="是否导入数据字典">
              <a-switch name="runDictionary" v-model:checked="data.runDictionary"></a-switch>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item ref="name" label="应用名称" name="name">
          <a-input v-model:value="data.name" placeholder="请输入当前应用名称进行确认" />
        </a-form-item>
      </template>
    </a-form>

    <Table v-show="current === 1" expandRowByClick ref="TableRef" columnName="templateDatabaseColumn">
      <template #sourceType="row">
        <DictSelect v-model:value="row.sourceType" readonly catalogCode="serviceType" />
      </template>
      <template #databaseUrl="row">
        <ResourceSelect v-model="row.mapDataCode" label="资源" style="width: 100%;" :sourceType="row.sourceType"
          @change="(val, option) => row.more = option" />
      </template>
      <template #expandIcon="{ row }">
        <CaretDownOutlined v-if="row.expand" />
        <CaretRightOutlined v-else />
      </template>
      <template #expandedRowRender="{ row: { more } }">
        <template v-if="more">
          <a-descriptions :column="2" :labelStyle="{ width: '80px' }">
            <a-descriptions-item label="资源名">{{ more.databaseName }}</a-descriptions-item>
            <a-descriptions-item label="资源类型">
              <DictSelect v-model:value="more.sourceType" readonly catalogCode="serviceType" />
            </a-descriptions-item>
            <a-descriptions-item label="用户名">{{ more.username }}</a-descriptions-item>
            <a-descriptions-item label="更新时间">{{ more.lastModifyDate }}</a-descriptions-item>
          </a-descriptions>
          <a-descriptions :column="1" :labelStyle="{ width: '80px' }">
            <a-descriptions-item label="密码">
              <a-input-password readonly :value="more.password" type="password"
                style="border: none; background: none;" />
            </a-descriptions-item>
            <a-descriptions-item label="资源连接">{{ more.databaseUrl }}</a-descriptions-item>
            <a-descriptions-item label="描述">{{ more.databaseDesc }}</a-descriptions-item>
          </a-descriptions>
        </template>
        <EmptyTool v-else />
      </template>
    </Table>

    <template #footer>
      <a-button type="text" @click="cancel">取消</a-button>
      <a-button v-if="current !== 0" type="link" :loading="loading" @click="back">上一步</a-button>
      <a-button v-if="current !== 3" type="link" :loading="loading" @click="next">下一步</a-button>
      <a-button v-else type="primary" class="edit" :loading="loading" @click="ok">导入</a-button>
    </template>

    <Modal ref="CreateRef" :width="200" :footer="null" :closable="false">
      <SpinTool center tip="正在导入应用..." />
    </Modal>

    <Modal ref="ResultRef" title="结果数据" :width="600">
      <a-form disabled layout="vertical">
        <a-form-item v-for="(v, k) in resultData" :key="k" :label="k">
          <a-textarea autosize :value="v" />
        </a-form-item>
      </a-form>
      <template #footer>
        <a-button type="text" @click="close">关闭</a-button>
        <a-button type="primary" class="edit" @click="copy">复制并关闭</a-button>
      </template>
    </Modal>
  </Modal>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApipi, tempAsk } from '@/api'
import { checkLogin } from '../commons/utils'
import { Modal, Table, DictSelect } from '@/components'
import { getCache } from '@/utils'

const emit = defineEmits(['ok'])
const store = useStore()
const userInfo = computed(() => store.state.user.userInfo)
const osInfo = computed(() => store.state.appInfo.osInfo)
const headers = computed(() => {
  return { 'x-auth-token': getCache('accessToken') || '' }
})
const ModalRef = ref(null)
const FormRef = ref(null)
const TableRef = ref(null)
const CreateRef = ref(null)
const ResultRef = ref(null)
const current = ref(0)
const exporting = ref(false)
const loading = ref(false)
const templateOptions = ref([])
const json = ref({})
const tableJson = ref({})
const resultData = ref({})
const data = ref({
  type: 'file',
  file: [],
  template: undefined,
  runDDL: true,
  DDL: [],
  jsonAppVo: {},
  name: '',
  runDictionary: true,
  runMetaData: true,
})
const rule = {
  type: [{ required: true, message: '请选择导入类型' }],
  file: [{ required: true, message: '请上传文件' }],
  template: [{ required: true, message: '请选择应用模板' }],
  name: [{
    required: true,
    validator: (rule, value) => {
      if (!value.replace(/ /g, '')) {
        return Promise.reject('请输入当前应用名称')
      }
      if (osInfo.value.osName !== value) {
        return Promise.reject('当前应用名称不正确')
      }
      return Promise.resolve()
    },
    trigger: 'change',
  }],
}
const back = async () => current.value--
const next = async () => {
  await FormRef.value.validateFields()
  if (current.value === 0) {
    await nextTick()
    tableJson.value = JSON.parse(JSON.stringify(json.value))
    if (TableRef.value) {
      await TableRef.value.reload({
        data: tableJson.value?.F_DATABASE_INFO || [],
      })
    }
  } else if (current.value === 1) {
    const tData = tableJson.value?.F_DATABASE_INFO || []
    if (tData.length !== tData.filter(d => d.mapDataCode).length) {
      message.error('请为所有资源设置资源链接！')
      return false
    }
    loading.value = true
    let res = { data: { code: 0 } }
    if (data.value.type === 'file') {
      res = await appApipi.prepareUpdate({
        osId: osInfo.value.osId,
        json: tableJson.value,
      })
    } else {
      res = await appApipi.prepareTemplate({
        json: tableJson.value,
      })
    }
    loading.value = false
    if (res.data.code === 0 && res.data.data) {
      const { runDDL, DDL, jsonAppVo } = res.data.data
      data.value.runDDL = runDDL
      data.value.DDL = []
      data.value.jsonAppVo = jsonAppVo
      for (const key in DDL) {
        data.value.DDL.push({
          key,
          value: DDL[key]?.join(';\n\n'),
        })
      }
    } else {
      return false
    }
  }
  current.value++
}
const prepareExport = async () => {
  exporting.value = true
  const res = await appApisk.prepareExport(osInfo.value.osId)
  if (res.data) {
    window.open(appApisk.export(res.data))
  }
  exporting.value = false
}
const getTemplateOptions = async () => {
  templateOptions.value = []
  const res = await tempAsk.query({
    params: { topUnit: userInfo.value.topUnit },
    page: { pageSize: -1 },
    sort: { sort: 'lastUpdateTime', order: 'desc' },
  })
  if (res.data.code === 0) {
    res.data.data.objList.reduce((map, item) => {
      map.push({
        value: item.templateId,
        label: item.templateName,
      })
      return map
    }, templateOptions.value)
  }
}
const changeFile = async ({ file }) => {
  if (file.status === 'removed') return false
  loading.value = true
  if (file.status === 'done' && file.response) {
    await checkLogin({ data: file.response })
    if (file.response.code === 0) {
      data.value.file = [file]
      json.value = file.response.data
      message.success('上传成功')
    } else {
      data.value.file.pop()
      message.error('上传失败')
    }
    loading.value = false
  }
}
const changeTemplate = async templateId => {
  loading.value = true
  const res = await tempAsk.get(templateId)
  if (res.data.code === 0) {
    json.value = res.data.data.templateContent
  }
  loading.value = false
}
const after = async () => {
  loading.value = true
  await getTemplateOptions()
  loading.value = false
}
const ok = async () => {
  await FormRef.value.validateFields()
  CreateRef.value.open()
  const { runDDL, DDL, jsonAppVo, runDictionary, runMetaData } = data.value
  const tempDDL = {}
  DDL.forEach(v => tempDDL[v.key] = v.value.replace(/\n/g, '').split(';'))
  const res = await appApisk.importApp({
    runDDL,
    runDictionary,
    runMetaData,
    jsonAppVo,
    DDL: tempDDL,
  })
  if (res.data.code === 0) {
    if (res.data.data) {
      resultData.value = {}
      ResultRef.value.open()
      res.data.data.forEach(v => {
        for (const k in v) {
          resultData.value[k] = JSON.stringify(v[k])
        }
      })
    }
    emit('ok')
    cancel()
    return true
  }
  cancel()
  return false
}
const cancel = () => {
  current.value = 0
  data.value = {
    type: 'file',
    file: [],
    template: '',
    runDDL: true,
    DDL: [],
    jsonAppVo: {},
    name: '',
  }
  ModalRef.value.visible = false
  CreateRef.value.visible = false
}
const copy = async () => {
  await navigator.clipboard.writeText(JSON.stringify(resultData.value))
  message.success('已复制！')
  close()
}
const close = () => {
  resultData.value = {}
  ResultRef.value.visible = false
  message.success('导入覆盖成功，当前应用信息已失效，即将刷新...', 5, () => {
    location.reload()
  })
}
</script>

<style scoped lang="less">
.ant-steps {
  margin-bottom: 30px;
}

.table_container {
  max-height: 400px;
}
</style>
<style lang="less">
.database_script {
  overflow: hidden auto;
  max-height: 400px;
  padding-right: 5px;

  .ant-form-item {
    display: flex;
    flex-direction: column;
    margin-left: 0 !important;

    .ant-form-item-label {
      text-align: left;
    }

    .ant-form-item-control {
      flex: auto;
    }
  }
}
</style>
