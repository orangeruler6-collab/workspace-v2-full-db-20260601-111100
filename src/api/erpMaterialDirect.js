// Temporary intranet-only mode. Requests deliberately originate in the browser so
// large files go straight to the ERP resource server (via the user's 7890 proxy).
const API_BASE = 'http://test.erp.changwankeji.com:8080/api.php'
const AUTH_TOKEN = 'ZGQwcHAwcWxmMHFxZjBkZDBxZmcwcWZkMHJ1MGdnMGRxMHJkMHFxcTBkZDBwcDBxcWcwcWxmMGRwMHFsbDBxZnUwaWcwZGcwcGkwcWZkMHJmMGRwMHRwMHBxMHFscTAxMw::'
const RESOURCE_BASES = ['http://test.erp.changwankeji.com:8088']
const folders = new Map()

async function api(action, payload = {}) {
  const url = new URL(API_BASE)
  url.searchParams.set('m', 'opencliplibrary'); url.searchParams.set('a', action); url.searchParams.set('auth_token', AUTH_TOKEN)
  const form = new URLSearchParams()
  Object.entries(payload).forEach(([key, value]) => { if (value !== undefined && value !== null && value !== '') form.set(key, Array.isArray(value) ? value.join(',') : String(value)) })
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body: form })
  const result = await response.json().catch(() => ({}))
  if (!response.ok || Number(result.code) !== 200 || result.success === false) throw new Error(result.msg || `ERP request failed (${response.status})`)
  return result.data || {}
}

function fileType(value) { const text = String(value || '').toLowerCase(); if (/video|视频/.test(text)) return 'video'; if (/audio|bgm|音频/.test(text)) return 'bgm'; if (/image|gif|图片|动图/.test(text)) return 'image'; return 'other' }
function size(value) { const match = String(value || '').toUpperCase().match(/^([\d.]+)\s*(B|KB|MB|GB)?$/); return match ? Math.round(Number(match[1]) * ({ B: 1, KB: 1024, MB: 1048576, GB: 1073741824 }[match[2] || 'B'])) : 0 }
function flatten(nodes, parent = '/', output = []) { (Array.isArray(nodes) ? nodes : []).forEach(node => { const id = String(node.id || ''); if (!id) return; const path = parent === '/' ? '/' + id : parent + '/' + id; const row = { id: Number(node.id), name: node.name || id, parent, path, cqid: Number(node.typeid || node.id), typeid: Number(node.typeid || 0), count: Number(node.count || 0), deep_count: Number(node.count || 0) }; folders.set(path, row); output.push(row); flatten(node.children, path, output) }); return output }
export async function erpFolders() { folders.clear(); const data = await api('getFolders'); const rows = flatten(Array.isArray(data) ? data : (data.rows || data.folders || [])); return { folders: rows, root: { count: 0, deep_count: 0 } } }
async function target(folder) { if (!folders.size) await erpFolders(); return folders.get(folder) || folders.values().next().value }
export async function erpList(input = {}) { const targetFolder = await target(input.folder || '/'); if (!targetFolder) throw new Error('ERP 未返回可访问目录'); const data = await api('getFiles', { cqid: targetFolder.cqid, typeid: targetFolder.typeid, key: input.search || '', page: input.page || 1, limit: input.pageSize || 60, search_type: 'list' }); const list = (data.rows || []).map(row => ({ id: Number(row.id), filename: row.filename || row.name || '', original: row.name || row.filename || '', type: fileType(row.filetype), category: row.filetype || '其他', tags: row.filetagarr || String(row.filetag || '').split(/[,，]/).filter(Boolean), size: size(row.filesizecn), thumb: row.thumbpath || '', folder: targetFolder.path, uploader: row.optname || '', created_at: row.optdt || '', fileid: Number(row.fileid || 0), erp_cqid: Number(row.cid || targetFolder.cqid), erp_typeid: Number(row.typeid || targetFolder.typeid), can_down: Number(row.can_down || 0), can_do: Number(row.can_do || 0), ai_tag_status: Number(row.ai_tag_status || 0) })); const categories = Object.entries(list.reduce((all, item) => { all[item.category] = (all[item.category] || 0) + 1; return all }, {})).map(([category, cnt]) => ({ category, cnt })); return { list, total: Number(data.totalCount || 0), total_size: list.reduce((sum, item) => sum + item.size, 0), categories } }
function parseBytes(expression, fallback) {
  const text = String(expression || '').replace(/\s/g, '')
  if (!/^\d+(?:\*\d+)*$/.test(text)) return fallback
  return text.split('*').reduce((total, value) => total * Number(value), 1)
}

