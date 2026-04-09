<template>
    <Modal :title="`${useBatch ? '批量' : ''}修改表字段`" :width="700" :after="after" :submit="submit" :close="close">
        <template #icon>
            <div v-if="useBatch" style="width: 75px; padding: 5px 10px;">修改表字段</div>
            <EditOutlined v-else class="blue" />
        </template>
        <Form ref="FormRef" class="inline_form"
            :items="setFieldInfoItem({ useBatch, formData, onRuleChange, ruleParamsItems })" :data="formData"
            :disabled="loading" :labelCol="{ span: 6 }">
            <template #tables>
                <template v-if="useBatch">
                    <ul v-if="tables.length">
                        <li v-for="v in tables">{{ v.tableName }}（{{ v.tableLabelName }}）</li>
                    </ul>
                    <div v-else>全部表</div>
                </template>
            </template>
            <template #autoCreateRule>
                <a-input-group compact>
                    <DictSelect v-model:value="formData.autoCreateRule" catalogCode="AUTO_RULE_TYPE"
                        @change="formData.autoCreateParam = ''" />
                    <a-form-item-rest>
                        <a-select v-model:value="formData.autoCreateCondition">
                            <a-select-option value="N">空时生成</a-select-option>
                            <a-select-option value="A">总是生成</a-select-option>
                        </a-select>
                    </a-form-item-rest>
                </a-input-group>
            </template>
            <template #autoCreateParam>
                <SetExpression v-if="formData?.autoCreateRule === 'F'" :value="formData.autoCreateParam"
                    @ok="value => formData.autoCreateParam = value" />
                <a-input v-else v-model:value="formData.autoCreateParam" />
            </template>
        </Form>
    </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { message } from 'ant-design-vue'
import { metaApi } from '@/api'
import { Modal, Form, DictSelect } from '@/components'
import { setFieldInfoItem } from '../form_items'
import SetExpression from './setExpression.vue'

const props = defineProps({
    parent: Object,
    row: Object,
    useBatch: Boolean,
    tables: Array,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const loading = ref(false)
const formData = reactive({})
const after = async read => {
    const { parent: { serviceId } = {}, row, useBatch, tables } = props
    Object.assign(formData, { serviceId })
    if (useBatch) {
        Object.assign(formData, {
            filterType: tables.length ? 'select' : 'database',
            tableIds: tables.map(m => m.tableId),
        })
    }
    if (row) {
        Object.assign(formData, row)
    }
    read()
}
const onRuleChange = (value, { ruleParamDesc } = {}) => {
    formData.checkRuleParams = {}
    if (ruleParamDesc) {
        if (typeof ruleParamDesc === 'string') {
            ruleParamDesc = JSON.parse(ruleParamDesc)
        }
        for (const key in ruleParamDesc) {
            formData.checkRuleParams[key] = ''
        }
    }
}
const ruleParamsItems = computed(() => {
    const result = []
    delete formData.param1
    delete formData.param2
    const { checkRuleParams } = formData
    if (checkRuleParams && Object.keys(checkRuleParams).length) {
        for (const key in checkRuleParams) {
            result.push({
                key,
                label: key,
                type: 'Input',
            })
            formData[key] = checkRuleParams[key]
        }
    }
    return result
})
const submit = async () => {
    const { serviceId: databaseId, filterType, tableIds, checkRuleParams } = formData
    await FormRef.value.Form.validateFields()
    loading.value = true
    if (checkRuleParams && Object.keys(checkRuleParams).length) {
        for (const key in checkRuleParams) {
            checkRuleParams[key] = formData[key]
            delete formData[key]
        }
    }
    const { code } = await (props.useBatch ? metaApi.batchTableField({
        filter: { databaseId, filterType, tableIds },
        props: formData,
    }) : metaApi.setField(formData))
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

<style lang="less" scoped>
ul {
    max-height: 300px;
    overflow: hidden auto;
    font-size: 12px;
}

.ant-input-group {
    display: flex;

    .ant-select {
        min-width: auto;

        &:first-of-type {
            flex: 3;
        }

        &:last-of-type {
            flex: 2;
        }
    }
}
</style>
