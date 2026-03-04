<template>
  <Modal title="资源分配" :width="1000" :after="after" :close="close">
    <template #icon>
      <a-tooltip title="资源分配" placement="right">
        <DatabaseOutlined class="pink" />
      </a-tooltip>
    </template>
    <Form ref="FormRef" class="inline_form" :items="setDispenseItem" :data="formData" :disabled="loading"
      :labelCol="{ span: 4 }">
      <template #creator>
        <a-input-group compact>
          <UserSelect v-model:value="formData.creator" :allowClear="false" :disabledOption="[formData.creator]" />
          <a-button class="blue" :loading="loading" @click="transfer">保存</a-button>
        </a-input-group>
      </template>
    </Form>
    <div class="title">资源配置
      <div>
        <PullDispense :app="app" resourceType="1" :disabledData="databaseList" @ok="reloadDatabase" />
        <SetDatabase @ok="({ resourceId }) => dispense({ resourceId, resourceType: '1', reloadDatabase })" />
      </div>
    </div>
    <Table ref="DatabaseRef" column="appDatabaseColumn" :query="appApi.listDispense">
      <template #resourceType="row">
        <DictSelect v-model:value="row.resourceType" readonly catalogCode="DATABASE_CATEGORY" />
      </template>
      <template #operation="row">
        <a-popconfirm :title="`解除关联资源（${row.resourceName}）？`" @confirm="unlock(row, reloadDatabase)">
          <a-tooltip title="解除关联" placement="right">
            <UnlockOutlined class="red" />
          </a-tooltip>
        </a-popconfirm>
      </template>
    </Table>
    <div class="title">字典配置
      <div>
        <PullDispense :app="app" resourceType="2" :disabledData="dictList" @ok="reloadDict" />
        <SetDict @ok="({ catalogCode }) => dispense({ resourceId: catalogCode, resourceType: '2', reloadDict })" />
      </div>
    </div>
    <Table ref="DictRef" column="appDictColumn" :query="appApi.listDispense">
      <template #operation="row">
        <a-popconfirm :title="`解除关联字典（${row.catalogName}）？`" @confirm="unlock(row, reloadDict)">
          <a-tooltip title="解除关联" placement="right">
            <UnlockOutlined class="red" />
          </a-tooltip>
        </a-popconfirm>
      </template>
    </Table>
    <div class="title">规则配置
      <div>
        <PullDispense :app="app" resourceType="3" :disabledData="ruleList" @ok="reloadRule" />
        <SetRule @ok="({ ruleId }) => dispense({ resourceId: ruleId, resourceType: '3', reloadRule })" />
      </div>
    </div>
    <Table ref="RuleRef" column="appRuleColumn" :query="appApi.listDispense">
      <template #ruleType="row">
        <DictSelect v-model:value="row.ruleType" readonly catalogCode="RULE_TYPE" />
      </template>
      <template #operation="row">
        <a-popconfirm :title="`解除关联规则（${row.ruleName}）？`" @confirm="unlock(row, reloadRule)">
          <a-tooltip title="解除关联" placement="right">
            <UnlockOutlined class="red" />
          </a-tooltip>
        </a-popconfirm>
      </template>
    </Table>
    <div class="title">角色配置
      <SetRole :app="app" @ok="reloadRole" />
    </div>
    <Table ref="RoleRef" column="appRoleColumn" :data="roleList">
      <template #operation="row">
        <SetRole :app="app" :row="row" @ok="reloadRole" />
        <a-popconfirm :title="`删除角色（${row.roleName}）？`" @confirm="removeRole(row)">
          <UnlockOutlined class="red" />
        </a-popconfirm>
      </template>
    </Table>
    <template #footer>
      <a-button @click="close">关闭</a-button>
    </template>
  </Modal>
</template>

<script setup>
import { ref, reactive, nextTick } from 'vue'
import { message } from 'ant-design-vue'
import { appApi, powerApi } from '@/api'
import { getCache } from '@/utils'
import { Modal, Form, Table, UserSelect, DictSelect } from '@/components'
import { setDispenseItem } from '../form_items'
import PullDispense from './pullDispense.vue'
import SetDatabase from '../../database/operation/setDatabase.vue'
import SetDict from '../../dict/operation/setDict.vue'
import SetRule from '../../rule/operation/setRule.vue'
import SetRole from '../../role/operation/setRole.vue'

const props = defineProps({
  app: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const DatabaseRef = ref(null)
const DictRef = ref(null)
const RuleRef = ref(null)
const RoleRef = ref(null)
const userInfo = getCache('userInfo')
const loading = ref(false)
const formData = reactive({})
const databaseList = ref([])
const dictList = ref([])
const ruleList = ref([])
const roleList = ref([])
const after = async read => {
  const { app } = props
  if (app) {
    const { code, data } = await appApi.get(app.applicationId)
    read()
    if (code === 0) {
      Object.assign(formData, data)
    }
  }
  read()
  await nextTick()
  reloadDatabase()
  reloadDict()
  reloadRule()
  reloadRole()
}
const transfer = async () => {
  const { applicationId, creator } = props.app
  const { creator: newManagerId } = formData
  if (creator === newManagerId) return
  loading.value = true
  const { code } = await appApi.chgPM({
    applicationId,
    newManagerId,
  })
  if (code === 0) {
    message.success('转交成功')
  }
  loading.value = false
}
const reloadDatabase = async () => {
  databaseList.value = await DatabaseRef.value.reload({
    applicationId: props.app.applicationId,
    resourceType: '1',
  })
}
const reloadDict = async () => {
  dictList.value = await DictRef.value.reload({
    applicationId: props.app.applicationId,
    resourceType: '2',
  })
}
const reloadRule = async () => {
  ruleList.value = await RuleRef.value.reload({
    applicationId: props.app.applicationId,
    resourceType: '3',
  })
}
const reloadRole = async () => {
  const { code, data } = await powerApi.listAppRole({
    topUnit: userInfo.topUnit,
    applicationId: props.app.applicationId,
  })
  if (code === 0 && data && data.length) {
    roleList.value = data
    RoleRef.value.reload()
  }
}
const dispense = async ({ resourceId, resourceType, reload = () => null }) => {
  const { code } = appApi.addDispense({
    // topUnit: userInfo.topUnit,
    applicationId: props.app.applicationId,
    resourceId,
    resourceType,
  })
  if (code === 0) {
    message.success('引入成功')
    reload()
  }
}
const unlock = async ({ applicationId, resourceId }, reload = () => null) => {
  const { code } = await appApi.removeDispense({
    applicationId,
    resourceId,
  })
  if (code === 0) {
    message.success('解除成功')
    reload()
  }
}
const removeRole = async ({ roleCode }) => {
  const { code } = await powerApi.removeRole(roleCode)
  if (code === 0) {
    message.success('删除成功')
    await reloadRole()
  }
}
const close = () => {
  FormRef.value?.Form.resetFields()
  emits('ok')
}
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
