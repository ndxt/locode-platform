<template>
    <Modal ref="ModalRef" :attrs="{ title: `发送验证码 - ${title}`, width: 300, footer: null }" :before="before"
        :close="close">
        <template #icon>
            <span class="send" :class="{ loading }">
                <LoadingOutlined v-if="loading" />{{ text }}
            </span>
        </template>
        <a-form ref="FormRef" :model="formData" :rules="formRule" :disabled="loading">
            <a-form-item name="captchaCode">
                <a-input-group compact>
                    <a-input v-model:value="formData.captchaCode" placeholder="验证码" style="width: calc(100% - 64px)">
                        <template #suffix>
                            <Captcha ref="CaptchaRef" />
                        </template>
                    </a-input>
                    <a-button type="primary" @click="send">发送</a-button>
                </a-input-group>
            </a-form-item>
        </a-form>
    </Modal>
</template>

<script setup>
import { ref, reactive, computed, onUnmounted, defineProps } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { authApi } from '@/api'
import { Modal, Captcha } from '@/components'

const props = defineProps({
    verifyType: { type: String, default: '', required: true },
    sendValue: { type: String, default: '', required: true },
    checkValue: { type: Function, default: async () => null, required: true },
})
const ModalRef = ref(null)
const FormRef = ref(null)
const CaptchaRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const title = computed(() => {
    const { sendValue } = props
    switch (sendValue) {
        case 'P':
            return '手机'
        case 'E':
            return '邮箱'
        default:
            return sendValue
    }
})
const loading = ref(false)
const text = ref('获取验证码')
const formData = reactive({
    captchaCode: '',
})
const before = async () => {
    try {
        if (loading.value || !await props.checkValue()) return
        return true
    } catch (e) {
        return
    }
}
const formRule = {
    captchaCode: [{ required: true, message: '请输入校验码' }],
}
let interval, time = 60
const send = async () => {
    try {
        await FormRef.value.validateFields()
        loading.value = true
        const { verifyType, sendValue } = props
        const { captchaCode } = formData
        const params = {
            userCode: userInfo.value.userCode,
            captchaCode,
            verifyType,
            verifyChannel: sendValue,
        }
        if (!['P', 'E'].includes(sendValue)) {
            if (sendValue.indexOf('@') !== -1) {
                params.verifyChannel = 'E'
                params.emailNo = sendValue
            } else {
                params.verifyChannel = 'P'
                params.phoneNumber = sendValue
            }
        }
        const { code } = await authApi.sendVerifyCode(params)
        if (code === 0) {
            text.value = '已发送 60'
            interval = setInterval(() => {
                time--
                text.value = `已发送 ${time}`
                if (time === 0) {
                    time = 60
                    text.value = '获取验证码'
                    loading.value = false
                    clearInterval(interval)
                }
            }, 1000)
            message.success('发送成功')
            ModalRef.value.cancel()
        } else {
            FormRef.value.resetFields()
            CaptchaRef.value.getCaptcha()
            loading.value = false
        }
    } catch (e) { }
}
const close = () => {
    FormRef.value.resetFields()
    loading.value = false
}

onUnmounted(() => clearInterval(interval))
</script>

<style scoped lang="less">
.send {
    color: #0166fe;
    cursor: pointer;

    &.loading {
        cursor: wait;
        color: #979797;
    }

    .anticon-loading {
        margin-right: 5px;
    }
}
</style>