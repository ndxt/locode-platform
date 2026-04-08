<template>
  <!--  新建/重构表  -->
  <div class="panel_div">
    <div class="left">
      <Form ref="FormRef" :items="resetTableItem({ LF, formData })" :data="formData" :disabled="loading"
        :labelCol="{ span: 4 }">
        <template #tableName>
          <a-input v-model:value="formData.tableName">
            <template #suffix>
              <TranslationOutlined v-if="!translateLoading" class="blue" :class="{ ban: !formData.tableLabelName }"
                @click="translateEn" style="font-size: 20px;" />
              <LoadingOutlined v-else class="blue" style="font-size: 20px;" />
            </template>
          </a-input>
        </template>
      </Form>
    </div>
    <div class="right">
      <a-tabs v-model:activeKey="active">
        <a-tab-pane key="1" tab="字段明细" />
        <a-tab-pane key="2" tab="索引" />
        <a-tab-pane key="3" tab="DDL" :disabled="!formData.tableId" />
      </a-tabs>
      <SetFieldList v-if="active === '1'" :formData="formData" />
      <SetFieldIndex v-else-if="active === '2'" :formData="formData" />
      <SetFieldCode v-else-if="active === '3'" :formData="formData" language="sql" />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { translate } from '@/utils'
import { Form } from '@/components'
import { resetTableItem } from './form_items'
import SetFieldList from './operation/setFieldList.vue'
import SetFieldIndex from './operation/setFieldIndex.vue'
import SetFieldCode from './operation/setFieldCode.vue'

const props = defineProps({
  loading: { type: Boolean, default: false },
  formData: { type: Object, default: () => { } },
  LF: { type: Boolean, default: false },
})
const FormRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const translateLoading = ref(false)
const active = ref('1')
const init = () => {
  const { formData } = props
  if (!formData?.metadataJson) {
    Object.assign(formData, {
      metadataJson: {
        columns: [
          { index: 1, fieldType: 'string', maxLength: '32' },
          { index: 2, fieldType: 'string', maxLength: '32' },
          { index: 3, fieldType: 'string', maxLength: '32' },
          { index: 4, fieldType: 'string', maxLength: '32' },
          { index: 5, fieldType: 'string', maxLength: '32' },
        ],
        indexes: [],
      }
    })
  }
}
const translateEn = async () => {
  const { formData } = props
  if (!formData.tableLabelName) return
  translateLoading.value = true
  const en = await translate(formData.tableLabelName, topUnit.value)
  if (en) {
    formData.tableName = en
    await FormRef.value.Form.validateFields(['tableName'])
  }
  translateLoading.value = false
}

onMounted(init)
defineExpose({
  Form: () => FormRef.value?.Form,
})
</script>

<style scoped lang="less">
.panel_div {
  flex: auto;
  display: flex;
  overflow: hidden;

  .left {
    width: 400px;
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
