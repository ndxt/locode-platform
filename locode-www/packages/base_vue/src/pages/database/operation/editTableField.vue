<template>
    <Modal wrapClassName="set_metadata_field_modal" :title="vary.title" :width="800" :after="after" :submit="ok"
        :close="cancel">
        <template #icon>
            <div>更改表字段</div>
        </template>
        <a-form ref="FormRef" :model="data" :rules="rule" :labelCol="{ span: 6 }">
            <div class="item">
                <div class="a-item-checked"></div>
                <a-form-item :label="batchParam.parentLabel">
                    <a-input v-model:value="batchParam.parentName" disabled />
                </a-form-item>
                <div class="a-item-checked"></div>
                <a-form-item label="代码" name="columnName">
                    <a-input v-model:value="data.columnName" placeholder="请输入代码" />
                </a-form-item>
            </div>
            <div class="item">
                <a-checkbox v-model:checked="checked.autoCreateRule" class="a-item-checked"
                    @change="change('autoCreateRule')" />
                <a-form-item label="生成规则" name="autoCreateRule">
                    <a-input-group compact>
                        <DictSelect v-model:value="data.autoCreateRule" catalogCode="metadataRule" style="width: 138px;"
                            @change="(val) => data.autoCreateParam = ''" />
                        <a-select v-model:value="data.autoCreateCondition" placeholder="请选择"
                            :options="autoConditionOption" style="width: 100px;" />
                    </a-input-group>
                </a-form-item>
                <div class="a-item-checked"></div>
                <a-form-item :label="data.autoCreateRule === 'F' ? '表达式' : '生成参数'" name="autoCreateParam">
                    <SetMetadataExpressionOperation v-if="data.autoCreateRule === 'F'" :row="data"
                        @ok="changeExpression" />
                    <a-input v-else v-model:value="data.autoCreateParam" placeholder="请输入生成参数" />
                </a-form-item>
            </div>
            <div class="item">
                <a-checkbox v-model:checked="checked.sensitiveType" class="a-item-checked"
                    @change="change('sensitiveType')" />
                <a-form-item label="脱敏操作" name="sensitiveType">
                    <a-select v-model:value="data.sensitiveType" placeholder="请选择脱敏操作" :options="sensitiveTypeValues" />
                </a-form-item>
                <a-checkbox v-model:checked="checked.checkRuleId" class="a-item-checked"
                    @change="change('checkRuleId')" />
                <a-form-item label="校验规则" name="checkRuleId">
                    <RuleSelect all v-model:value="data.checkRuleId"
                        @change="(val, option) => data.checkRuleParams = option?.ruleParamDesc" />
                </a-form-item>
            </div>
            <div class="item" v-if="data.checkRuleParams && Object.keys(data.checkRuleParams).length > 0">
                <template v-for="(v, k) in data.checkRuleParams">
                    <div class="a-item-checked"></div>
                    <a-form-item :label="v.name" :name="k">
                        <a-input v-model:value="v.value" :placeholder="`请输入${v.name}（${k}）`" />
                    </a-form-item>
                </template>
            </div>
            <div class="item">
                <a-checkbox v-model:checked="checked.referenceType" class="a-item-checked"
                    @change="change('referenceType')" />
                <a-form-item label="引用类型" name="referenceType">
                    <a-select v-model:value="data.referenceType" placeholder="请选择引用类型" :options="referenceTypeValues" />
                </a-form-item>
                <a-form-item label="关联数据" name="referenceData" v-if="['1', '4'].includes(data.referenceType)">
                    <a-select showSearch v-model:value="data.referenceData" :options="options"
                        :filter-option="filterOption" placeholder="请选择关联数据" />
                </a-form-item>
                <a-form-item label="引用数据" name="referenceData" v-else>
                    <a-textarea v-model:value="data.referenceData" placeholder="请输入引用数据"
                        :autoSize="{ minRows: 4, maxRows: 4 }" />
                </a-form-item>
            </div>
            <div class="item">
                <div class="a-item-checked"></div>
                <a-form-item label="延迟加载" name="lazyFetch">
                    <a-switch v-model:checked="data.lazyFetch" />
                </a-form-item>
                <div class="a-item-checked"></div>
                <a-form-item label="是否必填" name="mandatory">
                    <a-switch v-model:checked="data.mandatory" />
                </a-form-item>
            </div>
        </a-form>
    </Modal>
