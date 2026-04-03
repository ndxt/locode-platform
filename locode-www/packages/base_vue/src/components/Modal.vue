<template>
    <span class="open_span" @click.stop="open">
        <slot name="icon" />
    </span>
    <a-modal v-bind="$attrs" centered :maskClosable="false" :open="visible" :confirmLoading="loading" @ok="ok"
        @cancel="cancel">
        <slot v-if="reading" />
        <a-skeleton v-else active />
        <template v-if="$slots.title" #title>
            <slot name="title" />
        </template>
        <template v-if="$slots.footer" #footer>
            <slot name="footer" />
        </template>
    </a-modal>
</template>

<script setup>
import { ref, h } from 'vue'
import { message } from 'ant-design-vue'

const props = defineProps({
    before: { type: Function, default: async () => true },
    after: { type: Function, default: async read => read() },
    submit: { type: Function, default: async () => true },
    close: { type: Function, default: async () => null },
})
const visible = ref(false)
const reading = ref(false)
const loading = ref(false)
const open = async () => {
    const { before, after } = props
    if (!await before()) return
    visible.value = true
    await after(() => reading.value = true)
}
const ok = async data => {
    loading.value = true
    try {
        if (!await props.submit(data)) {
            loading.value = false
            return
        }
        cancel()
    } catch ({ errorFields }) {
        loading.value = false
        if (errorFields && errorFields.length) {
            const errorMsg = errorFields.map(m => m.errors?.join('、'))
            if (errorMsg.length) {
                message.error({
                    content: () => h('div', errorMsg.map(m => h('div', m))),
                })
                return
            }
        }
        message.error('请检查表单项')
    }
}
const cancel = async () => {
    await props.close()
    visible.value = false
    // setTimeout(() => {
    reading.value = false
    loading.value = false
    // }, 100)
}

defineExpose({
    open,
    ok,
    cancel,
})
</script>

<style scoped lang="less">
.open_span {
    cursor: pointer;
    margin: 0 5px;
    display: inline-block;

    :deep(.anticon) {
        font-size: 18px;
    }
}
</style>
<style lang="less">
.ant-modal-mask {
    backdrop-filter: blur(3px);
}

.ant-modal-header {
    margin-bottom: 20px !important;
}

.full-modal {
    .ant-modal {
        width: 100% !important;
    }

    .ant-modal-body {
        height: calc(100vh - 160px);
        overflow: hidden;
        display: flex;
    }
}
</style>