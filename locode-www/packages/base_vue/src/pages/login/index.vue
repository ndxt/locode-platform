<template>
    <div class="noAuth_bg">
        <Form ref="FormRef" class="login" :items="loginItem({ loading, onChangeName })" :data="formData" @finish="ok">
            <template #checkCode>
                <a-input v-model:value="formData.checkCode" placeholder="验证码">
                    <template #suffix>
                        <Captcha ref="CaptchaRef" />
                    </template>
                </a-input>
            </template>
            <template #operation>
                <div class="other">
                    <a @click="router.push({ name: 'retrieve' })">忘记密码？</a>
                    <a @click="router.push({ name: 'register' })">注册账号</a>
                </div>
            </template>
        </Form>
        <!-- <ChoiceTenant ref="TenantRef" :userInfo="userInfo" @ok="go" /> -->
        <SetPassword ref="SetPwdRef" :username="formData.username" />
    </div>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { authApi } from '@/api'
import { getCache, setCache, delCache, getSecret, setSecret } from '@/utils'
import { Form, Captcha } from '@/components'
import { loginItem } from './form_items'
import ChoiceTenant from './operation/choiceTenant.vue'
import SetPassword from './operation/setPassword.vue'

// setTimeout(() => {
//     SetPwdRef.value?.ModalRef.open()
// }, 1000)

const FormRef = ref(null)
const CaptchaRef = ref(null)
const TenantRef = ref(null)
const SetPwdRef = ref(null)
const router = useRouter()
const loading = ref(false)
const formData = reactive({})
const onChangeName = async () => {
    const user = getCache('saveMe_lc')
    if (user && user[formData.username]) {
        formData.password = getSecret(user[formData.username]?.pwd)
        formData.autoLogin = true
        await FormRef.value.Form.validateFields(['password'])
    } else {
        formData.password = ''
        formData.autoLogin = false
    }
}
const ok = async () => {
    await FormRef.value.Form.validate()
    loading.value = true
    const { username, password, checkCode, autoLogin } = formData
    const prefix = window.$AESLogin ? 'aescbc:' : 'encode:'
    const { code, data } = await authApi.login({
        username: prefix + setSecret(username),
        password: prefix + setSecret(password),
        checkCode,
        autoLogin,
    })
    if (code === 0) {
        await saveMe()
        go()
    } else {
        formData.checkCode = ''
        CaptchaRef.value.getCaptcha()
    }
    loading.value = false
}
const saveMe = async () => {
    const { code, data } = await authApi.loginInfo()
    if (code === 0) {
        const { autoLogin, username, password } = formData
        if (autoLogin) {
            localStorage.setItem('loginName_lc', username)
            setCache('saveMe_lc', {
                [username]: {
                    ...data,
                    pwd: setSecret(password),
                },
            })
        } else {
            delCache('saveMe_lc', username)
        }
    }
}
const go = () => {
    const route = localStorage.getItem('lastRoute_lc')
    if (route) {
        router.push(JSON.parse(route))
    } else {
        router.push({ name: 'application' })
    }
}
</script>

<style scoped lang="less">
.ant-form.login {
    &:before {
        content: '登录';
    }
}
</style>