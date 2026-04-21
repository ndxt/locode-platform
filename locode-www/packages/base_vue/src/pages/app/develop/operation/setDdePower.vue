<template>
  <Modal :title="`设置（${row?.optName || ''}）权限角色`" :width="1000" :after="after" :footer="null" :close="close"
    :bodyStyle="{ display: 'flex', maxHeight: '600px' }">
    <template #icon>
      <a-tooltip title="权限角色">
        <SafetyCertificateOutlined class="orange" />
      </a-tooltip>
    </template>
    <div class="panel_div">
      <div class="left">
        <a-tree blockNode checkable :treeData="roleMenu.data" v-model:checkedKeys="roleMenu.checkedKeys"
          v-model:selectedKeys="roleMenu.selectedKeys" @select="roleMenu.select" @check="roleMenu.check" />
      </div>
      <div class="right">
        <div class="title">数据范围权限
          <SetDdeScope @ok="powerScopes.reload" />
        </div>
        <Table column="developDdePowerColumn" :data="powerScopes.tableData">
          <template #operation="row">
            <SetDdeScope :row="row" @ok="powerScopes.reload" />
            <a-popconfirm :title="`删除（${row.scopeName}）？`" placement="topRight" @confirm="powerScopes.remove(row)">
              <DeleteOutlined class="red" />
            </a-popconfirm>
          </template>
        </Table>
      </div>
    </div>
  </Modal>
</template>

<script setup>
import { reactive, computed } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { Modal, Table } from '@/components'
import { powerApi, ddeScopeApi } from '@/api'
import SetDdeScope from './setDdeScope.vue'

const props = defineProps({
  row: { type: Object, default: () => ({}) },
})
const emits = defineEmits(['ok'])
const route = useRoute()
const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const moduleId = computed(() => route.query.moduleId || '')
const after = async read => {
  await Promise.all([
    roleMenu.reload(),
    powerScopes.reload(),
  ])
  read()
}
const roleMenu = reactive({
  data: [],
  checkedKeys: [],
  selectedKeys: [],
  roleMap: {},
  powerMap: {},
  reload: async () => {
    const { row: { topUnit, optApiId } } = props
    const [{ code: roleCode, data: roles = [] }, { code: powerCode, data: powers = [] }] = await Promise.all([
      powerApi.listRole({ topUnit: topUnit || userInfo.value.topUnit }),
      powerApi.listApiPower({ optApiId }),
    ])
    if (roleCode !== 0 || powerCode !== 0) return
    const roleMap = {}
    roles.forEach(v => {
      roleMap[v.roleCode] = v
    })
    const powerMap = {}
    powers.forEach(v => {
      powerMap[v.roleCode] = {
        roleCode: v.roleCode,
        optApiId: props.row.optApiId,
        optScopeCodes: v.optScopeCodes || '',
      }
    })
    roleMenu.roleMap = roleMap
    roleMenu.powerMap = powerMap
    roleMenu.data = roles.map(v => ({
      key: v.roleCode,
      title: v.roleName,
      isLeaf: true,
    }))
    roleMenu.checkedKeys = Object.keys(powerMap)
    roleMenu.selectedKeys = roleMenu.checkedKeys.length ? [roleMenu.checkedKeys[0]] : (roles[0] ? [roles[0].roleCode] : [])
  },
  select: keys => {
    roleMenu.selectedKeys = keys
  },
  check: async (keys, { checked, node }) => {
    const roleCode = node?.key
    if (!roleCode) return
    const previousCheckedKeys = [...roleMenu.checkedKeys]
    const checkedKeys = Array.isArray(keys) ? keys : (keys?.checked || [])
    let success = false
    try {
      if (checked) {
        const data = roleMenu.powerMap[roleCode] || {
          topUnit: userInfo.value.topUnit,
          roleCode,
          optApiId: props.row.optApiId,
          optScopeCodes: '',
        }
        const { code } = await powerApi.addRolePower(data)
        if (code === 0) {
          roleMenu.powerMap[roleCode] = data
          success = true
        }
      } else {
        const { code } = await powerApi.removeRolePower(roleCode, props.row.optApiId)
        if (code === 0) {
          delete roleMenu.powerMap[roleCode]
          success = true
        }
      }
    } catch (_) {
      success = false
    }
    if (success) {
      roleMenu.checkedKeys = checkedKeys
      message.success('设置成功')
    } else {
      roleMenu.checkedKeys = previousCheckedKeys
    }
    if (!roleMenu.selectedKeys.length) {
      roleMenu.selectedKeys = roleMenu.data.length ? [roleMenu.data[0].key] : []
    }
  },
})
const powerScopes = reactive({
  list: [],
  reload: async () => {
    const { code, data = [] } = await ddeScopeApi.list(moduleId.value)
    if (code === 0) {
      powerScopes.list = data
    }
  },
  remove: async ({ optScopeCode }) => {
    if (!optScopeCode) return
    const { code } = await ddeScopeApi.remove(optScopeCode)
    if (code === 0) {
      message.success('删除成功')
      await powerScopes.reload()
    }
  },
  tableData: computed(() => {
    return powerScopes.list.map(v => ({
      ...v,
      key: v.optScopeCode,
    }))
  }),
})
const close = () => {
  roleMenu.data = []
  roleMenu.checkedKeys = []
  roleMenu.selectedKeys = []
  roleMenu.roleMap = {}
  roleMenu.powerMap = {}
  powerScopes.list = []
}
</script>

<style scoped lang="less">
.panel_div {
  flex: auto;
  display: flex;
  overflow: hidden;

  .title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 5px;
  }

  .left {
    width: 270px;
    flex: none;
    padding-right: 10px;
    overflow: hidden auto;
  }

  .right {
    flex: auto;
    display: flex;
    flex-direction: column;
    padding-left: 10px;
    overflow: hidden auto;
  }
}
</style>
