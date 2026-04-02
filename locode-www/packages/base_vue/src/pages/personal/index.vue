<template>
    <div class="personal_panel">
        <div class="title">
            <div>
                <label>基本信息</label>
                <a-tag :bordered="false" :color="userTag.color">{{ userTag.text }}</a-tag>
            </div>
            <div>
                <SetInfo @ok="refreshUser" />
                <SetPassword />
            </div>
        </div>

        <a-descriptions>
            <a-descriptions-item label="姓名">{{ userInfo.userName }}</a-descriptions-item>
            <a-descriptions-item label="登录名">{{ userInfo.loginName }}
                <SetLoginName @ok="refreshUser" />
            </a-descriptions-item>
            <a-descriptions-item label="手机">{{ userInfo.phoneNumber ?? '暂无' }}
                <SetPhone @ok="refreshUser" />
            </a-descriptions-item>
            <a-descriptions-item label="邮箱">{{ userInfo.emailId ?? '暂无' }}
                <SetEmail @ok="refreshUser" />
            </a-descriptions-item>
            <a-descriptions-item label="描述">{{ userInfo.userDesc ?? '暂无' }}</a-descriptions-item>
        </a-descriptions>

        <a-card :activeTabKey="orgActive" :tabList="orgTabs" @tabChange="onOrgChange">
            <template #tabBarExtraContent>
                <a-button size="small" style="margin: 0 5px" @click="reloadOrg">刷新</a-button>
                <JoinTenant @ok="reloadOrg" />
            </template>
            <template v-if="!orgLoading">
                <template v-if="orgList.length">
                    <a-card-grid v-for="(v, i) in orgList" :key="i">
                        <b>{{ v.tenantName || '暂无名称' }}</b>
                        <p>{{ v.tenantDesc }}</p>
                        <div class="operate">
                            <a-tooltip v-if="v.applyState === 'R'" :title="`拒绝：${v.approveRemark}`" placement="bottom">
                                <FrownOutlined class="red" style="cursor: default;" />
                            </a-tooltip>
                            <a-popconfirm v-else v-for="(m, k) in orgOperate[orgActive]" :key="k"
                                :title="`${m.title}（${v.tenantName || '暂无名称'}）?`" @confirm="m.ok(v.topUnit)">
                                <a-tooltip :title="m.tip" placement="bottom">
                                    <component :is="m.icon" :class="m.class" />
                                </a-tooltip>
                            </a-popconfirm>
                        </div>
                        <span v-if="userInfo.topUnit === v.topUnit" class="current green">当前登录</span>
                    </a-card-grid>
                </template>
                <Empty v-else class="center" />
            </template>
            <a-spin v-else class="center" />
        </a-card>
    </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { userApi, personalApi } from '@/api'
import { Empty } from '@/components'
import SetInfo from './operation/setInfo.vue'
import SetPassword from './operation/setPassword.vue'
import SetLoginName from './operation/setLoginName.vue'
import SetPhone from './operation/setPhone.vue'
import SetEmail from './operation/setEmail.vue'
import JoinTenant from './operation/joinTenant.vue'

const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const userTag = computed(() => {
    let text = '失效', color = 'red'
    switch (userInfo.value.userStatus) {
        case 'T':
            text = '正常'
            color = 'green'
            break
        case 'F':
            text = '禁用'
            color = 'red'
            break
    }
    return { color, text }
})
const refreshUser = (mode = 'info') => store.dispatch('reloadUser', mode)
const orgTabs = [
    { key: 'O', tab: '机构/组织/团队' },
    { key: 'U', tab: '待审核租户' },
    { key: 'T', tab: '待确认租户' },
]
const orgLoading = ref(false)
const orgActive = ref('O')
const orgList = ref([])
const reloadOrg = async () => {
    orgLoading.value = true
    if (orgActive.value === 'O') {
        const { code, data } = await userApi.listTenant()
        code === 0 && (orgList.value = data)
    } else if (['U', 'T'].includes(orgActive.value)) {
        const { code, data } = await personalApi.applyList({
            topUnit: userInfo.value.topUnit,
            applyType: orgActive.value,
            applyStates: orgActive.value === 'U' ? ['A', 'R'] : ['A'], // A-申请中，C-已接受，R-已拒绝，D-已撤销
        })
        code === 0 && (orgList.value = data)
    }
    orgLoading.value = false
}
const onOrgChange = key => {
    orgActive.value = key
    reloadOrg()
}
const quitOrg = async topUnit => {
    const { code } = await personalApi.quitTenant({ topUnit })
    if (code === 0) {
        message.success('已退出')
        reloadOrg()
        refreshUser('tenants')
    }
}
const revokeOrg = async topUnit => {
    const { code } = await personalApi.cancelJoinTenant({
        topUnit,
        userCode: userInfo.value.userCode,
    })
    if (code === 0) {
        message.success('已撤销')
        reloadOrg()
        refreshUser('tenants')
    }
}
const replyOrg = async (topUnit, isAccept) => {
    const params = {
        topUnit,
        userCode: userInfo.value.userCode,
    }
    const { code } = await (isAccept ? personalApi.acceptTenant(params) : personalApi.rejectTenant(params))
    if (code === 0) {
        message.success(isAccept ? '已同意' : '已拒绝')
        reloadOrg()
        refreshUser('tenants')
    }
}
const orgOperate = {
    O: [{ tip: '退出', title: '退出租户', icon: 'LogoutOutlined', class: 'red', ok: quitOrg }],
    U: [{ tip: '撤销', title: '撤销申请加入', icon: 'UndoOutlined', class: 'orange', ok: revokeOrg }],
    T: [
        { tip: '同意', title: '同意加入租户', icon: 'CheckOutlined', class: 'green', ok: topUnit => replyOrg(topUnit, true) },
        { tip: '拒绝', title: '拒绝加入租户', icon: 'CloseOutlined', class: 'red', ok: topUnit => replyOrg(topUnit, false) },
    ],
}

onMounted(reloadOrg)
</script>

<style scoped lang="less">
.personal_panel {
    width: 1000px;
    margin: 10px auto;
    padding: 10px;
    display: flex;
    flex-direction: column;
    flex: auto;
    overflow: hidden;

    .title {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 20px;

        label {
            font-weight: bold;
            margin-right: 10px;
        }
    }

    .ant-descriptions {
        margin-bottom: 20px;
    }

    .ant-card {
        :deep(.ant-card-head) {
            min-height: auto;
            padding: 0 10px;
        }

        :deep(.ant-card-body) {
            padding: 0;
        }

        .ant-card-grid {
            width: 25%;
            padding: 10px;
            position: relative;
            display: flex;
            flex-direction: column;
            justify-content: space-between;

            b {
                font-size: 16px;
                margin-bottom: 10px;
                display: block;
                text-align: center;
            }

            p {
                color: #999;
                font-size: 12px;
            }

            .operate {
                margin-top: 10px;
                text-align: right;

                .anticon {
                    font-size: 18px;
                    margin: 0 5px;
                }
            }

            .current {
                transform: rotate(30deg);
                width: 60px;
                text-align: center;
                position: absolute;
                top: 12px;
                right: -5px;
                font-weight: bold;
                font-size: 11px;
            }
        }
    }
}
</style>
