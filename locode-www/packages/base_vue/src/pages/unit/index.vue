<template>
    <div class="panel unit_panel">
        <div class="left">
            <div class="search">
                <a-input-search allowClear v-model:value="unitMenu.unitName" placeholder="请输入机构名称"
                    @search="unitMenu.reload" />
                <!-- <AddUnitOperation v-if="isSA && Object.keys(unitMenu.selected).length > 0" :unit="unitMenu.selected"
          @ok="unitMenu.reload" /> -->
            </div>

            <a-spin v-if="unitMenu.loading" />
            <template v-else>
                <a-tree v-if="unitMenu.data.length > 0" blockNode class="unit-ant-tree"
                    v-model:expandedKeys="unitMenu.expandedKeys" :selectedKeys="[unitMenu.selected.unitCode]"
                    :fieldNames="unitMenu.fieldNames" :treeData="unitMenu.data"
                    @select="(key, { node }) => unitMenu.select(node.dataRef)">
                    <template #title="node">
                        <div class="node">
                            <label>{{ node.unitName }}</label>
                            <a-popconfirm v-if="!node.children || node.children.length === 0"
                                :title="`确认删除机构（${node.unitName}） ？`" @confirm="unitMenu.remove(node)">
                                <DeleteOutlined v-if="isSA" />
                            </a-popconfirm>
                        </div>
                    </template>
                </a-tree>
                <Empty v-else />
            </template>
        </div>

        <div class="right">
            <a-tabs v-model:activeKey="active" size="small" @change="changeTab">
                <a-tab-pane key="1" tab="机构信息" />
                <a-tab-pane key="2" tab="机构人员" />
                <a-tab-pane v-if="isSA" key="3" tab="待用户确认" />
                <template #rightExtra>
                    <!-- <SyncLDAPOperation v-if="isSA" /> -->
                </template>
            </a-tabs>

            <template v-if="active === '1'">
                <div v-if="Object.keys(unitMenu.selected).length > 0" class="info">
                    <a-spin :spinning="unitInfo.loading">
                        <div class="tit">
                            <label>基本信息</label>
                            <template v-if="isSA">
                                <a-button v-if="unitInfo.disabled" type="primary" class="edit"
                                    @click="unitInfo.disabled = false">
                                    <EditOutlined />编辑
                                </a-button>
                                <template v-else>
                                    <a-button @click="unitInfo.cancel">取消</a-button>
                                    <a-button type="primary" @click="unitInfo.save"
                                        style="margin-left: 10px;">保存</a-button>
                                </template>
                            </template>
                        </div>
                        <a-form ref="UnitForm" :model="unitInfo.info" :rules="unitInfo.rule">
                            <a-form-item label="编号" name="unitCode">
                                <a-input v-model:value="unitInfo.info.unitCode" disabled />
                            </a-form-item>
                            <a-form-item label="上级机构" name="parentUnit">
                                <UnitSelect v-model="unitInfo.info.parentUnit" :disabled="unitInfo.disabled" />
                            </a-form-item>
                            <a-form-item label="名称" name="unitName">
                                <a-input v-model:value="unitInfo.info.unitName" :disabled="unitInfo.disabled" />
                            </a-form-item>
                            <a-form-item label="简称" name="unitShortName">
                                <a-input v-model:value="unitInfo.info.unitShortName" :disabled="unitInfo.disabled" />
                            </a-form-item>
                            <a-form-item label="编码" name="unitWord">
                                <a-input v-model:value="unitInfo.info.depNo" :disabled="unitInfo.disabled" />
                                <!-- <a-input v-model:value="unitInfo.info.unitWord" :disabled="unitInfo.disabled"/> -->
                            </a-form-item>
                            <a-form-item label="排序" name="unitOrder">
                                <a-input-number v-model:value="unitInfo.info.unitOrder" :disabled="unitInfo.disabled" />
                            </a-form-item>
                            <a-form-item label="类别" name="unitType">
                                <DictSelect v-model="unitInfo.info.unitType" :attrs="{ disabled: unitInfo.disabled }"
                                    catalogCode="DT" />
                            </a-form-item>
                            <a-form-item label="标签" name="unitTag">
                                <a-select v-model:value="unitInfo.info.unitTag" mode="tags" :options="unitInfo.options"
                                    :disabled="unitInfo.disabled" />
                            </a-form-item>
                            <a-form-item label="是否在用" name="isValid">
                                <a-switch v-model:checked="unitInfo.info.isValid" checkedValue="T" unCheckedValue="F"
                                    :disabled="unitInfo.disabled" />
                            </a-form-item>
                            <a-form-item label="描述" name="unitDesc" style="flex: 0 0 100%;">
                                <a-textarea v-model:value="unitInfo.info.unitDesc" :disabled="unitInfo.disabled"
                                    :autoSize="{ minRows: 7, maxRows: 7 }" />
                            </a-form-item>
                        </a-form>
                    </a-spin>
                </div>
                <Empty v-else />
            </template>

            <template v-else-if="active === '2'">
                <div class="search">
                    <a-form ref="UserForm" :model="unitUser.params">
                        <a-form-item label="用户名" name="userName">
                            <a-input allowClear v-model:value="unitUser.params.userName" placeholder="请输入用户名"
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
                            <a-input allowClear v-model:value="usercheck.params.userName" placeholder="请输入用户名"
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
import { orgApi } from '@/api'
import { Empty, Table, DictSelect, UnitSelect } from '@/components'
// import SyncLDAPOperation from '../operations/SyncLDAPOperation.vue'
// import AddUnitOperation from '../operations/AddUnitOperation.vue'
// import ApplyInviteTenantOperation from '../operations/ApplyInviteTenantOperation.vue'
// import EditUnitUserOperation from '../operations/EditUnitUserOperation.vue'

