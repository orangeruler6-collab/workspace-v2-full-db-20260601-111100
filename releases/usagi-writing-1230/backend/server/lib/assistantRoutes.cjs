'use strict'
const {createWorkspace,owner}=require('./assistantWorkspace.cjs')
const {createAccess}=require('./assistantAccess.cjs')
const {createCatalog}=require('./assistantCatalog.cjs')
const {parseOffice}=require('./assistantOffice.cjs')
function createAssistantRoutes(root){
  const store=createWorkspace(root),access=createAccess(root)
  const routes={}
  const handlers={workspace:store.workspace,team:store.team,catalog:createCatalog(root),access:access.access,
    'document-link':access.document,'document-file':(auth,body)=>parseOffice(body)}
  for(const [key,handle] of Object.entries(handlers)){
    routes['/api/agent/studio/'+key]=function(body,callback){
      if(!owner(body?._auth)||body._method!=='POST')return callback({error:'请登录后重试。'})
      body._res?.setHeader?.('Cache-Control','private, no-store')
      Promise.resolve().then(()=>handle(body._auth,body)).then(data=>callback(data),()=>callback({error:'助手服务暂时不可用，请稍后重试。'}))
    }
  }
  return routes
}
module.exports={createAssistantRoutes}
