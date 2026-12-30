// Offsets are UTF-16 offsets into the original transcript (also used by selection and search).
export const speechSize = text => [...text.replace(/\s/gu,'')].length
export const defaultReading = text => speechSize(text)>600?'paragraphs':'original'
const cue = text => /^\s*(?:（[^\r\n]*）|\([^\r\n]*\)|【[^\r\n]*】)\s*$/u.test(text)

// ASR may supply sentences with different punctuation. Keep the source spelling and newlines.
export function alignSpeech(text,segments) {
  if(!segments.length)return []
  const normalized = value=>value.replace(/[\s\p{P}]/gu,'')
  const flat = segments.map(seg=>normalized(seg.text))
  if(flat.some(word=>!word)||flat.join('')!==normalized(text))return segments
  let pos=0
  return segments.map((seg,i)=>{
    const start=pos
    let left=flat[i].length
    while(left&&pos<text.length){if(!/[\s\p{P}]/u.test(text[pos]))left--;pos++}
    while(pos<text.length&&/[\s\p{P}]/u.test(text[pos])&&!/[（(【“「《]/u.test(text[pos]))pos++
    if(i===segments.length-1)pos=text.length
    return {...seg,text:text.slice(start,pos)}
  })
}

// A long sentence may wrap into several blocks, all linked to its original timecode.
export function speechParagraphs(text,segments=[]) {
  const blocks=[]
  let block,offset=0,size=0
  function add(part,index,isCue=false){
    if(!block||isCue){block={parts:[],cue:isCue,offset};blocks.push(block);size=0}
    const prev=block.parts.at(-1)
    if(prev?.index===index)prev.text+=part
    else block.parts.push({index,text:part,offset})
    size+=speechSize(part);offset+=part.length
    if(isCue||size>=112||/\n\s*\n\s*$/u.test(part))block=null
  }
  const entries=segments.length?segments:[{text}]
  entries.forEach((seg,i)=>{
    if(i&&seg.startMs-entries[i-1].endMs>=1200)block=null
    for(const line of seg.text.match(/[^\r\n]+(?:\r?\n|\r)*|[\r\n]+/gu)||[]){
      if(cue(line)){add(line,i,true);continue}
      for(let part of line.match(/[^。！？!?；;]+[。！？!?；;]*[”」’]?\s*|[。！？!?；;]+/gu)||[]){
        const len=speechSize(part)
        if(size && size+len>140)block=null
        if(len>140){
          let run='',n=0
          for(const ch of part){
            if(n>=120 && /\S/u.test(ch)){add(run,i);run='';n=0}
            run+=ch
            if(/\S/u.test(ch))n++
          }
          part=run
        }
        if(part)add(part,i)
      }
    }
  })
  return blocks
}
