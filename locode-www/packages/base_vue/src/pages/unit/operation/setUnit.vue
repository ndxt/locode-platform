<template>
  <Modal :title="`${row ? '修改' : '新建'}机构`" :width="600" :after="after" :submit="submit" :close="close">
    <template #icon>
      <EditOutlined v-if="row" class="blue" />
      <a-button v-else class="green">新建</a-button>
    </template>
    <a-form ref="FormRef" class="inline_form" :model="formData" :rules="formRule" :disabled="loading"
      :labelCol="{ span: 6 }">
      <a-form-item v-if="row" label="父机构" name="parentUnit">
        <UnitSelect v-model:value="formData.parentUnit" />
      </a-form-item>
      <a-form-item v-else label="父机构">{{ parent.unitName }}</a-form-item>
      <a-form-item label="编码" name="depNo">
        <a-input v-model:value="formData.depNo" />
      </a-form-item>
      <a-form-item label="名称" name="unitName">
        <a-input v-model:value="formData.unitName" />
      </a-form-item>
      <a-form-item label="简称" name="unitShortName">
        <a-input v-model:value="formData.unitShortName" />
      </a-form-item>
      <a-form-item label="英文名" name="englishName">
        <a-input v-model:value="formData.englishName" />
      </a-form-item>
      <a-form-item label="排序" name="unitOrder">
        <a-input-number v-model:value="formData.unitOrder" min="1" />
      </a-form-item>
      <a-form-item label="类别" name="unitType">
        <DictSelect v-model:value="formData.unitType" catalogCode="DT" />
      </a-form-item>
      <a-form-item label="标签" name="unitTag">
        <a-select v-model:value="formData.unitTag" mode="tags" />
      </a-form-item>
      <div style="width: 100%;">
        <a-form-item label="描述" name="unitDesc" :labelCol="{ span: 3 }">
          <a-textarea v-model:value="formData.unitDesc" :rows="3" />
        </a-form-item>
      </div>
      <a-form-item label="启用" name="unitStatus">
        <a-switch v-model:checked="formData.unitStatus" checkedValue="T" unCheckedValue="F" />
      </a-form-item>
    </a-form>
  </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { Modal, UnitSelect, DictSelect } from '@/components'
import { orgApi } from '@/api'

const props = defineProps({
  parent: Object,
  row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const loading = ref(false)
const formData = reactive({
  unitStatus: 'T',
})
const formRule = {
  parentUnit: [{ required: true, message: '请选择父机构' }],
  unitName: [{ required: true, message: '请输入名称' }],
  unitShortName: [{ required: true, message: '请输入简称' }],
  depNo: [{ required: true, message: '请输入编码' }],
  unitOrder: [{ required: true, message: '请输入排序' }],
}
const after = async read => {
  const { parent, row } = props
  if (row) {
    const { code, data } = await orgApi.getUnit({
      topUnit: userInfo.value.topUnit,
      unitCode: row.unitCode,
    })
    if (code === 0) {
      Object.assign(formData, data)
    }
  } else {
    formData.parentUnit = parent.unitCode
  }
  read()
  if (formData.unitTag) {
    if (typeof formData.unitTag === 'string') {
      formData.unitTag = formData.unitTag.split(',')
    }
  } else {
    formData.unitTag = []
  }
}
const submit = async () => {
  await FormRef.value.validateFields()
  loading.value = true
  const data = {
    ...formData,
    topUnit: userInfo.value.topUnit,
    unitTag: formData.unitTag?.join(',') || '',
  }
  const { code } = await (props.row ? orgApi.setUnit(data) : orgApi.addUnit(data))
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
