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