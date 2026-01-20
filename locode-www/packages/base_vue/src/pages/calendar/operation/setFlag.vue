<template>
  <Modal title="新增记录" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <span style="padding: 5px 10px;">标记</span>
    </template>
    <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading" :labelCol="{ span: 4 }">
      <a-form-item label="日期">{{ formData.workDate }}</a-form-item>
      <a-form-item name="dayType" label="类型">
        <a-select v-model:value="formData.dayType" :options="options" />
      </a-form-item>
      <a-form-item name="workDayDesc" label="描述">
        <a-textarea v-model:value="formData.workDayDesc" :rows=3 />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { calendarApi } from '@/api'
import { Modal } from '@/components'

const props = defineProps({
  current: Object,
  options: Array,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({})
const formRule = {
  dayType: [{ required: true, message: '请选择类型' }],
  workDayDesc: [{ required: true, message: '请输入描述' }],
}
const after = async read => {
  read()
  const { current } = props
  Object.assign(formData, {
    topUnit: userInfo.value.topUnit,
    dayType: [6, 0].includes(current.day()) ? 'D' : 'C',
    workDate: current.format('YYYY-MM-DD'),
  })
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const { code } = await calendarApi.add(formData)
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

<style scoped lang="less"></style>
