import {computed,onBeforeUnmount,ref,shallowRef} from 'vue'
import {checkVideoMediaPreviewCache,createVideoMediaPreview,transcribeVideo} from '../../../api/tools'
import {transcribeWorkbenchVideo,correctTranscriptWithSegments,extractWritingFramework} from '../../../api/desktop'
import {serviceError} from './authoring.mjs'
import {normalizeVideoDetails} from './videoDetails.mjs'
import {link} from './theatre.mjs'

const storageScope='douyin-hotlist'
function initial(row){
  // Fragments, outlines and title-only search results must never become a full transcript.
  const partial=['时间码选段','提取框架','仅标题','原片选段'].includes(row.kind)
  const text=partial?'':row.text
  return normalizeVideoDetails({...row,url:link(row),text,transcript:partial?'':row.transcript,segments:partial?[]:row.segments})
}
export function useSampleMedia(emit){
  const row=shallowRef(null),details=shallowRef({}),src=ref(''),error=ref(''),stage=ref('')
  const words=ref(''),segments=shallowRef([]),framework=shallowRef(null),job=ref(''),issue=ref('')
  const poster=computed(()=>details.value.coverUrl||'')
  const saved=new Map()
  let gate,timer
  function stop(){
    gate?.abort()
    clearTimeout(timer)
    src.value=error.value=issue.value=job.value=''
    framework.value=null
    row.value=null
  }
  onBeforeUnmount(stop)
  function install(result,origin){
    words.value=result.transcript
    segments.value=result.segments
    framework.value=null
    if(!words.value)return
    const value={transcript:words.value,segments:segments.value,transcriptOrigin:origin||result.transcriptOrigin||'原片转写'}
    saved.set(link(row.value),value)
    if(saved.size>24)saved.delete(saved.keys().next().value)
    emit('transcript',row.value,value)
  }
  function enrich(data){
    if(!data)return
    details.value=normalizeVideoDetails(details.value,data)
    emit('details',row.value,details.value)
    if(!src.value&&details.value.mediaUrl){
      src.value=details.value.mediaUrl
      error.value=''
    }
    if(!words.value&&details.value.transcript)install(details.value)
  }
  function openMedia(item,force=false){
    stop()
    gate=new AbortController()
    const {signal}=gate
    row.value=item
    const url=link(item)
    const seed=initial(item)
    details.value=normalizeVideoDetails({...seed,mediaUrl:''})
    const record=item.transcript||item.kind==='原片转写'?null:saved.get(url)
    words.value=record?.transcript||seed.transcript
    segments.value=record?.segments||seed.segments
    stage.value='正在读取原片'
    if(!url){
      error.value='原片链接无效';issue.value='无法从这个链接读取转写'
      return
    }
    // Only the work left on screen starts a preview. Rapid scrolling cancels intervening items.
    timer=setTimeout(()=>prepare(seed.platform,url,signal,force),120)
  }
  async function prepare(platform,url,signal,force){
    try{
      if(!force){
        try{
          const res=await checkVideoMediaPreviewCache([{platform,url}],storageScope,{signal})
          if(signal.aborted)return
          enrich(res?.items?.[platform+'|'+url])
        }catch(e){if(signal.aborted||[401,403].includes(e?.status))throw e}
      }
      if(src.value&&words.value&&platform==='douyin'&&(!details.value.author||!details.value.stats.likes||!details.value.publishedAt)){
        createVideoMediaPreview(platform,url,{signal,storageScope,persistVideo:true,needTranscript:false,needSourceMetadata:true})
          .then(data=>{if(!signal.aborted)enrich(data)}).catch(()=>{})
      }
      if(!src.value){
        stage.value='正在准备原片'
        const media=await createVideoMediaPreview(platform,url,{signal,storageScope,persistVideo:true,needTranscript:false,needSourceMetadata:true})
        if(signal.aborted)return
        enrich(media)
      }
      if(!src.value)error.value='暂无可播放的文件，可在原平台查看。'
    }catch(e){
      if(signal.aborted)return
      error.value=serviceError(e,'原片加载失败，请重试。')
      if([401,403].includes(e?.status)){issue.value='请登录有权限的账号后重试。';return}
    }
    if(!signal.aborted&&!words.value&&!job.value&&!issue.value)await process('转写')
  }
  async function process(action,force=false){
    if(!row.value||job.value||!link(row.value))return
    const {signal}=gate
    const {platform,title}=details.value,url=link(row.value)
    const body={text:words.value,segments:segments.value.length?segments.value:undefined}
    job.value=action
    issue.value=''
    try{
      if(action==='转写'){
        let res
        try{
          res=await transcribeWorkbenchVideo({platform,url,force,storageScope,withTimestamps:true,includeMedia:!src.value},signal)
        }catch(e){
          if(signal.aborted||e?.status!==404)throw e
          res=await transcribeVideo(platform,url,signal,'tool')
        }
        if(signal.aborted)return
        const result=normalizeVideoDetails({url,platform,title},res)
        if(!result.transcript)throw Error(words.value?'未识别到新口播，原文字已保留。':'没有识别到口播，可以重试或换一条。')
        install(result)
        enrich(res)
      }else if(action==='纠错'){
        const res=await correctTranscriptWithSegments(body,signal)
        if(signal.aborted)return
        const matches=body.segments&&res?.segments?.length===body.segments.length
        const fixed=matches?body.segments.map((seg,i)=>({...seg,text:String(res.segments[i].text||seg.text).trim()})):[]
        const text=matches?fixed.map(s=>s.text).join('\n'):String(res?.reply||'').trim()
        if(!text||body.segments&&!matches)throw Error('纠错结果无法对齐原片，保留了原来的分句。')
        install({transcript:text,segments:fixed},'AI 纠错')
      }else if(action==='拆解'){
        const res=await extractWritingFramework({title,platform,...body},signal)
        if(signal.aborted)return
        if(!res?.framework?.nodes?.length)throw Error('暂时没有提取到框架，请重试。')
        framework.value=res.framework
      }
    }catch(e){
      if(!signal.aborted)issue.value=serviceError(e,action+'失败，请重试。')
    }finally{if(!signal.aborted)job.value=''}
  }
  return {row,details,src,poster,error,stage,words,segments,framework,job,issue,stop,openMedia,process}
}
