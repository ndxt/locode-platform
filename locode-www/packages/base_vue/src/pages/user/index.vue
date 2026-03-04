<template>
    <div class="panel_div">
        <div class="left">
            <a-tabs v-if="isSA" v-model:activeKey="activeLeft" @change="reloadLeft">
                <a-tab-pane key="O" tab="已加入用户" />
                <a-tab-pane key="U" tab="待审核用户" />
                <a-tab-pane key="T" tab="待用户确认" />
            </a-tabs>
            <Form layout="inline"
                :items="reloadUserItem({ reloadLeft, banCheckbox: activeLeft !== 'O' || !userList.params.unitCode })"
                :data="userList.params" @finish="reloadLeft" style="margin-bottom: 10px">
                <template #operation>
                    <SetUser v-if="isSA && activeLeft === 'O'" @ok="userList.reload" />
                </template>
            </Form>
            <Table v-if="activeLeft === 'O'" ref="UserTableRef"
                :column="isSA ? 'systemUserColumn' : 'systemUserColumnHideO'" :query="userApi.list"
                :selection="{ type: 'radio' }" @select="userList.select">
                <template v-slot:operation="row">
                    <template v-if="isSA">
                        <SetUser :row="row" @ok="userList.reload" />
                        <SetPassword :row="row" />
                        <a-popconfirm :title="`删除用户（${row.userName}）？`" @confirm="userList.remove(row)">
                            <DeleteOutlined class="red" />
                        </a-popconfirm>
                    </template>
                </template>
            </Table>
            <Table v-else ref="CheckTableRef" column="systemUserWaitColumn" :query="orgApi.applyList"
                :selection="{ type: 'radio' }" @select="userList.select">
                <template #operation="row">
                    <CheckUser v-if="activeLeft === 'U'" :row="row" @ok="userCheckWait.reload" />
                    <template v-else>
                        <a-tooltip v-if="row.applyState === 'R'" title="已拒绝" placement="right">
                            <FrownOutlined class="red" style="cursor: default;" />
                        </a-tooltip>
                        <a-popconfirm v-else :title="`撤销邀请（${row.userName}）加入？`" @confirm="userCheckWait.revoke(row)">
                            <a-tooltip title="撤销" placement="right">
                                <UndoOutlined class="orange" />
                            </a-tooltip>
                        </a-popconfirm>
                    </template>
                </template>
            </Table>
        </div>

        <div class="right">
            <div class="title">基本信息</div>
            <a-descriptions v-if="Object.keys(userList.selected).length">
                <a-descriptions-item label="用户ID">{{ userList.selected.userCode }}</a-descriptions-item>
                <a-descriptions-item label="姓名">{{ userList.selected.userName }}</a-descriptions-item>
                <a-descriptions-item label="登录名">{{ userList.selected.loginName }}</a-descriptions-item>
                <a-descriptions-item label="类型">
                    <a-tag :bordered="false" :color="userType.color">{{ userType.text }}</a-tag>
                </a-descriptions-item>
                <a-descriptions-item label="状态">
                    <a-tag :bordered="false" :color="userStatus.color">{{ userStatus.text }}</a-tag>
                </a-descriptions-item>
                <a-descriptions-item label="工号">{{ userList.selected.userWord }}</a-descriptions-item>
                <a-descriptions-item label="手机">{{ userList.selected.phoneNumber }}</a-descriptions-item>
                <a-descriptions-item label="邮箱">{{ userList.selected.emailId }}</a-descriptions-item>
                <a-descriptions-item label="排序">{{ userList.selected.userOrder }}</a-descriptions-item>
                <a-descriptions-item label="标签">{{ userList.selected.userTag }}</a-descriptions-item>
            </a-descriptions>
            <Empty v-else class="center" style="flex: 1;" />
            <template v-if="activeLeft === 'O'">
                <div class="title">用户机构
                    <SetUserUnit v-if="isSA && Object.keys(userList.selected).length" :user="userList.selected"
                        :disabledUnit="userUnitRole.listUnit" @ok="userUnitRole.reloadUnit" />
                </div>
                <Table ref="UnitTableRef" :column="isSA ? 'systemUserUnitColumn' : 'systemUserUnitColumnHideO'"
                    :query="orgApi.listUserUnit" style="flex: 1;">
                    <template v-slot:unitName="row">
                        <a-tooltip :title="`${row.unitPathName || ''}/${row.unitName}`" placement="left">
                            {{ row.unitName }}
                        </a-tooltip>
                    </template>
                    <template v-slot:operation="row">
                        <template v-if="isSA">
                            <SetUserUnit :row="row" @ok="userUnitRole.reloadUnit" />
                            <a-popconfirm :title="`删除用户（${userList.selected.userName}）的机构（${row.unitName}）中？`"
                                placement="topRight" @confirm="userUnitRole.removeUnit(row)">
                                <DeleteOutlined v-if="userUnitRole.listUnit.length > 1" class="red" />
                            </a-popconfirm>
                        </template>
                    </template>
                </Table>
                <div class="title">用户角色
                    <SetUserRole v-if="isSA && Object.keys(userList.selected).length" :user="userList.selected"
                        @ok="userUnitRole.reloadRole" />
                </div>
                <Table ref="RoleTableRef" :column="isSA ? 'systemUserRoleColumn' : 'systemUserRoleColumnHideO'"
                    :query="powerApi.listUserRole" style="flex: 1;">
                    <template v-slot:operation="row">
                        <a-popconfirm :title="`删除用户（${userList.selected.userName}）的角色（${row.roleName}）？`"
                            placement="topRight" @confirm="userUnitRole.removeRole(row)">
                            <DeleteOutlined v-if="isSA" class="red" />
                        </a-popconfirm>
                    </template>
                </Table>
            </template>
        </div>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { userApi, orgApi, powerApi } from '@/api'
