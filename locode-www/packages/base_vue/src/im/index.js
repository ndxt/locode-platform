import { getCache } from '@/utils'
import { ImClient } from './im-client'

let imClient = null

function getDefaultEndpoint() {
  const envEndpoint = import.meta.env.VITE_IM_WS_ENDPOINT
  if (envEndpoint) return envEndpoint
  if (import.meta.env.VITE_API_PREFIX) {
    return `${import.meta.env.VITE_API_PREFIX}/im/ws`
  }
  return '/apis/im/ws'
}

export function initImClient(options = {}) {
  if (imClient) return imClient
  imClient = new ImClient({
    endpoint: getDefaultEndpoint(),
    tokenProvider: () => getCache('accessToken') || '',
    userCodeProvider: () => getCache('userInfo')?.userCode || '',
    ...options,
  })
  imClient.connect()
  return imClient
}

export function getImClient() {
  return imClient
}

export function destroyImClient() {
  if (!imClient) return
  imClient.destroy()
  imClient = null
}
