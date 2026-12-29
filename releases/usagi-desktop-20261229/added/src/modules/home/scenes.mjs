// These local-hour boundaries also supply the time ranges shown in the chooser.
// Keep day and night as IDs so existing pinned illustrations stay pinned.
const slots = [
  { id: 'day', start: 6, title: '山谷开拍', greeting: '上午好', alt: '乌萨奇戴着薄荷绿耳机，在山谷观景台举起场记板' },
  { id: 'lunch', start: 11, title: '湖畔干饭', greeting: '中午好', alt: '乌萨奇坐在湖边的格子野餐垫上抱着饭团吃，手边有便当和柠檬汽水' },
  { id: 'teatime', start: 14, title: '午后灵感', greeting: '下午好', alt: '乌萨奇坐在花窗边，举起新拍的照片，桌上放着草莓蛋糕' },
  { id: 'golden', start: 17, title: '追着晚霞', greeting: '傍晚好', alt: '海边晚霞映着小电车，乌萨奇举起相机拍摄夕阳' },
  { id: 'night', start: 19, title: '星夜剪辑', greeting: '晚上好', dark: true, alt: '乌萨奇戴着耳机，在星空下的木质观景台上剪辑视频' },
  { id: 'midnight', start: 23, title: '月光晚安', greeting: '夜深了', dark: true, alt: '乌萨奇在阁楼的月光下抱着星星入睡，盖着星星小被子' }
]

const clockText = hour => String(hour).padStart(2, '0') + ':00'
export const dayScenes = slots.map((scene, index) => ({
  ...scene, schedule: clockText(scene.start) + ' – ' + clockText(slots[(index + 1) % slots.length].start)
}))

export function sceneAt(hour, preference = 'auto') {
  const pinned = dayScenes.find(scene => scene.id === preference)
  if (pinned) return pinned
  const next = dayScenes.findIndex(scene => scene.start > hour)
  return dayScenes[next <= 0 ? dayScenes.length - 1 : next - 1]
}

export function scenePreference(value) {
  return dayScenes.some(scene => scene.id === value) ? value : 'auto'
}