</template>

<script setup>
import { ref, computed } from 'vue'
import { message } from 'ant-design-vue'
import { getDictionary, batchUpdateField } from '../../api/metadata'
import { Modal, DictSelect, RuleSelect } from '@/components'
import SetMetadataExpressionOperation from './SetMetadataExpressionOperation.vue'

const props = defineProps({
    batchParam: Object,
})
const emits = defineEmits(['ok'])

const FormRef = ref(null)
const data = ref({
    lazyFetch: false,
    mandatory: false,
})
const checked = ref({})
const vary = computed(() => {
    return {
        title: props.batchParam.isAll ? '更改全部表字段' : '更改选中表字段',
    }
})
const options = ref([])
const autoConditionOption = [
    { value: 'N', label: '空时生成' },
    { value: 'A', label: '总是生成' },
]
const sensitiveTypeValues = [
    { value: 'none', label: '无' },
    { value: 'chineseName', label: '姓名' },
    { value: 'idCard', label: '身份证号' },
    { value: 'phone', label: '电话' },
    { value: 'address', label: '地址' },
    { value: 'email', label: '邮箱' },
    { value: 'bankCard', label: '银行卡号' },
    { value: 'account', label: '虚拟账号（id）' },
    { value: 'password', label: '密码' },
]
const referenceTypeValues = [
    { value: '0', label: '无' },
    { value: '1', label: '数据字典' },
    { value: '2', label: 'JSON表达式' },
    { value: '3', label: 'SQL语句' },
    { value: '4', label: '多选数据字典' },
]
const filterOption = (input, option) => {
    let { value, label } = option
    value = value.toLowerCase()
    label = label.toLowerCase()
    input = input?.toLowerCase()
    return input && (value.includes(input) || label.includes(input))
}
const rule = ref({
    columnName: { required: true, message: '请输入代码' },
})
const change = async field => {
    if (field === 'autoCreateRule') {
        rule.value.autoCreateParam = { required: checked.value.autoCreateRule, message: '请输入' }
    }
    if (field === 'referenceType') {
        rule.value.referenceData = { required: checked.value.referenceType, message: '数据为必填' }
    }
    rule.value[field] = { ...rule.value[field], required: checked.value[field] }
    FormRef.value.validateFields(field)
}
const changeExpression = value => {
    data.value.autoCreateParam = value
    FormRef.value.validateFields('autoCreateParam')
}
const after = async () => {
    options.value = []
    const { data: res } = await getDictionary({ pageSize: -1 })
    if (res.code !== 0) return
    options.value = [
        { value: 'userCode', label: 'userCode' },
        { value: 'unitCode', label: 'unitCode' },
    ]
    res.data.objList.forEach(v => {
        options.value.push({
            label: v.catalogName,
            value: v.catalogCode,
        })
    })
}
const ok = async () => {
    await FormRef.value.validate()
    const { columnName, autoCreateCondition, autoCreateParam, checkRuleParams, referenceData } = data.value
    const field = { columnName }
    for (const key in checked.value) {
        if (checked.value[key]) {
            field[key] = data.value[key]
            switch (key) {
                case 'autoCreateRule':
                    field.autoCreateCondition = autoCreateCondition
                    field.autoCreateParam = autoCreateParam
                    break
                case 'checkRuleId':
                    field.checkRuleParams = {}
                    for (const k in checkRuleParams) {
                        field.checkRuleParams[k] = checkRuleParams[k].value
                    }
                    break
                case 'referenceType':
                    field.referenceData = referenceData
                    break
            }
        }
    }
    const res = await batchUpdateField({ filter: props.batchParam.params, props: field })
    if (res.data.code === 0) {
        message.success('批量修改成功')
        emits('ok')
        return true
    }
    return false
}
const cancel = () => {
    FormRef.value?.resetFields()
    checked.value = {}
}
</script>

<style lang="less" scoped>
.ant-form {
    .ant-form-item {
        padding-right: 20px;
        flex: 0 0 45%;
    }
}

.item {
    display: flex;
}
</style>

<style lang="less">
.set_metadata_field_modal {
    .a-item-checked {
        width: 16px;
        margin: 0 10px;

        .ant-checkbox {
            align-self: flex-start;
            margin-top: 8px;
        }
    }
}
</style>