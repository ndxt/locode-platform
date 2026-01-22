<template>
    <a-form ref="Form" v-bind="$attrs" :model="data" :rules="formRule">
        <template v-for="v in items" :key="v.key">
            <a-form-item :name="v.key" :label="v.label">
                <Widget :item="v" />
            </a-form-item>
        </template>
    </a-form>
</template>

<script setup>
import { h, ref, reactive, computed, useSlots } from 'vue'
import { message, Input, InputNumber, Select, Textarea, Switch, Checkbox } from 'ant-design-vue'
import * as Components from '@/components'

const props = defineProps({
    items: { type: Array, default: [] },
    data: { type: Object, default: {} },
})
const slots = useSlots()
const Form = ref(null)
// const formData = computed(() => {
//     const data = {}
//     props.formItem.forEach(v => data[v.key] = '')
//     return data
// })
const valueType = type => {
    switch (type) {
        case 'Switch':
        case 'Checkbox':
            return 'checked'
        default:
            return 'value'
    }
}
const Widgets = { Input, InputNumber, Select, Textarea, Switch, Checkbox, ...Components }
const Widget = ({ item }) => {
    const { data } = props
    const { key, type, readonly, attrs } = item
    if (readonly) {
        return h('span', data[key])
    } else if (type === 'Slot') {
        return slots[key]?.()
    } else {
        return h(Widgets[type], {
            ...attrs,
            [valueType(type)]: data[key],
            [`onUpdate:${valueType(type)}`]: value => (data[key] = value),
        })
    }
}
const formRule = computed(() => {
    const rules = props.items.filter(f => f.validate)
    if (rules && rules.length) {
        return rules.reduce((result, { key, label }) => {
            result[key] = [{
                required: true,
                message: `${label}不能为空`,
            }]
            return result
        }, {})
    }
})

defineExpose({
    Form,
})
</script>

<style scoped lang="less">
.inline_form {
    display: flex;
    flex-wrap: wrap;

    .ant-form-item {
        flex: 0 0 50%;
    }
}
</style>