<template>
    <div class="save">
        <a-button class="blue" :loading="loading" @click="save">保存</a-button>
    </div>
    <div class="info_form">
        <Form ref="FormRef" :items="settingItems.infoItem({ appInfo, uploadOk })" :data="formData" :disabled="loading"
            :labelCol="{ span: 3 }">
            <template #applicationId>
                <div class="copy">{{ appInfo.applicationId }}
                    <a-tooltip title="复制">
                        <CopyOutlined class="blue" @click="copyId" style="margin-left: 10px;" />
                    </a-tooltip>
                </div>
            </template>
        </Form>
        <Form :items="settingItems.infoSetUpItem({ appInfo, loginPageOption })" :data="appSetUp" :disabled="loading"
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
    <div class="operate">
        <a-button class="blue" :loading="exporting" @click="exportApp">导出应用</a-button>
        <a-button class="orange" @click="exportWrap">导出资源包</a-button>
        <ExportApp />
        <!-- <ImportApp /> -->
        <RemoveApp />
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi } from '@/api'
import { Form } from '@/components'
import { settingItems } from '../form_items'
import SetCode from './operation/setCode.vue'
import ExportApp from './operation/exportApp.vue'
// import ImportApp from './operation/importApp.vue'
import RemoveApp from './operation/removeApp.vue'

const emits = defineEmits(['ok'])
const FormRef = ref(null)
const route = useRoute()
const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const appInfo = computed(() => store.state.appInfo)
// const languageOption = computed(() => store.state.language)
const loading = ref(false)
const exporting = ref(false)
// const leader = ref(false)
const loginPageOption = ref([])
const formData = reactive({})
const defaultAppSetUp = {
    logLevel: '0',
    loginPage: '',
    pageCode: '',
    i18n: 'zh_CN',
    useCss: false,
    cssCode: '',
    useJs: false,
    jsCode: '',
    useRoute: false,
    routeCode: '',
}
const appSetUp = reactive({ ...defaultAppSetUp })
const normalizeAppSetUp = rawSetUp => {
    if (!rawSetUp) return {}
    if (typeof rawSetUp === 'string') {
        try {
            return JSON.parse(rawSetUp)
        } catch {
            return {}
        }
    }
    if (typeof rawSetUp === 'object') return rawSetUp
    return {}
}
const reload = async () => {
    Object.assign(formData, appInfo.value)
    Object.assign(appSetUp, defaultAppSetUp, normalizeAppSetUp(appInfo.value?.appSetUp), {
        applicationId: appInfo.value?.applicationId,
    })
    // const res = await groupAsk.query({
    //     params: { groupId: route.params.appId },
    //     page: { pageSize: -1 },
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
const exportApp = async () => {
    exporting.value = true
    const { code, data } = await appApi.get(appInfo.value?.applicationId)
    if (code === 0 && data) {
        window.open(appApi.get(data))
    }
    exporting.value = false
}
const exportWrap = async () => {
    window.open(appApi.get(appInfo.value?.applicationId))
}

onMounted(() => {
    reload()
    // if (appInfo.value) {
    //     Object.assign(data.value, appInfo.value)
    //     if (data.value.appSetUp && typeof data.value.appSetUp === 'string') {
    //         data.value.appSetUp = JSON.parse(data.value.appSetUp)
    //     }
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
    width: 900px;
    margin: 0 auto 20px auto;
    text-align: right;
}

.operate {
    width: 900px;
    display: flex;
    margin: 20px auto 0 auto;
    padding: 0 10px;
    display: flex;
    justify-content: space-around;
}
</style>