function inferFileType(file) {
  const text = `${file.type || ''} ${file.name || ''}`.toLowerCase()
  if (/video|mp4|mov|mkv|avi|webm/.test(text)) return '视频'
  if (/audio|mp3|wav|flac|aac/.test(text)) return '音频'
  if (/image|png|jpe?g|webp|gif|bmp/.test(text)) return '图片'
  return '其他'
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)}MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)}GB`
}

function fileExtension(name) {
  const match = String(name || '').match(/\.([^.]+)$/)
  return match ? match[1].toLowerCase() : ''
}

async function makeHash(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest)).map(item => item.toString(16).padStart(2, '0')).join('')
}

async function getResourceBase() {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    return await Promise.any(RESOURCE_BASES.map(async base => {
      const response = await fetch(base + '/local_server/index.php', { signal: controller.signal })
      if (!response.ok) throw new Error('unavailable')
      return base
    }))
  } catch (_) {
    throw new Error('资源服务器不可达，请检查 7890 代理及跨域白名单')
  } finally {
    clearTimeout(timer)
  }
}

async function getUploadTarget(path) {
  const result = await erpFolders()
  const rows = result.folders || []
  const selected = rows.find(row => row.path === path) || rows[0]
  if (!selected) throw new Error('ERP 未返回可上传目录')
  const pathIds = String(selected.path).split('/').filter(Boolean)
  return pathIds.length > 1
    ? { cqid: Number(pathIds[0]), typeid: Number(selected.id) }
    : { cqid: Number(selected.id), typeid: 0 }
}

async function waitForFile(preId) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 1000))
    const data = await api('checkFileReady', { pre_fileid: preId })
    const state = data[String(preId)] || data[preId] || {}
    if (state.fileid) return Number(state.fileid)
    if (Number(state.is_err)) throw new Error(state.msg || '资源服务器合并失败')
  }
  throw new Error('文件仍在资源服务器合并，请稍后刷新素材库确认')
}

export async function erpUpload(file, payload = {}, onProgress) {
  if (!file) throw new Error('缺少上传文件')
  const targetFolder = await getUploadTarget(payload.folder || '/')
  const config = await api('getUploadConfig')
  const chunkSize = parseBytes(config.chunk_size, 3 * 1024 * 1024)
  const maxTotal = parseBytes(config.max_total_size, 8 * 1024 * 1024 * 1024)
  if (file.size > maxTotal) throw new Error(`文件超过 ERP 限制（${formatBytes(maxTotal)}）`)
  const hash = await makeHash(JSON.stringify({
    name: file.name, size: file.size, lastModified: file.lastModified, type: file.type, chunk_size: chunkSize
  }))
  const registered = await api('registerFile', {
    file_hash: hash, name: file.name, size: file.size, lastModified: file.lastModified,
    type: file.type, chunk_size: chunkSize, filetype: file.type,
    fileext: fileExtension(file.name), cqid: targetFolder.cqid
  })
  const preId = Number(registered.id)
  if (!preId || !registered.hash) throw new Error('ERP 未返回上传凭据')
  const base = await getResourceBase()
  let chunkStart = 0
  try {
    const resume = await fetch(`${base}/local_server/check_upload.php?id=${encodeURIComponent(preId)}&hash=${encodeURIComponent(registered.hash)}`).then(response => response.json())
    chunkStart = Math.max(0, Number(resume?.data?.uploaded_info?.max_chunk_index || -1) + 1)
  } catch (_) {
    // Resume detection is optional. A failed probe simply starts at the first chunk.
  }
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize))
  for (let index = chunkStart; index < totalChunks; index += 1) {
    const form = new FormData()
    form.append('fileChunk', file.slice(index * chunkSize, Math.min((index + 1) * chunkSize, file.size)), file.name)
    form.append('chunk', String(index)); form.append('total_chunk', String(totalChunks))
    form.append('id', String(preId)); form.append('hash', registered.hash)
    const response = await fetch(base + '/local_server/upload.php', { method: 'POST', body: form })
    const result = await response.json().catch(() => ({}))
    if (!response.ok || Number(result.code) !== 200) throw new Error(result.msg || `第 ${index + 1} 个分片上传失败`)
    if (onProgress) onProgress(Math.round(((index + 1) / totalChunks) * 100))
  }
  const fileid = await waitForFile(preId)
  const saved = await api('uploadFile', {
    cqid: targetFolder.cqid, typeid: targetFolder.typeid, fileid, file_name: file.name,
    filetag: Array.isArray(payload.tags) ? payload.tags.join(',') : (payload.tags || ''),
    filetype: inferFileType(file), size: formatBytes(file.size), druing: '', downloadable: '是'
  })
  const item = (saved.rows || [])[0] || {}
  return {
    id: Number(item.id || saved.id || 0), filename: file.name, original: file.name,
    type: fileType(inferFileType(file)), category: inferFileType(file), size: file.size,
    folder: payload.folder || '/', uploader: payload.uploader || '', fileid,
    ai_task_id: Number(saved.ai_task_id || 0), remote_storage: true
  }
}

export async function erpSigned(id, mode = 'preview') {
  const data = await api('downloadFile', { id, type: mode })
  const base = await getResourceBase()
  const url = mode === 'download' ? data.download_url : (data.preview_url || data.download_url)
  if (!url) throw new Error('ERP 未返回文件访问地址')
  const action = mode === 'download' ? 'downloadLog' : 'previewLog'
  api(action, { id: data.id || id, filename: data.filename || '', fileid: data.fileid || '' }).catch(() => {})
  return String(url).replace('{baseApi}', base)
}

export const erpDirectEnabled = true
