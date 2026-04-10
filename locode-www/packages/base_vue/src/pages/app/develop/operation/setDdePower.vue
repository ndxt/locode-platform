<template>
  <Modal :title="`设置（${row?.optName || ''}）权限角色`" :width="1100" :after="after" :submit="submit" :close="close">
    <template #icon>
      <a-tooltip title="权限角色">
        <SafetyCertificateOutlined class="orange" />
      </a-tooltip>
    </template>
    <div class="container">
      <div class="left">
        <div class="header">角色信息</div>
        <a-tree blockNode checkable :treeData="roleTree.data" v-model:checkedKeys="roleTree.checkedKeys"
          v-model:selectedKeys="roleTree.selectedKeys" @select="roleTree.select" @check="roleTree.check" />
      </div>
      <div class="right">
        <div class="header">数据范围权限</div>
        <Table column="developDdePowerColumn" :data="powerScopes.tableData" :selection="powerScopes.selection" />
      </div>
    </div>
  </Modal>
</template>

<script setup>
import { reactive, computed, watch } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { Modal, Table } from '@/components'
import { powerApi, ddeApi } from '@/api'

const props = defineProps({
  row: { type: Object, default: () => ({}) },
})
const emits = defineEmits(['ok'])
const store = useStore()
const roleTree = reactive({
  data: [],
  checkedKeys: [],
  selectedKeys: [],
  roleMap: {},
  powerMap: {},
  dirtyRoleCodes: new Set(),
  init: async () => {
    const { applicationId, optApiId } = props.row
    const topUnit = props.row.topUnit || store.getters.userInfo?.topUnit
    if (!applicationId || !optApiId || !topUnit) return
    const [{ code: roleCode, data: roles = [] }, { code: powerCode, data: powers = [] }] = await Promise.all([
      powerApi.listAppRole({ applicationId, topUnit }),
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
    roleTree.roleMap = roleMap
    roleTree.powerMap = powerMap
    roleTree.data = roles.map(v => ({
      key: v.roleCode,
      title: v.roleName,
      isLeaf: true,
    }))
    roleTree.checkedKeys = Object.keys(powerMap)
    roleTree.selectedKeys = roleTree.checkedKeys.length ? [roleTree.checkedKeys[0]] : (roles[0] ? [roles[0].roleCode] : [])
    roleTree.dirtyRoleCodes.clear()
  },
  select: keys => {
    roleTree.selectedKeys = keys
  },
  check: async (keys, { node, checked }) => {
    const roleCode = node?.key
    if (!roleCode) return
    const checkedKeys = Array.isArray(keys) ? keys : (keys?.checked || [])
    if (checked) {
      roleTree.powerMap[roleCode] = roleTree.powerMap[roleCode] || {
        roleCode,
        optApiId: props.row.optApiId,
        optScopeCodes: '',
      }
      roleTree.dirtyRoleCodes.add(roleCode)
    } else {
      const { code } = await powerApi.removeRolePower(roleCode, props.row.optApiId)
      if (code === 0) {
        delete roleTree.powerMap[roleCode]
        roleTree.dirtyRoleCodes.delete(roleCode)
      }
    }
    roleTree.checkedKeys = checkedKeys
    if (!roleTree.selectedKeys.length) {
      roleTree.selectedKeys = roleTree.data.length ? [roleTree.data[0].key] : []
    }
    powerScopes.updateByRole(selectedRoleCode.value)
  },
})

const powerScopes = reactive({
  list: [],
  selectedScopeCodes: [],
  init: async () => {
    const { moduleId } = props.row
    if (!moduleId) {
      powerScopes.list = []
      return
    }
    const { code, data = [] } = await ddeApi.listScope(moduleId)
    if (code === 0) {
      powerScopes.list = data
    }
  },
  updateByRole: roleCode => {
    const rolePower = roleTree.powerMap[roleCode] || {}
    powerScopes.selectedScopeCodes = (rolePower.optScopeCodes || '')
      .split(',')
      .map(m => m.trim())
      .filter(Boolean)
  },
  setBySelectedRows: rows => {
    const roleCode = selectedRoleCode.value
    if (!roleCode || !roleTree.checkedKeys.includes(roleCode)) return
    const rolePower = roleTree.powerMap[roleCode] || {
      roleCode,
      optApiId: props.row.optApiId,
      optScopeCodes: '',
    }
    rolePower.optScopeCodes = rows.map(v => v.optScopeCode).join(',')
    roleTree.powerMap[roleCode] = rolePower
    roleTree.dirtyRoleCodes.add(roleCode)
  },
  selection: computed(() => ({
    type: 'checkbox',
    selectedRowKeys: powerScopes.selectedScopeCodes,
    getCheckboxProps: () => ({
      disabled: !isSelectedRoleChecked.value,
    }),
    onChange: (_, rows) => powerScopes.setBySelectedRows(rows),
  })),
  tableData: computed(() => {
    return powerScopes.list.map(v => ({
      ...v,
      key: v.optScopeCode,
    }))
  }),
})

const selectedRoleCode = computed(() => roleTree.selectedKeys[0] || '')
const isSelectedRoleChecked = computed(() => roleTree.checkedKeys.includes(selectedRoleCode.value))

const after = async read => {
  await Promise.all([
    roleTree.init(),
    powerScopes.init(),
  ])
  powerScopes.updateByRole(selectedRoleCode.value)
  read()
}

const submit = async () => {
  if (!props.row.optApiId) return true
  const dirtyRoleCodes = [...roleTree.dirtyRoleCodes]
  for (const roleCode of dirtyRoleCodes) {
    if (!roleTree.checkedKeys.includes(roleCode)) continue
    const data = roleTree.powerMap[roleCode] || {
      roleCode,
      optApiId: props.row.optApiId,
      optScopeCodes: '',
    }
    const { code } = await powerApi.addRolePower(data)
    if (code !== 0) return false
  }
  if (dirtyRoleCodes.length) {
    message.success('设置成功')
    emits('ok')
  }
  return true
}

const close = () => {
  roleTree.data = []
  roleTree.checkedKeys = []
  roleTree.selectedKeys = []
  roleTree.roleMap = {}
  roleTree.powerMap = {}
  roleTree.dirtyRoleCodes.clear()
  powerScopes.list = []
  powerScopes.selectedScopeCodes = []
}

watch(() => selectedRoleCode.value, value => {
  powerScopes.updateByRole(value)
})
</script>

<style scoped lang="less">
.container {
  height: 520px;
  display: flex;
  gap: 16px;

  .header {
    font-size: 16px;
    margin-bottom: 12px;
    font-weight: 600;
  }

  .left {
    width: 300px;
    border-right: 1px solid #f0f0f0;
    padding-right: 16px;
    overflow: auto;
  }

  .right {
    flex: 1;
    overflow: hidden;
    display: flex;
    flex-direction: column;

    :deep(.ant-table-wrapper) {
      flex: 1;
    }
  }
}
</style>
