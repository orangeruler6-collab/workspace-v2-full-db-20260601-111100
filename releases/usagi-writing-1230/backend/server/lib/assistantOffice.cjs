'use strict'
const { Worker, workerData, parentPort, isMainThread }=require('node:worker_threads')
const MAX_BYTES=20*1024*1024,MAX_CHARS=250000
const invalid='无法提取正文，请使用未加密的 Word 或 Excel 文档。'
const tooLarge='文档内容过多，请拆成小文件后导入。'
const fail=message=>{throw new Error(message||invalid)}
const compound=Buffer.from('d0cf11e0a1b11ae1','hex')

// Word 97–2003 main document only. Read actual CP pieces, never old text from
// deleted revisions, arbitrary binary strings or other streams of the container.
function wordText(raw){
  const {CFB}=require('xlsx')
  if(!raw.subarray(0,8).equals(compound))fail()
  const cfb=CFB.read(raw,{type:'buffer'})
  const stream=name=>Buffer.from(CFB.find(cfb,'/'+name)?.content||[])
  const main=stream('WordDocument')
  if(main.length<0x1aa||main.readUInt16LE(0)!==0xa5ec||main.readUInt16LE(2)<0xc1)fail()
  const flags=main.readUInt16LE(0x0a)
  if(flags&0x8100)fail()
  const table=stream(flags&0x0200?'1Table':'0Table')
  const cpEnd=main.readUInt32LE(0x4c),offset=main.readUInt32LE(0x1a2),size=main.readUInt32LE(0x1a6)
  if(!cpEnd||!size||offset+size>table.length)fail()
  if(cpEnd>MAX_CHARS)fail(tooLarge)
  const clx=table.subarray(offset,offset+size)
  let pos=0
  while(clx[pos]===1)pos+=3+clx.readUInt16LE(pos+1)
  if(clx[pos]!==2)fail()
  const length=clx.readUInt32LE(pos+1),count=(length-4)/12,base=pos+5
  if(!Number.isInteger(count)||count<1||count>MAX_CHARS||base+length>size||clx.readUInt32LE(base)!==0)fail()
  const segments=[],decoder=new TextDecoder('windows-1252')
  for(let i=0;i<count;i++){
    const start=clx.readUInt32LE(base+i*4),end=Math.min(cpEnd,clx.readUInt32LE(base+i*4+4))
    if(start>=cpEnd)break
    if(end<=start)fail()
    const encoded=clx.readUInt32LE(base+4*(count+1)+i*8+2)
    const ansi=Boolean(encoded&0x40000000),offset=(encoded&0x3fffffff)/(ansi?2:1)
    const limit=offset+(end-start)*(ansi?1:2)
    if(!Number.isInteger(offset)||limit>main.length)fail()
    segments.push(ansi?decoder.decode(main.subarray(offset,limit)):main.toString('utf16le',offset,limit))
  }
  return segments.join('').replace(/\x13[^\x14\x15]*\x14/g,'').replace(/[\r\x0b\x0c]/g,'\n').replace(/\x07/g,'\t').replace(/[\x00-\x08\x0e-\x1f]/g,'')
}
function checkZip(raw){
  const eocd=raw.lastIndexOf(Buffer.from('504b0506','hex'))
  if(eocd<0||raw.length-eocd>65557||raw.length-eocd<22)fail()
  const count=raw.readUInt16LE(eocd+10)
  if(count>4000)fail(tooLarge)
  let offset=raw.readUInt32LE(eocd+16),expanded=0
  for(let i=0;i<count;i++){
    if(offset+46>eocd||raw.readUInt32LE(offset)!==0x02014b50||raw.readUInt16LE(offset+8)&1)fail()
    expanded+=raw.readUInt32LE(offset+24)
    if(expanded>72*1024*1024)fail(tooLarge)
    offset+=46+raw.readUInt16LE(offset+28)+raw.readUInt16LE(offset+30)+raw.readUInt16LE(offset+32)
  }
}
function workbookText(raw){
  const xlsx=require('xlsx')
  if(raw[0]===0x50&&raw[1]===0x4b)checkZip(raw)
  else if(!raw.subarray(0,8).equals(compound))fail()
  const book=xlsx.read(raw,{type:'buffer',cellFormula:false,cellHTML:false,cellStyles:true,sheetRows:12001})
  const sheets=[]
  let total=0
  for(const [i,name] of book.SheetNames.entries()){
    if(book.Workbook?.Sheets?.[i]?.Hidden)continue
    const sheet=book.Sheets[name]
    if(!sheet?.['!ref'])continue
    const range=xlsx.utils.decode_range(sheet['!fullref']||sheet['!ref'])
    if(range.e.r>12000||(range.e.c-range.s.c+1)*(range.e.r-range.s.r+1)>600000)fail(tooLarge)
    const text=xlsx.utils.sheet_to_csv(sheet,{FS:'\t',blankrows:false,skipHidden:true,strip:true}).trim()
    if(!text)continue
    total+=text.length+name.length+4
    if(total>MAX_CHARS)fail(tooLarge)
    sheets.push(`【${name}】\n${text}`)
  }
  return sheets.join('\n\n')
}
function extract(body){
  const ext=String(body?.filename||'').split('.').pop().toLowerCase()
  if(!['doc','xls','xlsx'].includes(ext))fail()
  const data=String(body.file_data||'').split(',').at(-1)
  if(!data||data.length>Math.ceil(MAX_BYTES/3)*4)fail(tooLarge)
  const raw=Buffer.from(data,'base64')
  if(raw.length>MAX_BYTES)fail(tooLarge)
  const text=(ext==='doc'?wordText(raw):workbookText(raw)).trim()
  if(!text)fail()
  return {text}
}
let running=0
function parseOffice(body){
  if(running>=3)return Promise.resolve({error:'正在处理其他文档，请稍后重试。'})
  if(typeof body.file_data!=='string'||body.file_data.length>28*1024*1024)return Promise.resolve({error:tooLarge})
  return new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{studioFile:{filename:String(body.filename||'').slice(0,256),file_data:body.file_data}},resourceLimits:{maxOldGenerationSizeMb:196},env:{},execArgv:[]})
    running++
    const timer=setTimeout(()=>{resolve({error:'文档解析超时，请缩小文件。'});worker.terminate()},22000)
    worker.once('message',result=>resolve(result))
    worker.once('error',()=>resolve({error:invalid}))
    worker.once('exit',()=>{clearTimeout(timer);running--;resolve({error:invalid})})
  })
}
if(!isMainThread&&workerData?.studioFile){
  try{parentPort.postMessage(extract(workerData.studioFile))}
  catch(error){parentPort.postMessage({error:error.message===tooLarge?tooLarge:invalid})}
}
module.exports={parseOffice,extract}
