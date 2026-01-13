import crypto from 'crypto-js'
import qs from 'qs'
import { encode, decode } from 'js-base64'
import { authApi } from '@/api'

export { default as checkRule } from './rules'

export function getCache(name) {
    const cache = localStorage.getItem(name)
    return cache ? JSON.parse(cache) : {}
}
export function setCache(name, value = {}) {
    localStorage.setItem(name, JSON.stringify({
        ...getCache(name),
        ...value,
    }))
}
export function delCache(name, key = '') {
    const cache = getCache(name)
    delete cache?.[key]
    localStorage.setItem(name, JSON.stringify(cache))
}
export function requestFormData(data) {
    if (!data || typeof data === 'string') return data
    return qs.stringify(data, {
        encodeValuesOnly: true,
    }).replace(/\[([a-zA-Z_][a-zA-Z0-9_]*)\]/g, '.$1')
}
export function aesEncrypt(word) {
    let srcs = crypto.enc.Utf8.parse(word)
    let encrypted = crypto.AES.encrypt(srcs, key, { iv: iv, mode: crypto.mode.CBC, padding: crypto.pad.Pkcs7 })
    return encrypted.ciphertext.toString(crypto.enc.Base64)
}
export function aesDecrypt(word) {
    let encryptedHexStr = crypto.enc.Hex.parse(word)
    let srcs = crypto.enc.Base64.stringify(encryptedHexStr)
    let decrypt = crypto.AES.decrypt(srcs, key, { iv: iv, mode: crypto.mode.CBC, padding: crypto.pad.Pkcs7 })
    let decryptedStr = decrypt.toString(crypto.enc.Utf8)
    return decryptedStr.toString()
}
export function getSecret(value) {
    return window.$AESLogin ? aesDecrypt(value) : decode(value)
}
export function setSecret(value) {
    return window.$AESLogin ? aesEncrypt(value) : encode(value)
}
export function getImgUrl(name) {
    if (!name) return
    return new URL(`../image/${name}`, import.meta.url).href
}
export function formatDate(value, type = 'D') {
    if (!value) return ''
    const date = new Date(value)
    const y = date.getFullYear()
    const m = date.getMonth() + 1 < 10 ? `0${date.getMonth() + 1}` : date.getMonth() + 1
    const d = date.getDate() < 10 ? `0${date.getDate()}` : date.getDate()
    const H = date.getHours() < 10 ? `0${date.getHours()}` : date.getHours()
    const M = date.getMinutes() < 10 ? `0${date.getMinutes()}` : date.getMinutes()
    const S = date.getSeconds() < 10 ? `0${date.getSeconds()}` : date.getSeconds()
    switch (type) {
        case 'D':
            return `${y}-${m}-${d}`
        case 'T':
            return `${y}-${m}-${d} ${H}:${M}:${S}`
        case 'H':
            return `${H}:${M}:${S}`
        default:
            return ''
    }
}
export function getRandomString() {
    const randomNumber = Math.floor(1000 + Math.random() * 9000)
    const randomLetters = Array.from({ length: 3 }, () => {
        const randomCharCode = Math.floor(Math.random() * 26) + 97
        return String.fromCharCode(randomCharCode)
    }).join('')
    return `${randomNumber}@${randomLetters}`
}
export function searchTree(tree, keyword, keys = ['label'], childrenKey = 'children') {
    if (!Array.isArray(tree)) return []
    // 空关键字时返回原始数据
    if (!keyword) return tree
    const result = []
    tree.forEach(node => {
        let isMatch = false
        // 检查当前节点是否匹配
        keys.forEach(v => {
            if (node[v] && typeof node[v] === 'string' && node[v].includes(keyword)) {
                isMatch = true
            }
        })
        // 检查子节点
        const copyNode = JSON.parse(JSON.stringify(node))
        if (node[childrenKey] && node[childrenKey].length) {
            const filterChildren = searchTree(node[childrenKey], keyword, keys, childrenKey)
            if (filterChildren.length) {
                isMatch = true
                copyNode[childrenKey] = filterChildren
            } else {
                // 如果子节点没有匹配项，删除children属性
                delete copyNode[childrenKey]
            }
        }
        // 如果当前节点匹配或子节点有匹配，保留该节点
        if (isMatch) {
            result.push(copyNode)
        }
    })
    return result
}