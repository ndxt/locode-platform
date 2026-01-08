<template>
    <div class="panel_div">
        <div class="left">
            <div class="title">
                <SetUnit v-if="isSA && Object.keys(unitMenu.selected).length" :parent="unitMenu.selected"
                    @ok="unitMenu.reload" />
            </div>
            <a-spin v-if="unitMenu.loading" class="center" />
            <template v-else>
                <a-tree v-if="unitMenu.data.length" class="unit-ant-tree" v-model:expandedKeys="unitMenu.expandedKeys"
                    blockNode autoExpandParent :treeData="unitMenu.data" :loadData="unitMenu.loadData"
                    :selectedKeys="[unitMenu.selected?.unitCode]" :fieldNames="{ key: 'unitCode', title: 'unitName' }"
                    @select="(key, { node }) => unitMenu.select(node)">
                    <template #title="node">{{ node.unitName }}
                        <a-popconfirm :title="`删除机构（${node.unitName}）？`" @confirm="unitMenu.remove(node)">
                            <DeleteOutlined v-if="isSA && node?.isLeaf" class="red" />
                        </a-popconfirm>
                    </template>
                </a-tree>
                <Empty v-else class="center" />
            </template>
        </div>

        <div class="right">
            <a-tabs v-model:activeKey="active" size="small" @change="changeTab">
                <a-tab-pane key="1" tab="机构信息" />
                <a-tab-pane key="2" tab="机构人员" />
                <a-tab-pane v-if="isSA" key="3" tab="待用户确认" />
                <template #rightExtra>
                    <SyncLDAP v-if="isSA" />
                </template>
            </a-tabs>
            <template v-if="active === '1'">
                <a-descriptions v-if="Object.keys(unitMenu.selected).length">
                    <template #extra>
                        <SetUnit v-if="isSA" :row="unitMenu.selected" @ok="unitMenu.reload" />
                    </template>
                    <a-descriptions-item label="代码">{{ unitMenu.selected.unitCode }}</a-descriptions-item>
                    <a-descriptions-item label="编码">{{ unitMenu.selected.depNo }}</a-descriptions-item>
                    <a-descriptions-item label="父机构">{{ unitMenu.selected.parentUnit }}</a-descriptions-item>
                    <a-descriptions-item label="名称">{{ unitMenu.selected.unitName }}</a-descriptions-item>
                    <a-descriptions-item label="简称">{{ unitMenu.selected.unitShortName }}</a-descriptions-item>
                    <a-descriptions-item label="英文名">{{ unitMenu.selected.englishName }}</a-descriptions-item>
                    <a-descriptions-item label="排序">{{ unitMenu.selected.unitOrder }}</a-descriptions-item>
                    <a-descriptions-item label="类别">
                        <DictSelect v-model="unitMenu.selected.unitType" :attrs="{ disabled: true }" catalogCode="DT" />
                    </a-descriptions-item>
                    <a-descriptions-item label="标签">{{ unitMenu.selected.unitTag }}</a-descriptions-item>
                    <a-descriptions-item label="状态">
                        <a-tag :bordered="false" :color="unitStatus.color">{{ unitStatus.text }}</a-tag>
                    </a-descriptions-item>
                    <a-descriptions-item label="描述">{{ unitMenu.selected.unitDesc }}</a-descriptions-item>
                </a-descriptions>
                <Empty v-else class="center" />
            </template>
            <template v-else-if="active === '2'">
                <div class="search">
                    <a-form ref="UserForm" :model="unitUser.params">
                        <a-form-item label="用户名" name="userName">
                            <a-input allowClear v-model:value="unitUser.params.userName" placeholder="输入用户名"
                                @pressEnter="unitUser.reload" style="width: 130px;" />
                        </a-form-item>
                        <a-form-item label="职务" name="userRank">
                            <DictSelect v-model="unitUser.params.userRank" catalogCode="RT" @change="unitUser.reload" />
                        </a-form-item>
                        <a-form-item label="岗位" name="userStation">
                            <DictSelect v-model="unitUser.params.userStation" catalogCode="ST"
                                @change="unitUser.reload" />
                        </a-form-item>
                        <a-form-item label="关系" name="relType">
                            <DictSelect v-model="unitUser.params.relType" catalogCode="UserUnitRelType"
                                @change="unitUser.reload" />
                        </a-form-item>
                        <div class="btn">
                            <a-button type="primary" @click="unitUser.reload">
                                <SearchOutlined />搜索
                            </a-button>
                            <!-- <a-button @click="unitUser.reset">
                <ReloadOutlined/>重置
              </a-button> -->

                            <!-- <EditUnitUserOperation v-if="isSA" :row="unitMenu.selected" @ok="unitUser.reload" isAdd />
              <ApplyInviteTenantOperation v-if="isSA" :unit="unitMenu.selected" /> -->
                        </div>
                    </a-form>
                </div>

                <Table ref="UserTable" :column="isSA ? 'unitUserSystemColumn' : 'unitUserSystemColumnHideO'"
                    :query="orgApi.listUnitUser">
                    <template #userName="row">{{ row.userName }}（{{ row.loginName }}）</template>
                    <template #userRank="row">{{ row.userRankText }}</template>
                    <template #userStation="row">{{ row.userStationText }}</template>
                    <template #relType="row">{{ row.relTypeText }}</template>
                    <template #operation="row">
                        <!-- <EditUnitUserOperation :row="row" @ok="unitUser.reload" /> -->
                        <a-popconfirm :title="`确认从机构（${unitMenu.selected.unitName}） 中删除用户 [${row.userName}] ？`"
                            placement="topRight" @submit="unitUser.remove(row)">
                            <DeleteOutlined />
                        </a-popconfirm>
                    </template>
                </Table>
            </template>
            <template v-else-if="active === '3'">
                <div class="search">
                    <a-form :model="usercheck.params">
                        <a-form-item label="用户名" name="userName">
                            <a-input allowClear v-model:value="usercheck.params.userName" placeholder="输入用户名"
                                @pressEnter="usercheck.reload" />
                        </a-form-item>
                        <div class="btn">
                            <a-button type="primary" @click="usercheck.reload">
                                <SearchOutlined />搜索
                            </a-button>
                        </div>
                    </a-form>
                </div>

                <!-- <Table ref="DefineTable" column="userAwaitSystemColumn" query="queryApplyTenant">
                    <template #operation="row">
                        <a-popconfirm :title="`确认撤销邀请（${row.userName}）？`" @confirm="usercheck.revoke(row)">
                            <UndoOutlined />
                        </a-popconfirm>
                    </template>
    </Table> -->
            </template>
        </div>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch, nextTick } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { cloneDeep } from 'lodash'
