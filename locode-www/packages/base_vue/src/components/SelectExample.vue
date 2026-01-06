<template>
  <div class="select-example">
    <h2>BaseSelect 组件使用示例</h2>
    
    <!-- 基本用法 -->
    <div class="example-section">
      <h3>1. 基本单选</h3>
      <BaseSelect
        v-model="basicSelect"
        :options="cityOptions"
        placeholder="请选择城市"
        @change="handleBasicChange"
      />
      <p>选中值：{{ basicSelect }}</p>
    </div>

    <!-- 多选 -->
    <div class="example-section">
      <h3>2. 多选</h3>
      <BaseSelect
        v-model="multipleSelect"
        :options="cityOptions"
        :multiple="true"
        placeholder="请选择多个城市"
        @change="handleMultipleChange"
      />
      <p>选中值：{{ multipleSelect }}</p>
    </div>

    <!-- 自定义字段映射 -->
    <div class="example-section">
      <h3>3. 自定义字段映射</h3>
      <BaseSelect
        v-model="customFieldSelect"
        :options="customOptions"
        option-label="name"
        option-value="id"
        option-key="key"
        placeholder="请选择用户"
        @change="handleCustomChange"
      />
      <p>选中值：{{ customFieldSelect }}</p>
    </div>

    <!-- 禁用和加载状态 -->
    <div class="example-section">
      <h3>4. 禁用和加载状态</h3>
      <BaseSelect
        v-model="disabledSelect"
        :options="cityOptions"
        :disabled="isDisabled"
        :loading="isLoading"
        placeholder="请选择城市"
        @change="handleDisabledChange"
      />
      <button @click="toggleDisabled">切换禁用状态</button>
      <button @click="toggleLoading">切换加载状态</button>
    </div>

    <!-- 可清空 -->
    <div class="example-section">
      <h3>5. 可清空选择</h3>
      <BaseSelect
        v-model="clearableSelect"
        :options="cityOptions"
        :allow-clear="true"
        placeholder="请选择城市（可清空）"
      />
      <p>选中值：{{ clearableSelect }}</p>
    </div>

    <!-- 插槽自定义选项 -->
    <div class="example-section">
      <h3>6. 自定义选项内容</h3>
      <BaseSelect
        v-model="slotSelect"
        :options="userOptions"
        placeholder="请选择用户"
      >
        <template #option="{ option }">
          <div class="custom-option">
            <span class="user-name">{{ option.name }}</span>
            <span class="user-email">{{ option.email }}</span>
          </div>
        </template>
      </BaseSelect>
      <p>选中值：{{ slotSelect }}</p>
    </div>

    <!-- 远程搜索示例 -->
    <div class="example-section">
      <h3>7. 模拟远程搜索</h3>
      <BaseSelect
        v-model="searchSelect"
        :options="filteredOptions"
        :loading="searching"
        placeholder="搜索城市（输入进行过滤）"
        show-search
        @search="handleSearch"
      />
      <p>选中值：{{ searchSelect }}</p>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import BaseSelect from '@/components/BaseSelect.vue'

// 响应式数据
const basicSelect = ref(null)
const multipleSelect = ref([])
const customFieldSelect = ref(null)
const disabledSelect = ref('beijing')
const clearableSelect = ref(null)
const slotSelect = ref(null)
const searchSelect = ref(null)

// 状态
const isDisabled = ref(false)
const isLoading = ref(false)
const searching = ref(false)

// 基础选项数据
const cityOptions = ref([
  { key: '1', label: '北京', value: 'beijing' },
  { key: '2', label: '上海', value: 'shanghai' },
  { key: '3', label: '广州', value: 'guangzhou' },
  { key: '4', label: '深圳', value: 'shenzhen' },
  { key: '5', label: '杭州', value: 'hangzhou' }
])

// 自定义字段选项
const customOptions = ref([
  { key: 'u1', name: '张三', id: 101, email: 'zhangsan@example.com' },
  { key: 'u2', name: '李四', id: 102, email: 'lisi@example.com' },
  { key: 'u3', name: '王五', id: 103, email: 'wangwu@example.com' }
])

// 用户选项（用于插槽示例）
const userOptions = ref([
  { key: 'u1', name: '张三', email: 'zhangsan@example.com' },
  { key: 'u2', name: '李四', email: 'lisi@example.com' },
  { key: 'u3', name: '王五', email: 'wangwu@example.com' }
])

// 搜索相关
const searchKeyword = ref('')
const filteredOptions = computed(() => {
  if (!searchKeyword.value) return cityOptions.value
  return cityOptions.value.filter(option => 
    option.label.includes(searchKeyword.value)
  )
})

// 方法
const handleBasicChange = (value, option) => {
  console.log('基本选择变化:', value, option)
}

const handleMultipleChange = (value, option) => {
  console.log('多选变化:', value, option)
}

const handleCustomChange = (value, option) => {
  console.log('自定义字段选择变化:', value, option)
}

const handleDisabledChange = (value, option) => {
  console.log('禁用状态选择变化:', value, option)
}

const handleSearch = async (keyword) => {
  searchKeyword.value = keyword
  searching.value = true
  
  // 模拟异步搜索
  setTimeout(() => {
    searching.value = false
  }, 500)
}

const toggleDisabled = () => {
  isDisabled.value = !isDisabled.value
}

const toggleLoading = () => {
  isLoading.value = !isLoading.value
  if (!isLoading.value) {
    setTimeout(() => {
      isLoading.value = false
    }, 2000)
  }
}
</script>

<style scoped>
.select-example {
  padding: 20px;
}

.example-section {
  margin-bottom: 30px;
  padding: 20px;
  border: 1px solid #f0f0f0;
  border-radius: 6px;
}

.example-section h3 {
  margin-bottom: 15px;
  color: #1890ff;
}

.custom-option {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.user-name {
  font-weight: bold;
}

.user-email {
  color: #666;
  font-size: 12px;
}

button {
  margin-right: 10px;
  padding: 5px 15px;
  border: 1px solid #d9d9d9;
  border-radius: 4px;
  background: white;
  cursor: pointer;
}

button:hover {
  border-color: #1890ff;
  color: #1890ff;
}
</style>