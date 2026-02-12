<template>
    <Form layout="inline" :items="settingItems.reloadRoleItem" :data="params" @finish="reload"
        style="margin-bottom: 10px">
        <template #operation>
            <SetRole :app="appInfo" @ok="reload" />
        </template>
    </Form>
    <Table ref="TableRef" column="settingRoleColumn" :data="list">
        <template #operation="row">
            <SetRole :app="appInfo" :row="row" @ok="reload" />
            <a-popconfirm :title="`删除角色（${row.roleName}）？`" @confirm="remove(row)">
                <UnlockOutlined class="red" />
            </a-popconfirm>
        </template>
    </Table>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { powerApi } from '@/api'
import { getCache } from '@/utils'
import { Form, Table } from '@/components'
import { settingItems } from '../form_items'
import SetRole from '../../role/operation/setRole.vue'

const emits = defineEmits(['ok'])
const TableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const params = reactive({})
const list = ref([])
const reload = async () => {
    const { code, data } = await powerApi.listAppRole({
        topUnit: userInfo.topUnit,
        applicationId: appInfo.value.applicationId,
        '(like)roleName_lk': params.roleName,
    })
    if (code === 0 && data && data.length) {
        list.value = data
        TableRef.value.reload()
    }
}
const remove = async ({ roleCode }) => {
    const { code } = await powerApi.removeRole(roleCode)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

onMounted(reload)
</script>

<style scoped lang="less"></style>