import { orgApi } from '@/api'
import { Empty, Table, DictSelect, UnitSelect } from '@/components'
import SetUnit from './operation/setUnit.vue'
import SyncLDAP from './operation/syncLDAP.vue'
// import ApplyInviteTenantOperation from '../operations/ApplyInviteTenantOperation.vue'
// import EditUnitUserOperation from '../operations/EditUnitUserOperation.vue'

const UserForm = ref(null)
const UserTable = ref(null)
const DefineTable = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const unitStatus = computed(() => {
    switch (unitMenu.selected.unitStatus) {
        case 'T':
            return { text: '生效中', color: 'green' }
        case 'F':
            return { text: '已失效', color: 'red' }
    }
})
const isSA = ref(true) // computed(() => store.state.isSystem || store.state.isAdmin)
const unitMenu = reactive({
    loading: false,
    data: [],
    selected: {},
    expandedKeys: [],
    reload: async () => {
        unitMenu.loading = true
        unitMenu.data = []
        unitMenu.selected = {}
        unitMenu.expandedKeys = []
        const { code, data: { objList } = {} } = await orgApi.listUnit({
            topUnit: userInfo.value.topUnit,
            pageSize: 999,
        })
        if (code === 0 && objList.length) {
            unitMenu.data = objList
            unitMenu.select(unitMenu.data[0])
            unitMenu.expandedKeys = [unitMenu.data[0].unitCode]
        }
        unitMenu.loading = false
    },
    loadData: async parent => {
        const { topUnit, unitCode } = parent
        const { code, data } = await orgApi.listSubUnit({
            topUnit,
            parentUnitCodes: unitCode,
        })
        if (code === 0) {
            if (data) {
                data.forEach(v => v.unitCode = `${unitCode}-${v.unitCode}`) // 不应该这样拼
                unitMenu.setChildren(unitCode, data)
            } else {
                parent.isLeaf = true
            }
        }
    },
    setChildren: (pid, subData, parent = unitMenu.data) => {
        for (const item of parent) {
            if (pid === item.unitCode) {
                item.children = subData
            } else if (item.children && item.children.length) {
                unitMenu.setChildren(pid, subData, item.children)
            }
        }
    },
    select: async data => {
        unitMenu.selected = data
        await refreshRight()
    },
    remove: async ({ unitCode }) => {
        const { code } = await orgApi.removeUnit(unitCode)
        if (code === 0) {
            message.success('删除成功')
            await unitMenu.reload()
        }
    },
})
const unitUser = reactive({
    params: {
        unitCode: '',
        userName: '',
    },
    reload: async () => {
        unitUser.params.unitCode = unitMenu.selected.unitCode
        UserTable.value && await UserTable.value.reload({ ...unitUser.params }, null, { sort: 'userOrder' })
    },
    reset: async () => {
        UserForm.value.resetFields()
        await unitUser.reload()
    },
    remove: async ({ userUnitId }) => {
        const { code } = await orgApi.removeUserUnit(userUnitId)
        if (code === 0) {
            message.success('删除成功')
            await unitUser.reload()
        }
    },
})
const usercheck = reactive({
    params: {
        unitCode: '',
        userName: '',
        applyState_in: '1,2',
        applyType: '2'
    },
    reload: async () => {
        usercheck.params.unitCode = unitMenu.selected.unitCode
        DefineTable.value && await DefineTable.value.reload({ ...usercheck.params }, null, { sort: 'userOrder' })
    },
    revoke: async row => {
        // const {code, data} = await revokeApply({
        //     userCode: row.userCode,
        //     topUnit: userInfo.value.topUnit,
        // })
        // if (code === 0) {
        //     message.success(data.message)
        //     await usercheck.reload()
        // }
    },
})
const active = ref('1')
const changeTab = async () => {
    await nextTick()
    await refreshRight()
}
const refreshRight = async () => {
    switch (active.value) {
        case '2':
            await unitUser.reload()
            break;
        case '3':
            await usercheck.reload()
            break;
        default:
            break;
    }
}

watch(() => userInfo.value.topUnit, async () => {
    active.value = '1'
    await nextTick()
    await unitMenu.reload()
})
onMounted(unitMenu.reload)
</script>

<style scoped lang="less">
.panel_div {
    .title {
        text-align: right;
    }

    .left {
        flex: 3;
        display: flex;
        flex-direction: column;

        :deep(.ant-tree) {
            margin-top: 10px;
            overflow: auto;
            flex: auto;
            background: none;
        }

        :deep(.ant-tree-title) {
            display: flex;
            align-items: center;
            justify-content: space-between;

            &:hover {
                span.anticon {
                    display: block;
                }
            }

            span.anticon {
                font-size: 18px;
                display: none;
            }
        }
    }

    .right {
        flex: 7;
        display: flex;
        flex-direction: column;
        margin-left: 20px;
        overflow: hidden;
    }
}
</style>
