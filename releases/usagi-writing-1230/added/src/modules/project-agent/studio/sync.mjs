import { clip, projectName, restoreWorkspace, uid } from './model.mjs'

const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b)
const meaningful=p=>Boolean(p?.topic||p?.name||p?.thread?.length||p?.draft||p?.sections?.length||p?.sources?.length||p?.comments?.length||p?.text||p?.referenceText||p?.videoUrl||p?.videoText||p?.preferences||p?.skillIds?.length||p?.goal||p?.angle||p?.pinned||p?.styleId||p?.failedRefs?.length||p?.versions?.length||p?.research||p?.audience||p?.date||p?.direction||p?.keyword||p?.words&&p.words!==500)
export function hasWork(s){return Boolean(s?.habit||s?.skills?.length||s?.stars?.length||s?.projects?.some(meaningful))}

// The base is the last acknowledged server snapshot. Never overwrite a simultaneous
// edit of the same project. Keep both copies and keep the editor on the local one.
export function mergeWorkspaces(base,local,remote){
  if(!remote)return {state:local,duplicates:0}
  const state={...local,current:{...local.current}}
  const skillIds=new Map()
  let duplicates=0
  for(const field of ['projects','skills']){
    const before=new Map((base?.[field]||[]).map(p=>[p.id,p]))
    const left=new Map(local[field].map(p=>[p.id,p]))
    const right=new Map(remote[field].map(p=>[p.id,p]))
    const result=[]
    for(const id of new Set([...left.keys(),...right.keys()])){
      const a=left.get(id),b=right.get(id),old=before.get(id)
      if(!changed(a,b)){if(a)result.push(a);continue}
      if(old&&!changed(a,old)){if(b)result.push(b);continue}
      if(old&&!changed(b,old)){if(a)result.push(a);continue}
      if(!a||!b){
        const item=a||b
        if(!base&&field==='projects'&&!meaningful(item)){
          const own=(a?local:remote).projects.filter(p=>p.kind===item.kind)
          const other=(a?remote:local).projects.filter(p=>p.kind===item.kind)
          if(own.length===1&&other.length&&(!a||other.some(meaningful)))continue
        }
        result.push(item);continue
      }
      // A tab switch alone does not conflict with edits to the actual content.
      const content=p=>{const {tab,focus,updated,libraryView,...rest}=p;return rest}
      if(field==='projects'&&!changed(content(a),content(b))){result.push(a);continue}
      if(field==='projects'&&old){
        if(!changed(content(a),content(old))){result.push({...b,tab:a.tab});continue}
        if(!changed(content(b),content(old))){result.push(a);continue}
      }
      const copy={...a,id:uid(),name:clip(field==='projects'?projectName(a):a.name,40)+' · 本机副本'}
      result.push(copy,b);duplicates++
      if(field==='projects'&&state.current[a.kind]===id)state.current[a.kind]=copy.id
      if(field==='skills'){copy.origin='我的';skillIds.set(id,copy.id)}
    }
    state[field]=result
  }
  if(skillIds.size){
    const fromRemote=new Set(remote.projects)
    state.projects=state.projects.map(p=>fromRemote.has(p)?p:{...p,skillIds:p.skillIds.map(id=>skillIds.get(id)||id)})
  }
  for(const prop of ['stars','habit','habitOn']){
    if(!base||!changed(local[prop],base[prop])){
      if(!base&&prop==='stars')state.stars=[...new Set([...local.stars,...remote.stars])]
      else if(base||!local[prop])state[prop]=remote[prop]
    }
  }
  return {state:restoreWorkspace(state),duplicates}
}
