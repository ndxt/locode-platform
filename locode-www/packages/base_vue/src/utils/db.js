import store from '@/store'

const getConfig = () => store.state.config.DB

let dbInstance = null

function openDB() {
    if (dbInstance) return Promise.resolve(dbInstance)
    const { name: _name, version: _version, store: _store } = getConfig()
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(_name, _version)
        request.onupgradeneeded = (e) => {
            const db = e.target.result
            if (!db.objectStoreNames.contains(_store)) {
                db.createObjectStore(_store, { keyPath: 'key' })
            }
        }
        request.onsuccess = (e) => {
            dbInstance = e.target.result
            dbInstance.onclose = () => { dbInstance = null }
            resolve(dbInstance)
        }
        request.onerror = (e) => reject(e.target.error)
    })
}

async function getStore(mode = 'readonly') {
    const { store: _store } = getConfig()
    return openDB().then(db => db.transaction(_store, mode).objectStore(_store))
}

function promisify(request) {
    return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
    })
}

/**
 * 获取数据
 * @param {string} key
 * @returns {Promise<any>}
 */
export async function getDB(key) {
    const store = await getStore()
    const row = await promisify(store.get(key))
    return row?.value
}

/**
 * 设置数据（覆盖写入）
 * @param {string} key
 * @param {any} value
 */
export async function setDB(key, value) {
    const store = await getStore('readwrite')
    await promisify(store.put({ key, value }))
}

/**
 * 删除数据
 * @param {string} key
 */
export async function delDB(key) {
    const store = await getStore('readwrite')
    await promisify(store.delete(key))
}

/**
 * 获取所有 key
 * @returns {Promise<string[]>}
 */
export async function keysDB() {
    const store = await getStore()
    return promisify(store.getAllKeys())
}

/**
 * 清空所有数据
 */
export async function clearDB() {
    const store = await getStore('readwrite')
    await promisify(store.clear())
}
