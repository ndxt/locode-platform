<template>
    <div class="panel_div">
        <div class="left">
            <a-form :model="userList.params" layout="inline" @finish="userList.reload" style="margin-bottom: 10px">
                <a-form-item name="userName" label="姓名">
                    <a-input v-model:value="userList.params.userName" allowClear />
                </a-form-item>
                <a-form-item name="phoneNumber" label="手机">
                    <a-input v-model:value="userList.params.phoneNumber" allowClear />
                </a-form-item>
                <a-form-item name="unitCode" label="部门">
                    <UnitSelect v-model:value="userList.params.unitCode" @change="userList.reload" />
                </a-form-item>
                <a-form-item name="userStation" label="岗位">
                    <DictSelect v-model:value="userList.params.userStation" catalogCode="ST" @change="userList.reload" />
                </a-form-item>
                <a-form-item name="userRank" label="职务">
                    <DictSelect v-model:value="userList.params.userRank" catalogCode="RT" @change="userList.reload" />
                </a-form-item>
                <a-form-item name="userTag" label="标签">
                    <a-input v-model:value="userList.params.userTag" allowClear />
                </a-form-item>
                <a-button class="blue" htmlType="submit" style="margin: 0 5px;">搜索</a-button>
                <SetUser @ok="userList.reload" />
            </a-form>
            <Table ref="UserTableRef" :selection="{ type: 'radio' }" column="systemUserColumn"
                :query="orgApi.listSubUnitUser" @select="userList.select">
                <template v-slot:operation="row">
                    <SetUser :row="row" @ok="userList.reload" />
                    <SetPassword :row="row" />
                    <a-popconfirm :title="`删除用户（${row.userName}）？`" @confirm="userList.remove(row)">
                        <DeleteOutlined class="red" />
                    </a-popconfirm>
                </template>
            </Table>
        </div>

        <div class="right">
            <a-tabs v-model:activeKey="activeRight" @change="reloadRight">
                <a-tab-pane key="1" tab="用户信息" />
                <a-tab-pane key="2" tab="用户机构" />
                <a-tab-pane key="3" tab="用户角色" />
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
                    <SetUserUnit v-if="Object.keys(userList.selected).length" :user="userList.selected"
                        @ok="userUnit.reload" />
                </div>
                <Table ref="UnitTableRef" column="systemUserUnitColumn" :query="orgApi.listUserUnit">
                    <template v-slot:unitName="row">
                        <a-tooltip :title="`${row.unitPathName}/${row.unitName}`" placement="left">
                            {{ row.unitName }}
                        </a-tooltip>
                    </template>
                    <template v-slot:operation="row">
                        <SetUserUnit :row="row" @ok="userUnit.reload" />
                        <a-popconfirm :title="`删除用户（${userList.selected.userName}）的机构（${row.unitName}）中？`"
                            placement="topRight" @confirm="userUnit.remove(row)">
                            <DeleteOutlined class="red" />
                        </a-popconfirm>
                    </template>
                </Table>
            </template>
            <template v-else>
                <div class="title">
                    <SetUserRole v-if="Object.keys(userList.selected).length" :user="userList.selected"
                        @ok="userRole.reload" />
                </div>
                <Table ref="RoleTableRef" column="systemUserRoleColumn" :query="powerApi.listUserRole">
                    <template v-slot:operation="row">
                        <a-popconfirm :title="`删除用户（${userList.selected.userName}）的角色（${row.roleName}）？`"
                            placement="topRight" @confirm="userRole.remove(row)">
                            <DeleteOutlined class="red" />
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
import { Empty, Table, UnitSelect, DictSelect } from '@/components'
import SetUser from '../user/operation/setUser.vue'
import SetPassword from '../user/operation/setPassword.vue'
import SetUserUnit from '../user/operation/setUserUnit.vue'
import SetUserRole from '../user/operation/setUserRole.vue'

const UserTableRef = ref(null)
const UnitTableRef = ref(null)
const RoleTableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const activeRight = ref('1')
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
        parentUnitCodes: userInfo.value.unitCode, // 暂无
    },
    selected: {},
    reload: async () => {
        userList.selected = {}
        await UserTableRef.value.reload(userList.params)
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
const userUnit = reactive({
    reload: async () => {
        await UnitTableRef.value.reload({
            topUnit: userInfo.value.topUnit,
            userCode: userList.selected.userCode,
        })
    },
    remove: async ({ userUnitId }) => {
        const { data } = await orgApi.removeUserUnit(userUnitId)
        if (data.code === 0) {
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