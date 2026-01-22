<template>
  <Modal :title="`${row ? '修改' : '新建'}用户`" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <Form ref="FormRef" :items="row ? setUserItem : addUserItem" :data="formData" :disabled="loading"
      :labelCol="{ span: 8 }" class="inline_form">
      <template #newPassword>
        <a-input v-model:value="formData.newPassword">
          <template #suffix>
            <ReloadOutlined @click="formData.newPassword = getRandomString()" style="font-size: 18px;" />
          </template>
        </a-input>
      </template>
    </Form>
    <!-- <a-form ref="FormRef" class="inline_form" :model="formData" :rules="formRule" :disabled="loading"
      :labelCol="{ span: 8 }">
      <template v-if="row">
        <a-form-item label="用户ID">{{ formData.userCode }}</a-form-item>
        <a-form-item label="登录名">{{ formData.loginName }}</a-form-item>
      </template>
      <a-form-item v-else label="登录名" name="loginName">
        <a-input v-model:value="formData.loginName" />
      </a-form-item>
      <a-form-item label="姓名" name="userName">
        <a-input v-model:value="formData.userName" />
      </a-form-item>
      <a-form-item label="主机构" name="unitCode">
        <UnitSelect v-model:value="formData.unitCode" />
      </a-form-item>
      <a-form-item label="类型" name="userType">
        <DictSelect v-model:value="formData.userType" catalogCode="UT" />
      </a-form-item>
      <a-form-item label="岗位" name="userStation">
        <DictSelect v-model:value="formData.userStation" catalogCode="ST" />
      </a-form-item>
      <a-form-item label="职务" name="userRank">
        <DictSelect v-model:value="formData.userRank" catalogCode="RT" />
      </a-form-item>
      <a-form-item label="职级" name="postRank">
        <DictSelect v-model:value="formData.postRank" catalogCode="PR" />
      </a-form-item>
      <a-form-item label="关系" name="relType">
        <DictSelect v-model:value="formData.relType" catalogCode="UserUnitRelType" />
      </a-form-item>
      <a-form-item label="工号" name="userWord">
        <a-input v-model:value="formData.userWord" />
      </a-form-item>
      <a-form-item label="手机" name="phoneNumber">
        <a-input v-model:value="formData.phoneNumber" />
      </a-form-item>
      <a-form-item label="邮箱" name="emailId">
        <a-input v-model:value="formData.emailId" />
      </a-form-item>
      <a-form-item label="排序" name="userOrder">
        <a-input-number v-model:value="formData.userOrder" />
      </a-form-item>
      <a-form-item label="标签" name="userTag">
        <a-select v-model:value="formData.userTag" mode="tags" />
      </a-form-item>
      <a-form-item v-if="!row" label="密码" name="newPassword">
        <a-input v-model:value="formData.newPassword">
          <template #suffix>
            <ReloadOutlined @click="formData.newPassword = getRandomString()" style="font-size: 18px;" />
          </template>
        </a-input>
      </a-form-item>
      <a-form-item label="启用" name="userStatus">
        <a-switch v-model:checked="formData.userStatus" checkedValue="T" unCheckedValue="F" />
      </a-form-item>
    </a-form> -->
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { userApi } from '@/api'
import { getRandomString } from '@/utils'
import { addUserItem, setUserItem } from '../form_items'
import { Modal, Form, UnitSelect, DictSelect } from '@/components'

const props = defineProps({
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({
  userStatus: 'T',
})
// const formRule = {
//   userName: [{ required: true, message: '请输入姓名' }],
//   loginName: [{ required: true, message: '请输入登录名' }],
//   unitCode: [{ required: true, message: '请选择主机构' }],
//   userStation: [{ required: true, message: '请选择岗位' }],
//   userRank: [{ required: true, message: '请选择职务' }],
// }
const after = async read => {
  const { row } = props
  if (row) {
    const { code, data } = await userApi.get({
      topUnit: userInfo.value.topUnit,
      userCode: row.userCode,
    })
    if (code === 0) {
      Object.assign(formData, data)
    }
  } else {
    formData.topUnit = userInfo.value.topUnit
    formData.newPassword = getRandomString()
  }
  read()
  if (formData.userTag && typeof formData.userTag === 'string') {
    formData.userTag = formData.userTag.split(',')
  }
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
  loading.value = true
  const data = {
    ...formData,
    userTag: formData.userTag?.join(',') || '',
  }
  const { code } = await (props.row ? userApi.update(data) : userApi.create(data))
  if (code === 0) {
    message.success('保存成功')
    emits('ok')
    return true
  }
  loading.value = false
}
const close = () => {
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
