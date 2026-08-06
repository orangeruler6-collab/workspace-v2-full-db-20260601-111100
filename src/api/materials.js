import { getAuthToken, request } from './client'
import { erpDirectEnabled, erpFolders, erpList, erpSigned, erpUpload } from './erpMaterialDirect'

export function listMaterials(filters = {}) {
  if (erpDirectEnabled) return erpList(filters)
  return request('/api/materials/list', {
    method: 'POST',
    body: filters
  })
}

export function getMaterialStats(type = 'video') {
  if (erpDirectEnabled) return erpList({ type, pageSize: 100 }).then(data => ({ categories: data.categories, total: data.total }))
  return request('/api/materials/stats', {
    method: 'POST',
    body: { type }
  })
}

export function getMaterialStorage() {
  if (erpDirectEnabled) return Promise.resolve({ used: 0, total: 0, ratio: 0, remote_storage: true })
  return request('/api/materials/storage', {
    method: 'POST',
    body: {}
  })
}

export function uploadMaterial(payload) {
  if (erpDirectEnabled) return Promise.reject(new Error('请使用文件上传入口'))
  return request('/api/materials/upload', {
    method: 'POST',
    body: payload
  })
}

export function uploadMaterialFile(payload = {}, onProgress) {
  if (erpDirectEnabled) return erpUpload(payload.file, payload, onProgress)
  return new Promise((resolve, reject) => {
    const form = new FormData()
    Object.keys(payload || {}).forEach(key => {
      if (key === 'file') return
      if (payload[key] !== undefined && payload[key] !== null) form.append(key, payload[key])
    })
    if (!payload.file) {
      reject(new Error('missing file'))
      return
    }
    form.append('file', payload.file, payload.file.name)

    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/materials/upload', true)
    const token = getAuthToken()
    if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token)
    xhr.upload.onprogress = event => {
      if (!event.lengthComputable || !onProgress) return
      onProgress(Math.round((event.loaded / event.total) * 100), event)
    }
    xhr.onload = () => {
      let data = null
      try { data = JSON.parse(xhr.responseText || '{}') } catch(e) {}
      if (xhr.status >= 200 && xhr.status < 300 && data && !data.error) resolve(data)
      else reject(new Error((data && (data.error || data.msg)) || xhr.statusText || '上传失败'))
    }
    xhr.onerror = () => reject(new Error('网络上传失败'))
    xhr.ontimeout = () => reject(new Error('上传超时'))
    xhr.timeout = 30 * 60 * 1000
    xhr.send(form)
  })
}

export function updateMaterial(payload) {
  if (erpDirectEnabled) return Promise.reject(new Error('ERP 素材编辑接口尚未开放'))
  return request('/api/materials/update', {
    method: 'POST',
    body: payload
  })
}

export function aiTagMaterial(id) {
  if (erpDirectEnabled) return Promise.reject(new Error('ERP 上传图片后会自动创建 AI 打标任务'))
  return request('/api/materials/ai-tag', {
    method: 'POST',
    body: { id }
  })
}

export function deleteMaterial(id) {
  if (erpDirectEnabled) return Promise.reject(new Error('ERP 素材删除接口尚未开放'))
  return request('/api/materials/delete', {
    method: 'POST',
    body: { id }
  })
}

export function restoreMaterials(ids = []) {
  return request('/api/materials/restore', {
    method: 'POST',
    body: { ids: Array.isArray(ids) ? ids : [ids] }
  })
}

export function recordMaterialDownload(id) {
  if (erpDirectEnabled) return erpSigned(id, 'download').then(download_url => ({ download_url }))
  return request('/api/materials/download/' + encodeURIComponent(id), {
    method: 'POST',
    body: {}
  })
}

export function getMaterialPreview(id) {
  if (erpDirectEnabled) return erpSigned(id, 'preview').then(preview_url => ({ preview_url }))
  return Promise.resolve({ preview_url: '' })
}

export function listFolders(type = 'video') {
  if (erpDirectEnabled) return erpFolders()
  return request('/api/materials/folders', {
    method: 'POST',
    body: { type }
  })
}

export function createFolder(name, type = 'video', parent = '/') {
  return request('/api/materials/folders/create', {
    method: 'POST',
    body: { name, type, parent }
  })
}

export function deleteFolder(id, options = {}) {
  return request('/api/materials/folders/delete', {
    method: 'POST',
    body: { id, ...options }
  })
}

export function renameFolder(id, name) {
  return request('/api/materials/folders/rename', {
    method: 'POST',
    body: { id, name }
  })
}

export function moveFolder(id, parent) {
  return request('/api/materials/folders/move', {
    method: 'POST',
    body: { id, parent }
  })
}
