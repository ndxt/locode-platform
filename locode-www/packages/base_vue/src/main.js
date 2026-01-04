import { createApp } from 'vue'
import Antd from 'ant-design-vue'
import Emitter from 'tiny-emitter'
import router from '@/router'
import store from '@/store'
import App from '@/App.vue'
import * as Icons from '@ant-design/icons-vue'
import '@/api/core'

const app = createApp(App)
app.config.globalProperties.emitter = new Emitter()
app.use(Antd).use(router).use(store)
Object.keys(Icons).forEach(key => {
    key.indexOf('Outlined') !== -1 && app.component(key, Icons[key])
})
app.mount('#app')