const UnitForm = ref(null)
const UserForm = ref(null)
const UserTable = ref(null)
const DefineTable = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const unitMenu = reactive({
    loading: false,
    unitName: '',
    data: [],
    selected: {},
    expandedKeys: [],
    fieldNames: {
        key: 'unitCode',
        title: 'unitName',
    },
    reload: async () => {
        if (!userInfo.value || !userInfo.value.topUnit) return false
        unitMenu.loading = true
        unitMenu.data = []
        unitMenu.selected = {}
        unitMenu.expandedKeys = []
        unitInfo.disabled = true
        const res = await orgApi.listUnit({ topUnit: userInfo.value.topUnit })
        unitMenu.data = unitMenu.buildUnit(res.data.data, unitMenu.unitName)
        unitMenu.loading = false
        if (unitMenu.data.length) {
            unitMenu.selected = unitMenu.data[0]
            unitMenu.expandedKeys = unitMenu.data.map(m => m.unitCode)
            unitInfo.info = Object.assign({}, unitMenu.selected)
            await refreshRight()
        }
    },
    select: async data => {
        unitMenu.selected = data
        unitInfo.disabled = true
        unitInfo.info = Object.assign({}, unitMenu.selected)
        UnitForm.value && await UnitForm.value.clearValidate()
        await refreshRight()
    },
    buildUnit: (data, name = '') => {
        if (!data) return []
        const temp = {}
        const tree = []
        name = name.replace(/\s/g, '')
        if (name) {
            return data.filter(d => d.unitName.indexOf(name) !== -1)
        }
        data.forEach(v => {
            if (v.isValid === 'F') {
                v.style = { color: '#ccc' }
            }
            temp[v.unitCode] = v
        })
        for (const key in temp) {
            if (temp[key].parentUnit && temp[key].parentUnit != 0) {
                temp[temp[key].parentUnit]?.children.push(temp[key])
            } else {
                tree.push(temp[key])
            }
        }
        return tree
    },
    remove: async data => {
        const res = await orgApi.removeUnit(data.unitCode)
        res.data.code === 0 && message.success('删除成功')
        await unitMenu.reload()
    },
})
const unitInfo = reactive({
    loading: false,
    disabled: true,
    options: [],
    info: {},
    rule: {
        unitName: [{ required: true, message: '请输入名称' }],
    },
    save: async () => {
        try {
            await UnitForm.value.validate()
            unitInfo.loading = true
            const value = Object.assign({}, unitInfo.info)
            const tag = value.unitTag
            if (tag && tag.length && tag instanceof Array) {
                value.unitTag = tag.join(',')
            } else {
                value.unitTag = ''
            }
            const res = await orgApi.setUnit(value)
            res.data.code === 0 && message.success('保存成功')
            unitInfo.loading = false
            await unitMenu.reload()
        } catch (e) {
            message.error('请检查表单项')
            console.error(e)
        }
    },
    cancel: async () => {
        unitInfo.disabled = true
        unitInfo.info = Object.assign({}, unitMenu.selected)
        UnitForm.value && await UnitForm.value.clearValidate()
        handleShowTag()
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
    remove: async data => {
        const res = await orgApi.removeUserUnit(data.userUnitId)
        res.data.code === 0 && message.success('删除成功')
        await unitUser.reload()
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
        // const res = await revokeApply({
        //     userCode: row.userCode,
        //     topUnit: userInfo.value.topUnit,
        // })
        // res.data.code === 0 && message.success(res.data.message)
        await usercheck.reload()
    },
})
const active = ref('1')
const changeTab = async () => {
    await nextTick()
    await refreshRight()
}
const refreshRight = async () => {
    switch (active.value) {
        case '1':
            handleShowTag()
            break;
        case '2':
            await unitUser.reload()
            break;
        case '3':
            await usercheck.reload()
            break;

        default:
            break;
    }
    // active.value === '1' ? handleShowTag() : await unitUser.reload()
}
const handleShowTag = () => {
    const tag = unitInfo.info.unitTag
    if (tag) {
        if (typeof tag === 'string') {
            const t = tag.split(',')
            unitInfo.options = t.map(m => {
                return {
                    value: m,
                    label: m,
                }
            })
            unitInfo.info.unitTag = t
        }
    } else {
        unitInfo.info.unitTag = undefined
    }
}

watch(() => userInfo.value.topUnit, async () => {
    active.value = '1'
    await nextTick()
    await unitMenu.reload()
})
onMounted(unitMenu.reload)
</script>

<style lang="less">
.unit_panel {
    .left .unit-ant-tree {
        margin-top: 15px;
        overflow: auto;
    }

    .right .info .ant-form .ant-form-item-label {
        width: 75px;
    }
}
</style>
<style scoped lang="less">
.panel {
    margin: 20px;
    display: flex;
    flex: auto;
    overflow: hidden;

    .left {
        flex: 0 0 30%;
        display: flex;
        flex-direction: column;
        padding-right: 15px;

        .node {
            display: flex;
            align-items: center;

            &:hover {
                span.anticon {
                    display: block;
                }
            }

            label {
                flex: auto;
                cursor: pointer;
            }

            span.anticon {
                font-size: 18px;
                display: none;
            }
        }
    }

    .right {
        flex: 0 0 70%;
        display: flex;
        flex-direction: column;
        padding-left: 15px;
        overflow: hidden;

        .info {
            flex: auto;
            overflow: auto;

            .ant-form {
                display: flex;
                flex-wrap: wrap;

                .ant-form-item {
                    flex: 0 0 50%;
                    padding-left: 30px;
                    margin-bottom: 15px;
                }
            }
        }
    }
}
</style>
