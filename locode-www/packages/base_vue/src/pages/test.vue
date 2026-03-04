<template>
    <div class="test-page">
        <LogicFlow
            ref="logicFlowRef"
            :data="graphData"
            @save="handleSave"
            @change="handleChange"
        />
    </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { LogicFlow } from '@/components'
import { message } from 'ant-design-vue'
import { getCache, setCache } from '@/utils'

const logicFlowRef = ref(null)
const graphData = ref(getCache('logicFlowData'))

// 处理保存
const handleSave = (data) => {
    console.log('保存的数据:', data)
    setCache('logicFlowData', data)
    message.success('数据已保存到本地存储')
}

// 处理变化
const handleChange = (data) => {
    setCache('logicFlowData', data)
}

// 加载数据
onMounted(() => {
    const savedData = getCache('logicFlowData')
    if (savedData) {
        graphData.value = savedData
        message.info('已加载上次保存的数据')
    }
})
</script>

<style scoped lang="less">
.test-page {
    width: 100%;
    height: 100vh;
    display: flex;
    flex-direction: column;
}
</style>