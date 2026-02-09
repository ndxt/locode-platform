<template>
    <div class="info_form">
        <Form ref="FormRef" :items="settingInfoItem({ uploadOk })" :data="formData" :disabled="loading"
            :labelCol="{ span: 3 }">
            <template #applicationId>
                <div class="copy">{{ appInfo.applicationId }}
                    <a-tooltip title="复制">
                        <CopyOutlined class="blue" @click="copyId" />
                    </a-tooltip>
                </div>
            </template>
        </Form>
        <Form :items="settingInfoSetUpItem({ loginPageOption })" :data="appSetUp" :disabled="loading"
            :labelCol="{ span: 6 }">
            <template #useCssCode>
                <a-switch v-model:checked="appSetUp.useCss" />
                <SetCode :use="appSetUp.useCss" :value="appSetUp.cssCode" title="全局样式" language="css"
                    @ok="value => appSetUp.cssCode = value" />
            </template>
            <template #useJsCode>
                <a-switch v-model:checked="appSetUp.useJs" />
                <SetCode :use="appSetUp.useJs" :value="appSetUp.jsCode" title="JS脚本" language="typescript"
                    @ok="value => appSetUp.jsCode = value" />
            </template>
            <template #useRouteCode>
                <a-switch v-model:checked="appSetUp.useRoute" />
                <SetCode :use="appSetUp.useRoute" :value="appSetUp.routeCode" title="路由脚本" language="typescript"
                    @ok="value => appSetUp.routeCode = value" />
            </template>
        </Form>
    </div>
    <a-button class="blue save" :loading="loading" @click="save">保存</a-button>
    <!-- <div style="margin-top: 30px; display: flex; justify-content: space-around;">
        <b></b>
        <a-button type="primary" :loading="exporting" @click="prepareExport">
            <ExportOutlined v-if="!exporting" />{{ exporting ? '导出中...' : '导出应用' }}
        </a-button>
        <ExportApplicationOperation />
        <a-button @click="prepareWrap" style="background: #2db7f5; color: #fff; border-color: #2db7f5;">
            <ExportOutlined />导出资源包
        </a-button>
        <ImportApplicationOperation />
        <a-button danger type="primary" :disabled="!leader" @click="remove">
            <DeleteOutlined />删除应用
        </a-button>
        <RemoveApplicationOperation ref="RemoveRef" />
    </div> -->
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi } from '@/api'
import { getCache } from '@/utils'
import { Form } from '@/components'
import { settingInfoItem, settingInfoSetUpItem } from '../form_items'
import SetCode from './operation/setCode.vue'

const FormRef = ref(null)
const RemoveRef = ref(null)
const route = useRoute()
const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
// const languageOption = computed(() => store.state.language)
const loading = ref(false)
// const exporting = ref(false)
// const leader = ref(false)
const loginPageOption = ref([])
const formData = reactive({})
const appSetUp = reactive({
    logLevel: '0',
    loginPage: '',
    i18n: 'zh_CN',
    useCss: false,
    cssCode: '',
    useJs: false,
    jsCode: '',
    useRoute: false,
    routeCode: '',
})
const copyId = () => {
    const input = document.createElement('input')
    input.value = appInfo.value.applicationId
    document.body.appendChild(input)
    input.select()
    document.execCommand('copy')
    document.body.removeChild(input)
    message.success('已复制')
}
const uploadOk = ({ fileId }) => formData.logoFileId = fileId
const save = async () => {
    await FormRef.value.Form.validateFields()
    loading.value = true
    const { code: code1 } = await appApi.set(formData)
    const { code: code2 } = await appApi.config(appSetUp)
    if (code1 === 0 && code2 === 0) {
        message.success('保存成功')
        await store.dispatch('reloadApp', route)
    }
    loading.value = false
}
const reload = async () => {
    Object.assign(formData, appInfo.value)
    appSetUp.applicationId = appInfo.value?.applicationId
    // const res = await groupAsk.query({
    //     params: { groupId: route.params.appId },
    //     page: { pageSize: 999 },
    // })
    // if (res.data.code === 0) {
    //     const list = res.data.data.objList
    //     if (list && list.length) {
    //         const ld = list.filter(d => d.workGroupParameter.roleCode === '组长' && userInfo.value.userCode === d.workGroupParameter.userCode)
    //         leader.value = ld && ld.length > 0
    //     }
    // }
    // const LoginPagelist = await appApi.getLoginPage(appInfo.value.osId)
    // data.value.LoginList = LoginPagelist.data.data.submenu
}
const setI18n = () => {
    const { i18n } = data.value.appSetUp
    if (i18n) {
        store.commit('setState', { i18n })
    }
}
const prepareExport = async () => {
    exporting.value = true
    const res = await appApi.prepareExport(appInfo.value.osId)
    if (res.data) {
        window.open(appApi.export(res.data))
    }
    exporting.value = false
}
const prepareWrap = async () => {
    window.open(appApi.exportWrap(appInfo.value.osId))
}
const remove = () => {
    dangerRemove(`删除当前应用：[${appInfo.value.osName}]`, () => RemoveRef.value.Modal.open())
}

onMounted(() => {
    reload()
    // if (appInfo.value) {
    //     Object.assign(data.value, appInfo.value)
    //     if (data.value.appSetUp && typeof data.value.appSetUp === 'string') {
    //         data.value.appSetUp = JSON.parse(data.value.appSetUp)
    //     }
    //     setI18n()
    // }
})
</script>

<style scoped lang="less">
.info_form {
    width: 900px;
    display: flex;
    margin: 0 auto;
    padding: 0 10px;
    overflow: hidden auto;

    form {
        flex: 1;

        &:first-of-type {
            margin-right: 20px;
        }

        &:last-of-type {
            margin-left: 20px;
        }
    }

    .copy {
        display: flex;
        align-items: center;

        .anticon {
            font-size: 20px;
        }
    }
}

.save {
    width: auto;
    margin: 20px auto 0 auto;
}
</style>