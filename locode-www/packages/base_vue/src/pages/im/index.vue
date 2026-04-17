<template>
  <div class="im-page">
    <a-card title="即时通讯测试页" :bordered="false">
      <a-space direction="vertical" size="middle" style="width: 100%">
        <a-space>
          <a-tag :color="connected ? 'green' : 'red'">
            {{ connected ? '已连接' : '未连接' }}
          </a-tag>
          <a-button @click="handleReconnect">重连</a-button>
        </a-space>

        <a-radio-group v-model:value="targetType">
          <a-radio-button value="private">私聊</a-radio-button>
          <a-radio-button value="group">群聊</a-radio-button>
        </a-radio-group>

        <a-input
          v-if="targetType === 'private'"
          v-model:value="receiver"
          placeholder="接收人 userCode"
        />
        <a-input v-else v-model:value="groupId" placeholder="群组 groupId" />

        <a-textarea
          v-model:value="content"
          :rows="4"
          placeholder="消息内容"
          show-count
          :maxlength="1000"
        />

        <a-space>
          <a-button type="primary" @click="handleSend">发送</a-button>
          <a-button @click="handleMarkRead">发送已读回执</a-button>
          <a-button danger @click="handleClear">清空消息</a-button>
        </a-space>
      </a-space>
    </a-card>

    <a-card title="消息列表" style="margin-top: 16px" :bordered="false">
      <a-list :data-source="messageList" size="small">
        <template #renderItem="{ item }">
          <a-list-item>
            <a-space direction="vertical" size="small" style="width: 100%">
              <a-space>
                <a-tag>{{ item.type }}</a-tag>
                <span>{{ item.time }}</span>
              </a-space>
              <a-typography-paragraph :ellipsis="{ rows: 2 }">
                {{ item.text }}
              </a-typography-paragraph>
            </a-space>
          </a-list-item>
        </template>
      </a-list>
    </a-card>
  </div>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { getImClient, initImClient } from '@/im'

const connected = ref(false)
const targetType = ref('private')
const receiver = ref('')
const groupId = ref('')
const content = ref('')
const messageList = ref([])
let removeListener = null
let client = null

function updateConnected() {
  connected.value = !!client?.stompClient?.connected
}

function attachConnectionHandlers(imClient) {
  if (!imClient) return
  imClient.onConnected = () => {
    connected.value = true
  }
  imClient.onDisconnected = () => {
    connected.value = false
  }
}

function appendMessage(type, payload = {}) {
  messageList.value.unshift({
    type,
    time: dayjs().format('YYYY-MM-DD HH:mm:ss'),
    text: JSON.stringify(payload),
  })
}

function handleReconnect() {
  client = getImClient() || initImClient()
  attachConnectionHandlers(client)
  connected.value = false
  client.connect()
  message.success('已触发重连')
}

function handleSend() {
  const client = getImClient()
  if (!client) {
    message.error('IM 客户端未初始化')
    return
  }
  let ok = false
  if (targetType.value === 'private') {
    ok = client.sendPrivateMessage({
      receiver: receiver.value.trim(),
      content: content.value.trim(),
    })
  } else {
    ok = client.sendGroupMessage({
      groupId: groupId.value.trim(),
      content: content.value.trim(),
    })
  }
  if (!ok) {
    message.warning('发送失败，请检查连接状态和参数')
    return
  }
  content.value = ''
}

function handleMarkRead() {
  const client = getImClient()
  if (!client) {
    message.error('IM 客户端未初始化')
    return
  }
  const ok = client.markAsRead({
    sender: receiver.value.trim(),
    groupId: groupId.value.trim(),
  })
  if (ok) {
    message.success('已发送已读回执')
  } else {
    message.warning('发送已读回执失败')
  }
}

function handleClear() {
  messageList.value = []
}

onMounted(() => {
  client = getImClient() || initImClient()
  attachConnectionHandlers(client)
  updateConnected()
  const listener = (event) => {
    updateConnected()
    appendMessage(event.type, event.payload)
  }
  removeListener = client.addMessageListener(listener)
})

onUnmounted(() => {
  if (removeListener) {
    removeListener()
  }
})
</script>

<style scoped>
.im-page {
  padding: 16px;
}
</style>