import { getCache } from '@/utils'
import { Form, Table, Empty } from '@/components'
import { reloadUserItem } from './form_items'
import SetUser from './operation/setUser.vue'
import SetPassword from './operation/setPassword.vue'
import CheckUser from './operation/checkUser.vue'
import SetUserUnit from './operation/setUserUnit.vue'
import SetUserRole from './operation/setUserRole.vue'

const UserTableRef = ref(null)
const CheckTableRef = ref(null)
const UnitTableRef = ref(null)
const RoleTableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const activeLeft = ref('O')
const reloadLeft = async () => {
    await nextTick()
    switch (activeLeft.value) {
        case 'O':
            await userList.reload()
            break
        case 'U':
        case 'T':
            await userCheckWait.reload()
            break
    }
}
const reloadRight = async () => {
    if (activeLeft.value !== 'O') return
    await nextTick()
    userUnitRole.reloadUnit()
    userUnitRole.reloadRole()
}
const userType = computed(() => {
    switch (userList.selected.userType) {
        case 'R':
            return { text: '自行注册', color: 'blue' }
        case 'M':
            return { text: '系统创建', color: 'purple' }
    }
})
const userStatus = computed(() => {
    switch (userList.selected.userStatus) {
        case 'T':
            return { text: '在职', color: 'green' }
        case 'F':
            return { text: '离职', color: 'red' }
        case 'W':
            return { text: '未加入', color: 'orange' }
    }
})
const userList = reactive({
    params: {
        topUnit: userInfo.topUnit,
    },
    selected: {},
    reload: async () => {
        userList.selected = {}
        await UserTableRef.value.reload({
            ...userList.params,
            ...(userList.params.subUnit ? { unitCode: '', unitPath: userList.params.unitCode } : {}),
        })
    },
    select: async ([row]) => {
        const { userCode, loginName } = row || {}
        const { code, data } = await (activeLeft.value === 'O' ? userApi.get({
            topUnit: userInfo.topUnit,
            userCode,
        }) : userApi.exactQueryUser({ loginName })) // 未加入的用户没权限调用userApi.get，只能暂时调用exactQueryUser来展示右侧信息
        if (code === 0 && data) {
            userList.selected = (activeLeft.value === 'O' ? data : data?.[0]) || {}
            await reloadRight()
        }
    },
    remove: async ({ userCode }) => {
        const { code } = await userApi.remove({
            topUnit: userInfo.topUnit,
            userCode,
        })
        if (code === 0) {
            message.success('删除成功')
            await userList.reload()
        }
    },
})
const userCheckWait = reactive({
    reload: async () => {
        await CheckTableRef.value.reload({
            ...userList.params,
            applyType: activeLeft.value,
            applyStates: activeLeft.value === 'U' ? ['A'] : ['A', 'R'], // A-申请中，C-已接受，R-已拒绝，D-已撤销
        })
    },
    revoke: async ({ userCode }) => {
        const { code } = await orgApi.cancelInvite({
            topUnit: userInfo.topUnit,
            userCode,
        })
        if (code === 0) {
            message.success('已撤销')
            await userCheckWait.reload()
        }
    },
})
const userUnitRole = reactive({
    listUnit: [],
    reloadUnit: async () => {
        userUnitRole.listUnit = await UnitTableRef.value.reload({
            topUnit: userInfo.topUnit,
            userCode: userList.selected.userCode,
        })
    },
    removeUnit: async ({ userUnitId }) => {
        const { code } = await orgApi.removeUserUnit(userUnitId)
        if (code === 0) {
            message.success('删除成功')
            await userUnitRole.reloadUnit()
        }
    },
    reloadRole: async () => {
        await RoleTableRef.value.reload({
            topUnit: userInfo.topUnit,
            userCode: userList.selected.userCode,
        })
    },
    removeRole: async ({ roleCode }) => {
        const { code } = await powerApi.removeUserRole(userList.selected.userCode, roleCode)
        if (code === 0) {
            message.success('删除成功')
            await userUnitRole.reloadRole()
        }
    },
})

onMounted(userList.reload)
</script>

<style scoped lang="less">
.panel_div {
    .title {
        margin: 10px 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
    }

    .left {
        flex: 1;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .right {
        flex: 1;
        display: flex;
        flex-direction: column;
        margin-left: 20px;
        overflow: hidden;
    }
}
</style>