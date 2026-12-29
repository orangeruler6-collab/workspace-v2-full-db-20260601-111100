const colors=[
  ['#e3f5eb','#428269','#205c4b'],['#faeed7','#bf833a','#794b19'],
  ['#eee9ff','#8873c7','#5c449c'],['#fae7e2','#c88174','#863d3c'],['#e2f1fc','#648fbb','#254f83']
]
function wrap(value,width,limit=Infinity){
  const lines=[]
  let line='',length=0
  for(const char of String(value||'待补充').replace(/\s+/g,' ')){
    const delta=char.charCodeAt(0)<128 ? .57 : 1
    if(length+delta>width){
      if(lines.length+1===limit){line=line.slice(0,-1)+'…';break}
      lines.push(line);line='';length=0
    }
    line+=char;length+=delta
  }
  if(line)lines.push(line)
  return lines
}
export function diagramLayout(topic,sections,collapsed=[],full=false){
  let y=15
  const branches=sections.map((section,index)=>{
    const folded=collapsed.includes(section.id)
    const title=wrap(section.title,10,full?Infinity:3)
    const points=(folded?[]:section.points).map(point=>wrap(point,16,full?Infinity:2))
    const titleHeight=title.length*19+24
    const height=Math.max(titleHeight,points.reduce((sum,lines)=>sum+lines.length*16+14,0)-6)
    const middle=y+height/2
    let top=y
    const leaves=points.map(lines=>{
      const h=lines.length*16+8,node={lines,y:top,h,mid:top+h/2}
      top+=h+6
      return node
    })
    const result={id:section.id,index,folded,title,titleHeight,middle,leaves,color:colors[index%colors.length],count:section.points.length}
    y+=height+18
    return result
  })
  const root=wrap(topic,8,full?Infinity:4)
  const height=Math.max(125,y,root.length*20+50)
  return {width:612,height,root,rootH:root.length*20+26,branches}
}
