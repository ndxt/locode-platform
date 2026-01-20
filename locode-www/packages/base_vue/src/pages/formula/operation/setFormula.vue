<template>
  <Modal :title="`${row ? '修改' : '新建'}权限表达式`" :width="1000" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <div class="panel_div">
      <div class="left">
        <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 4 }">
          <a-form-item label="名称" name="formulaName">
            <a-input v-model:value="formData.formulaName" />
          </a-form-item>
          <a-form-item label="表达式" name="roleFormula">
            <a-textarea v-model:value="formData.roleFormula" :rows="2" />
          </a-form-item>
          <a-form-item label="描述" name="formulaDesc">
            <a-textarea v-model:value="formData.formulaDesc" :rows="2" />
          </a-form-item>
        </a-form>
        <div class="explain">
          <div style="flex: auto;">
            <b>系统内置的用户和机构变量</b><br />
            L：表示上一次运行到本节点的用户或者机构<br />
            P：表示前面一个节点的用户或者机构<br />
            C：表示参数指定的（提交的）人或者机构<br />
            F：表示流程的户和机构<br />
            N：表示节点机构表达式计算的结果
          </div>
          <div class="appoint">
            <SetAppoint v-for="(v, k) in appointType" :key="k" :type="k" :value="v" @ok="appoint" />
          </div>
        </div>
      </div>
      <div class="right">
        <b>
          表达式为itemExp ([或| itemExp][与& itemExp][非! itemExp])的形式，itemExp为下列形式：D()P()DT()DL()GW()XZ()R()UT()UL()U()RO()
        </b>
        D 根据机构代码过滤 D(机构表达式)<br />
        <!-- P 根据机构代码过滤主要机构<br/> -->
        DT 根据机构类型过滤 DT("角色代码常量" [,"角色代码常量"])<br />
        DL 根据机构标签过滤 DL("角色代码常量" [,"角色代码常量"])<br />
        GW 根据岗位过滤 GW("角色代码常量" [,"角色代码常量"])<br />
        XZ 根据行政职务过滤 XZ("角色代码常量" [,"角色代码常量"])<br />
        R 根据行政职务等级过滤 R(U) / R(U-) / R(U-1) / R(U--) /R(U-1--)<br />
        U 根据用户代码过滤 U(用户变量|"用户代码常量" [,用户变量|"用户代码常量])<br />
        UT 根据用户类型过滤 UT("用户类型常量" [,"用户类型常量"])<br />
        UL 根据用户标签过滤 UL("用户标记常量" [,"用户标记常量"])<br />
        RO 根据用户角色过滤 RO("系统角色代码常量" [,"系统角色代码常量"])
      </div>
    </div>
    <div class="title">
      <a-button ghost :loading="loadingView" :disabled="!formData.roleFormula" type="primary" @click="viewExpress">
        {{ loadingView ? '加载中...' : '预览' }}
      </a-button>
    </div>
    <Table ref="TableRef" column="resourceFormulaUserColumn" :query="formulaApi.listUser" />
  </Modal>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { formulaApi } from '@/api'
import { Modal, Table } from '@/components'
import SetAppoint from './setAppoint.vue'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const TableRef = ref(null)
const loading = ref(false)
const loadingView = ref(false)
const formData = reactive({})
const formRule = {
  formulaName: [{ required: true, message: '请输入名称' }],
  roleFormula: [{ required: true, message: '请输入表达式' }],
}
const appointType = { U: [], D: [], RO: [], XZ: [] }
const appoint = async ({ value, type }) => {
  appointType[type] = value
  formData.roleFormula = ''
  for (const key in appointType) {
    if (appointType[key].length) {
      formData.roleFormula += `${key}(${appointType[key].join(',')})`
    }
  }
  await FormRef.value.validateFields('roleFormula')
  await viewExpress()
}
const viewExpress = async () => {
  loadingView.value = true
  await TableRef.value.reload({ formula: formData.roleFormula })
  loadingView.value = false
}
const after = read => {
  read()
  const { row } = props
  if (row) {
    Object.assign(formData, row)
  }
}
const submit = async () => {
  await FormRef.value.validate()
  loading.value = true
  const { code } = await (props.row ? formulaApi.set(formData) : formulaApi.add(formData))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less">
.panel_div {
  display: flex;
  margin-bottom: 10px;

  .left {
    flex: 1;

    .explain {
      display: flex;

      .appoint {
        display: flex;
        flex-direction: column;
        justify-content: space-around;
      }
    }
  }

  .right {
    flex: 1;
    display: flex;
    flex-direction: column;
    margin-left: 20px;
  }
}

.title {
  text-align: right;
  margin-bottom: 10px;
}
</style>
