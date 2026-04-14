<template>
  <Modal title="新增记录" :width="400" :after="after" :submit="submit" :close="close">
    <template #icon>
      <span style="padding: 5px 10px;">标记</span>
    </template>
    <Form ref="FormRef" :items="setFlagItem({ options })" :data="formData" :disabled="loading"
      :labelCol="{ span: 4 }" />
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { calendarApi } from '@/api'
import { Modal, Form } from '@/components'
import { setFlagItem } from '../form_items'

const props = defineProps({
  current: Object,
  options: Array,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
  read()
  const { current } = props
  Object.assign(formData, {
    topUnit: topUnit.value,
    dayType: [6, 0].includes(current.day()) ? 'D' : 'C',
    workDate: current.format('YYYY-MM-DD'),
  })
}
const submit = async () => {
  await FormRef.value.Form.validateFields()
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
  FormRef.value?.Form.resetFields()
  loading.value = false
}
</script>

<style scoped lang="less"></style>
