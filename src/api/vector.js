import { getAuthToken, request } from './client'

function normalizeList(data) {
  const items = data.items || data.data || []
  return {
    ...data,
    items,
    data: items,
    total: data.total ?? items.length
  }
}

export function listVectorItems(collection = 'wenan', filters = {}) {
  return request('/api/vector/list', {
    method: 'POST',
    body: { collection, ...(filters || {}) }
  }).then(normalizeList)
}

export function getVectorStats(collection = 'wenan') {
  return request('/api/vector/stats', {
    method: 'POST',
    body: { collection }
  })
}

export function getVectorFacets(collection = 'wenan') {
  return request('/api/vector/facets', {
    method: 'POST',
    body: { collection }
  })
}

export function getVectorItem(collection = 'wenan', id = '') {
  return request('/api/vector/get', {
    method: 'POST',
    body: { collection, id }
  })
}

export function collectVectorAccount(payload) {
  return request('/api/vector/collect-account', {
    method: 'POST',
    body: payload
  })
}

export function prepareVectorAccountItems(payload) {
  return request('/api/vector/prepare-account-items', {
    method: 'POST',
    body: payload
  })
}

export function prepareVectorCopyItems(payload) {
  return request('/api/vector/prepare-copy-items', {
    method: 'POST',
    body: payload
  })
}

export function addVectorItem(collection = 'wenan', record) {
  return request('/api/vector/add', {
    method: 'POST',
    body: {
      ...(record || {}),
      collection
    }
  })
}

export function deleteVectorItem(collection = 'wenan', id) {
  return request('/api/vector/delete', {
    method: 'POST',
    body: { id, collection }
  })
}

export function analyzeVectorText(text, account = '通用', collection = 'wenan') {
  return request('/api/vector/analyze', {
    method: 'POST',
    body: { text, account, collection }
  })
}

export function parseKnowledgeLink(url) {
  return request('/api/vector/knowledge-link/parse', {
    method: 'POST',
    body: { url }
  })
}

export function uploadKnowledgeFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('file', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/vector/knowledge-file/upload', true)
    const token = getAuthToken()
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onerror = () => reject(new Error('附件上传失败'))
    xhr.onload = () => {
      let data = {}
      try { data = JSON.parse(xhr.responseText || '{}') } catch (e) {}
      if (xhr.status < 200 || xhr.status >= 300 || data.error) {
        reject(new Error(data.error || `附件上传失败 (${xhr.status})`))
        return
      }
      resolve(data)
    }
    xhr.send(form)
  })
}

export async function downloadKnowledgeFile(fileId, fallbackName = '知识库附件') {
  const token = getAuthToken()
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch('/api/vector/knowledge-file/download', {
    method: 'POST',
    headers,
    body: JSON.stringify({ file_id: fileId })
  })
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error || `附件下载失败 (${response.status})`)
  }
  const disposition = response.headers.get('content-disposition') || ''
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i)
  let filename = fallbackName
  if (encoded?.[1]) {
    try { filename = decodeURIComponent(encoded[1]) } catch (e) {}
  }
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

