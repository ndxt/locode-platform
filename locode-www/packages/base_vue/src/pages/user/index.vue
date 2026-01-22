<template>
    <div class="panel_div">
        <div class="left">
            <a-tabs v-if="isSA" v-model:activeKey="activeLeft" @change="reloadLeft">
                <a-tab-pane key="1" tab="已加入用户" />
                <a-tab-pane key="2" tab="待审核用户" />
                <a-tab-pane key="3" tab="待用户确认" />
            </a-tabs>
            <a-form :model="userList.params" layout="inline" @finish="reloadLeft" style="margin-bottom: 10px">
                <a-form-item name="userName" label="姓名">
                    <a-input v-model:value="userList.params.userName" allowClear />
                </a-form-item>
                <a-form-item name="phoneNumber" label="手机">
                    <a-input v-model:value="userList.params.phoneNumber" allowClear />
                </a-form-item>
                <a-form-item name="unitCode" label="部门">
                    <UnitSelect v-model:value="userList.params.unitCode" @change="reloadLeft" />
                </a-form-item>
                <a-form-item name="userStation" label="岗位">
                    <DictSelect v-model:value="userList.params.userStation" catalogCode="ST" @change="reloadLeft" />
                </a-form-item>
                <a-form-item name="userRank" label="职务">
                    <DictSelect v-model:value="userList.params.userRank" catalogCode="RT" @change="reloadLeft" />
                </a-form-item>
                <a-form-item name="userTag" label="标签">
                    <a-input v-model:value="userList.params.userTag" allowClear />
                </a-form-item>
                <a-form-item v-if="activeLeft === '1'" name="subUnit" label="包含下级部门">
                    <a-checkbox v-model:checked="userList.subUnit" :disabled="!userList.params.unitCode"
                        @change="userList.reload" />
                </a-form-item>
                <a-button class="blue" htmlType="submit" style="margin: 0 5px;">搜索</a-button>
                <SetUser v-if="isSA && activeLeft === '1'" @ok="userList.reload" />
            </a-form>
            <Table v-if="activeLeft === '1'" ref="UserTableRef" :selection="{ type: 'radio' }"
                :column="isSA ? 'systemUserColumn' : 'systemUserColumnHideO'" :query="userApi.list"
                @select="userList.select">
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
            <Table v-else-if="activeLeft === '2'" ref="CheckTableRef" :selection="{ type: 'radio' }"
                column="systemUserWaitColumn" :query="orgApi.applyList" @select="userList.select">
                <template #operation="row">
                    <a-popconfirm :title="`同意（${row.userName}）加入？`" @confirm="userCheck.reply(row, true)">
                        <a-tooltip title="同意" placement="left">
                            <CheckOutlined class="green" />
                        </a-tooltip>
                    </a-popconfirm>
                    <Modal title="请给出拒绝理由" :width="300" :submit="() => userCheck.reply(row, false)">
                        <template #icon>
                            <a-tooltip title="拒绝" placement="right">
                                <CloseOutlined class="red" />
                            </a-tooltip>
                        </template>
                        <a-textarea v-model:value="userCheck.applyRemark" :rows="3" />
                    </Modal>
                </template>
            </Table>
            <Table v-else :selection="{ type: 'radio' }" ref="WaitTableRef" column="systemUserWaitColumn"
                :query="orgApi.applyList" @select="userList.select">
                <a-popconfirm :title="`撤销邀请（${row.userName}）加入？`" @confirm="userWait.revoke(row, true)">
                    <a-tooltip title="撤销" placement="right">
                        <UndoOutlined class="orange" />
                    </a-tooltip>
                </a-popconfirm>
            </Table>
        </div>

        <div class="right">
            <a-tabs v-model:activeKey="activeRight" @change="reloadRight">
                <a-tab-pane key="1" tab="用户信息" />
                <a-tab-pane key="2" tab="用户机构" :disabled="activeLeft !== '1'" />
                <a-tab-pane key="3" tab="用户角色" :disabled="activeLeft !== '1'" />
            </a-tabs>
            <template v-if="activeRight === '1'">
                <a-descriptions v-if="Object.keys(userList.selected).length">
                    <a-descriptions-item label="用户ID">{{ userList.selected.userCode }}</a-descriptions-item>
                    <a-descriptions-item label="姓名">{{ userList.selected.userName }}</a-descriptions-item>
                    <a-descriptions-item label="登录名">{{ userList.selected.loginName }}</a-descriptions-item>
                    <a-descriptions-item label="主机构">{{ userList.selected.unitCode }}</a-descriptions-item>
                    <a-descriptions-item label="类型">
                        <DictSelect v-model:value="userList.selected.userType" readonly catalogCode="UT" />
                    </a-descriptions-item>
                    <a-descriptions-item label="状态">
                        <a-tag :bordered="false" :color="userStatus.color">{{ userStatus.text }}</a-tag>
                    </a-descriptions-item>
                    <a-descriptions-item label="岗位">
                        <DictSelect v-model:value="userList.selected.userStation" readonly catalogCode="ST" />
                    </a-descriptions-item>
                    <a-descriptions-item label="职务">
                        <DictSelect v-model:value="userList.selected.userRank" readonly catalogCode="RT" />
                    </a-descriptions-item>
                    <a-descriptions-item label="职级">
                        <DictSelect v-model:value="userList.selected.postRank" readonly catalogCode="PR" />
                    </a-descriptions-item>
                    <a-descriptions-item label="关系">
                        <DictSelect v-model:value="userList.selected.relType" readonly catalogCode="UserUnitRelType" />
                    </a-descriptions-item>
                    <a-descriptions-item label="工号">{{ userList.selected.userWord }}</a-descriptions-item>
                    <a-descriptions-item label="手机">{{ userList.selected.phoneNumber }}</a-descriptions-item>
                    <a-descriptions-item label="邮箱">{{ userList.selected.emailId }}</a-descriptions-item>
                    <a-descriptions-item label="排序">{{ userList.selected.userOrder }}</a-descriptions-item>
                    <a-descriptions-item label="标签">{{ userList.selected.userTag }}</a-descriptions-item>
                </a-descriptions>
                <Empty v-else class="center" />
            </template>
            <template v-else-if="activeRight === '2'">
                <div class="title">
                    <SetUserUnit v-if="isSA && Object.keys(userList.selected).length" :user="userList.selected"
                        @ok="userUnit.reload" />
                </div>
                <Table ref="UnitTableRef" :column="isSA ? 'systemUserUnitColumn' : 'systemUserUnitColumnHideO'"
                    :query="orgApi.listUserUnit">
                    <template v-slot:unitName="row">
                        <a-tooltip :title="`${row.unitPathName}/${row.unitName}`" placement="left">
                            {{ row.unitName }}
                        </a-tooltip>
                    </template>
                    <template v-slot:operation="row">
                        <template v-if="isSA">
                            <SetUserUnit :row="row" @ok="userUnit.reload" />
                            <a-popconfirm :title="`删除用户（${userList.selected.userName}）的机构（${row.unitName}）中？`"
                                placement="topRight" @confirm="userUnit.remove(row)">
                                <DeleteOutlined class="red" />
                            </a-popconfirm>
                        </template>
                    </template>
                </Table>
            </template>
            <template v-else>
                <div class="title">
                    <SetUserRole v-if="isSA && Object.keys(userList.selected).length" :user="userList.selected"
                        @ok="userRole.reload" />
                </div>
                <Table ref="RoleTableRef" :column="isSA ? 'systemUserRoleColumn' : 'systemUserRoleColumnHideO'"
                    :query="powerApi.listUserRole">
                    <template v-slot:operation="row">
                        <a-popconfirm :title="`删除用户（${userList.selected.userName}）的角色（${row.roleName}）？`"
                            placement="topRight" @confirm="userRole.remove(row)">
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
import { Empty, Table, Modal, UnitSelect, DictSelect } from '@/components'
import SetUser from './operation/setUser.vue'
import SetPassword from './operation/setPassword.vue'
import SetUserUnit from './operation/setUserUnit.vue'
import SetUserRole from './operation/setUserRole.vue'

