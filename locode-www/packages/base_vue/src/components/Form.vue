<template>
    <a-form ref="Form" v-bind="$attrs" :model="data" :rules="rules">
        <template v-for="(v, i) in items" :key="i">
            <a-form-item v-if="v" v-bind="v.attrs" :name="v.key2 ? v.key[v.key2] : v.key" :label="v.label">
                <Widget :item="v" />
            </a-form-item>
        </template>
    </a-form>
</template>

<script setup>
import { h, ref, computed, useSlots } from 'vue'
import {
    Input,
    InputNumber,
    InputPassword,
    Select,
    DatePicker,
    RangePicker,
    Textarea,
    Switch,
    Radio,
    RadioGroup,
    Checkbox,
    CheckboxGroup,
    Button,
} from 'ant-design-vue'
import * as Components from '@/components'

const props = defineProps({
    items: { type: Array, default: [] },
    data: { type: Object, default: {} },
})
const slots = useSlots()
const Form = ref(null)
const valueType = type => {
    switch (type) {
        case 'Switch':
        case 'Radio':
        case 'Checkbox':
            return 'checked'
        default:
            return 'value'
    }
}
const Widgets = {
    Input,
    InputNumber,
    InputPassword,
    Select,
    DatePicker,
    RangePicker,
    Textarea,
    Switch,
    Radio,
    RadioGroup,
    Checkbox,
    CheckboxGroup,
    Button,
    ...Components,
}
const Widget = ({ item }) => {
    const { data } = props
    const { key, key2, type, readonly, property } = item
    const value = key2 ? data[key][key2] : data[key]
    if (readonly) {
        return h('span', value)
    } else {
        if (slots[key]) {
            return slots[key]()
        } else if (type === 'Button') {
            return h(Button, property, () => property?.text || '搜索')
        } else {
            if (!type) return
            return h(Widgets[type], {
                ...property,
                [valueType(type)]: value,
                [`onUpdate:${valueType(type)}`]: value => key2 ? data[key][key2] = value : data[key] = value,
            }, () => property?.text || null)
        }
    }
}
const rules = computed(() => {
    const { items, data } = props
    const nodes = items.filter(f => f.validate)
    if (nodes && nodes.length) {
        return nodes.reduce((result, { key, label, validate }) => {
            result[key] = { required: true }
            if (validate instanceof Function) {
                result[key].validator = (rule, value) => validate(value, data)
            } else {
                result[key].message = `${label || ''}不能为空`
            }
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

        &.full-width {
            flex: 0 0 100%;
        }
    }
}
</style>