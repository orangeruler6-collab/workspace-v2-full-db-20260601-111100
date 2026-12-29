export const creationStarters = [
  {
    title: '视频封面', ratio: '16:9', layout: 'wide',
    description: '设计一张横版视频封面。主角放在右侧三分之一处，用清晰的轮廓和明暗对比突出动作，左侧留出干净的标题区。背景保留场景线索，缩小后仍能看清主体。不要直接添加文字。'
  },
  {
    title: '竖版海报', ratio: '9:16', layout: 'portrait',
    description: '设计一张竖版活动海报。主体在画面中间偏下，前景与背景有明确的层次，顶部留出活动名的位置，底部预留日期与说明的空间。画面只保留一处视觉焦点，不添加文字。'
  },
  {
    title: '故事分镜', ratio: '16:9', layout: 'story',
    description: '用两行两列的四格分镜讲清一个连续动作。第一格用远景交代地点，第二格用中景表现动作，第三格特写关键细节，第四格定格结果。四格中的人物造型、道具、光线和运动方向保持一致，画面之间用细白边分隔，不要字幕。'
  },
  {
    title: '场景背景', ratio: '21:9', layout: 'panorama',
    description: '绘制一张超宽幅场景背景。近景有少量点缀，中景展示环境，远景柔和淡出。让光线从画面右侧进入，左侧留出浅色、低对比度的空白区域，便于叠加内容。画面中不要出现文字、边框或水印。'
  }
]

// Swap a previous template only if its text is still intact. Keep edits and asset tokens verbatim.
export function promptWithStarter(prompt, starter) {
  const draft = String(prompt || '').trimEnd()
  const previous = creationStarters.find(item => draft === item.description || draft.endsWith('\n' + item.description))
  const base = previous ? draft.slice(0, -previous.description.length).trimEnd() : draft
  return base ? base + '\n' + starter.description : starter.description
}

export function filterArtwork(items, query) {
  const needle = String(query || '').trim().toLowerCase()
  if (!needle) return items
  return items.filter(item => [item.name, item.prompt, item.username, item.ratio, item.model]
    .some(field => String(field || '').toLowerCase().includes(needle)))
}
