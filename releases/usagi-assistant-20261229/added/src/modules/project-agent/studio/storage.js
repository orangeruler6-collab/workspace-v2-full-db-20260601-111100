import { onBeforeUnmount, onMounted, ref, shallowRef, watch, toRaw } from 'vue'
import { getCurrentAuthUser } from '../../../api/client'
import { newWorkspace, restoreWorkspace } from './model.mjs'

function account() {
  const user=getCurrentAuthUser()
  return String(user?.id || user?.username || '')
}
function openDatabase() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('usagi-assistant-work',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('workspace')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db)}
    req.onblocked=()=>reject(new Error('请关闭其他正在更新的助手标签页'))
  })
}
function readRecord(db,key) {
  return new Promise((resolve,reject)=>{
    const req=db.transaction('workspace','readonly').objectStore('workspace').get(key)
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
function putRecord(db,key,data,revision) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('workspace','readwrite'),store=tx.objectStore('workspace')
    const req=store.get(key)
    let conflict=false
    req.onsuccess=()=>{
      if ((req.result?.revision||0)!==revision) {conflict=true;tx.abort();return}
      store.put({revision:revision+1,data},key)
    }
    tx.oncomplete=()=>resolve(revision+1)
    tx.onabort=()=>reject(new Error(conflict?'另一标签页已更新，请导出当前内容后刷新':'当前浏览器无法保存，请先导出'))
  })
}
export function useWorkspaceStorage() {
  const state=ref(newWorkspace()), ready=ref(false), owner=account(),db=shallowRef(null), warning=ref(''),saving=ref(false)
  let dirty=false, revision=0,timer,chain=Promise.resolve(),disposed=false,pending=0,expired=false
  function valid(){return Boolean(owner && owner===account() && !expired && !disposed)}
  function checkIdentity(){
    if(disposed||expired||owner===account())return
    expired=true
    flush()
    ready.value=false;state.value=newWorkspace()
    warning.value='登录账号已切换，请刷新后继续使用助手。'
  }
  function flush() {
    clearTimeout(timer)
    if(!dirty||!db.value||!owner)return chain
    const conn=db.value
    const plain=JSON.parse(JSON.stringify(toRaw(state.value)))
    dirty=false;pending++
    chain=chain.then(async()=>{
      try{revision=await putRecord(conn,owner,plain,revision);if(!expired)warning.value=''}
      catch(err){if(!expired)warning.value=err.message||'存储空间不足，请先导出'}
    }).finally(()=>{pending--;if(!dirty&&!pending)saving.value=false})
    return chain
  }
  watch(state,()=>{
    if(!ready.value||!valid()||!db.value)return
    dirty=true;saving.value=true;clearTimeout(timer);timer=setTimeout(flush,320)
  },{deep:true,flush:'post'})
  onMounted(async()=>{
    window.addEventListener('pagehide',flush)
    window.addEventListener('storage',checkIdentity)
    window.addEventListener('focus',checkIdentity)
    window.addEventListener('pageshow',checkIdentity)
    window.addEventListener('usagi:auth-expired',checkIdentity)
    try {
      if (!owner)throw new Error('登录后再保存')
      db.value=await openDatabase()
      if(disposed){db.value.close();return}
      const record=await readRecord(db.value,owner)
      if(!valid())return
      if(record){revision=record.revision||0;state.value=restoreWorkspace(record.data)}
    }catch{db.value?.close();db.value=null;warning.value=owner?'本机存储不可用，请及时导出':'请重新登录后使用工作台'}
    finally {await Promise.resolve();if(!disposed&&!expired)ready.value=true}
  })
  onBeforeUnmount(()=>{
    disposed=true
    window.removeEventListener('pagehide',flush)
    window.removeEventListener('storage',checkIdentity)
    window.removeEventListener('focus',checkIdentity)
    window.removeEventListener('pageshow',checkIdentity)
    window.removeEventListener('usagi:auth-expired',checkIdentity)
    flush().finally(()=>db.value?.close())
  })
  return {state,ready,valid,flush,saving,warning}
}