const UserTableRef = ref(null)
const CheckTableRef = ref(null)
const WaitTableRef = ref(null)
const UnitTableRef = ref(null)
const RoleTableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const activeLeft = ref('1')
const activeRight = ref('1')
const reloadLeft = async () => {
    await nextTick()
    switch (activeLeft.value) {
        case '1':
            await userList.reload()
            break
        case '2':
            activeRight.value = '1'
            await userCheck.reload()
            break
        case '3':
            activeRight.value = '1'
            await userWait.reload()
            break
    }
}
const reloadRight = async () => {
    await nextTick()
    switch (activeRight.value) {
        case '2':
            userUnit.reload()
            break
        case '3':
            userRole.reload()
            break
    }
}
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
        topUnit: userInfo.value.topUnit,
    },
    subUnit: false,
    selected: {},
    reload: async () => {
        userList.selected = {}
        await UserTableRef.value.reload({
            ...userList.params,
            ...(userList.subUnit ? { unitCode: '', unitPath: userList.params.unitCode } : {}),
            // relType: 'T',
        })
    },
    select: async ([row]) => {
        const { userCode } = row || {}
        const { code, data } = await userApi.get({
            topUnit: userInfo.value.topUnit,
            userCode,
        })
        if (code === 0 && data) {
            userList.selected = data
            await reloadRight()
        }
    },
    remove: async ({ userCode }) => {
        const { code } = await userApi.remove({
            topUnit: userInfo.value.topUnit,
            userCode,
        })
        if (code === 0) {
            message.success('删除成功')
            await userList.reload()
        }
    },
})
const userCheck = reactive({
    reload: async () => {
        userList.selected = {}
        await CheckTableRef.value.reload({
            ...userList.params,
            applyType: 'U',
            // applyState_in: activeLeft.value === 'U' ? 'A' : '', // A-申请中，C-已接受，R-已拒绝，D-已撤销
        })
    },
    reply: async ({ userCode }, isAccept) => {
        if (!isAccept && !userCheck.applyRemark) {
            message.error('请给出拒绝理由')
            return
        }
        const data = {
            topUnit: userInfo.value.topUnit,
            userCode,
            applyRemark: userCheck.applyRemark,
        }
        const { code } = await (isAccept ? orgApi.acceptApply(data) : orgApi.rejectApply(data))
        if (code === 0) {
            message.success(isAccept ? '已同意' : '已拒绝')
            userCheck.reload()
        }
        userCheck.applyRemark = ''
        return true
    },
})
const userWait = reactive({
    reload: async () => {
        userList.selected = {}
        await WaitTableRef.value.reload({
            ...userList.params,
            applyType: 'T',
            // applyState_in: activeLeft.value === 'U' ? 'A' : '', // A-申请中，C-已接受，R-已拒绝，D-已撤销
        })
    },
    revoke: async ({ userCode }) => {
        const { code } = await orgApi.cancelInvite({
            topUnit: userInfo.value.topUnit,
            userCode,
        })
        if (code === 0) {
            message.success('已撤销')
            await userCheck.reload()
        }
    },
})
const userUnit = reactive({
    reload: async () => {
        await UnitTableRef.value.reload({
            topUnit: userInfo.value.topUnit,
            userCode: userList.selected.userCode,
        })
    },
    remove: async ({ userUnitId }) => {
        const { code } = await orgApi.removeUserUnit(userUnitId)
        if (code === 0) {
            message.success('删除成功')
            await userUnit.reload()
        }
    },
})
const userRole = reactive({
    reload: async () => {
        await RoleTableRef.value.reload({
            topUnit: userInfo.value.topUnit,
            userCode: userList.selected.userCode,
        })
    },
    remove: async ({ roleCode }) => {
        const { code } = await powerApi.removeUserRole(userList.selected.userCode, roleCode)
        if (code === 0) {
            message.success('删除成功')
            await userRole.reload()
        }
    },
})

onMounted(userList.reload)
</script>

<style scoped lang="less">
.panel_div {
    .title {
        margin-bottom: 10px;
    }

    .ant-form {

        .ant-input-affix-wrapper,
        .ant-select {
            width: 130px;
        }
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