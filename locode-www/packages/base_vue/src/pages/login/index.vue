<template>
    <div class="noAuth_bg">
        <a-form ref="FormRef" class="login" :model="formData" :rules="formRule" :disabled="loading" @finish="ok">
            <a-form-item name="username">
                <a-input v-model:value="formData.username" placeholder="登录名/手机号/邮箱" @change="onChangeName" />
            </a-form-item>
            <a-form-item name="password">
                <a-input-password v-model:value="formData.password" placeholder="密码" />
            </a-form-item>
            <a-form-item name="checkCode">
                <a-input v-model:value="formData.checkCode" placeholder="验证码">
                    <template #suffix>
                        <Captcha ref="CaptchaRef" />
                    </template>
                </a-input>
            </a-form-item>
            <a-form-item name="autoLogin">
                <a-checkbox v-model:checked="formData.autoLogin">记住我</a-checkbox>
            </a-form-item>
            <a-form-item>
                <a-button block type="primary" htmlType="submit">登录</a-button>
            </a-form-item>
            <div class="other">
                <a @click="router.push({ name: 'retrieve' })">忘记密码？</a>
                <a @click="router.push({ name: 'register' })">注册账号</a>
            </div>
            <a-spin v-if="loading" />
        </a-form>
        <!-- <ChoiceTenant ref="TenantRef" :userInfo="userInfo" @ok="go" /> -->
    </div>
</template>

<script setup>
import { ref, reactive } from 'vue'
import { useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { authApi } from '@/api'
import { getCache, setCache, delCache, getSecret, setSecret } from '@/utils'
import { Captcha } from '@/components'
import ChoiceTenant from './operation/choiceTenant.vue'

const FormRef = ref(null)
const CaptchaRef = ref(null)
const TenantRef = ref(null)
const router = useRouter()
const store = useStore()
const loading = ref(false)
const formData = reactive({})
const formRule = {
    username: [{ required: true, message: '请输入登录名/手机号/邮箱' }],
    password: [{ required: true, message: '请输入密码' }],
    checkCode: [{ required: true, message: '请输入验证码' }],
}
const onChangeName = () => {
    const user = getCache('saveMe_lc')
    if (user && user[formData.username]) {
        formData.password = getSecret(user[formData.username]?.pwd)
        formData.autoLogin = true
    } else {
        formData.password = ''
        formData.autoLogin = false
    }
}
const ok = async () => {
    await FormRef.value.validate()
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
        const { autoLogin, loginName, username, password } = formData
        if (autoLogin) {
            localStorage.setItem('loginName_lc', loginName)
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