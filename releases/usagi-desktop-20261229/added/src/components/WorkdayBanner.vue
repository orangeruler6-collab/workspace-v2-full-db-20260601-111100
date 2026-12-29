<template>
  <header class="workday-banner" :class="{ night: scene.dark }" :data-scene="scene.id" aria-label="今日工作概览">
    <div class="valley-art" :style="{ backgroundImage: 'url(' + illustrations[scene.id] + ')' }" aria-hidden="true">
      <div class="starfield">
        <svg v-for="([x,y,size],i) in stars" :key="i" class="sky-star" :class="{ amber: i % 3 === 1 }"
          :style="{ left: x + '%', top: y + '%', width: size + 'px', animationDelay: (-i * .61) + 's' }"
          viewBox="0 0 32 32" fill="currentColor">
          <path d="M16 1 C17.5 1 18 7.6 20.6 10.6 S31 14.6 31 16 S23.4 18.7 20.7 21.3 S17.4 31 16 31 S14 24 11 21 S1 17.5 1 16 S8.8 13.4 11.2 10.4 S14.7 1 16 1Z"
            stroke="#fffcee" stroke-width="1.6"/>
        </svg>
      </div>
    </div>
    <div class="today-copy">
      <div class="day-info">
        <time :datetime="now.toISOString()"><CalendarDays :size="15" />{{ dateLabel }}</time>
        <button type="button" class="scene-choice" aria-haspopup="dialog" aria-label="切换首页插画"
          :title="(automatic ? '按时间切换插画' : '已固定插画') + ' · ' + scene.title" @click="openScenes">
          <Clock3 v-if="automatic" :size="13" /><Pin v-else :size="13" />
          {{ scene.title }}<ChevronDown :size="14" />
        </button>
      </div>
      <h1>{{ greeting }}，<span>{{ name }}</span></h1>
      <div class="day-summary" aria-live="polite">
        <button type="button" @click="emit('focus', 'priority')"><Star :size="15" fill="currentColor" />重要事项 <b>{{ important }}</b></button>
        <i></i>
        <button type="button" @click="emit('focus', 'todo')"><CircleCheck :size="16" />待办 <b>{{ pending }}</b></button>
        <template v-if="due"><i></i><span class="due">今天到期 {{ due }} 项</span></template>
      </div>
    </div>
    <button class="expand-scene" type="button" :title="'查看完整插画 · ' + scene.title" aria-label="查看完整插画" @click="picture.showModal()">
      <Expand :size="16" />
    </button>
    <dialog ref="chooser" class="scene-chooser" aria-labelledby="scenes-title" @click.self="chooser.close()" @close="choosing = false">
      <section v-if="choosing">
        <header>
          <h2 id="scenes-title"><Images :size="20" />乌萨奇的一天</h2>
          <button type="button" class="close-gallery" aria-label="关闭插画选择" @click="chooser.close()"><X :size="18" /></button>
        </header>
        <button type="button" class="auto-scene" :aria-pressed="automatic" aria-label="按时间切换插画" @click="select('auto')">
          <Clock3 :size="20" />
          <span><strong>跟随时间</strong><small>按电脑时间自动切换，目前是「{{ current.title }}」</small></span>
          <span class="auto-state"><Check v-if="automatic" :size="16" />{{ automatic ? '使用中' : '开启' }}</span>
        </button>
        <div class="gallery-label">固定一张喜欢的插画</div>
        <div class="scene-grid">
          <button v-for="slot in dayScenes" :key="slot.id" type="button" :aria-label="slot.title"
            :aria-pressed="preference === slot.id" @click="select(slot.id)">
            <img :src="illustrations[slot.id]" :alt="slot.alt" />
            <span><strong>{{ slot.title }}</strong><small>{{ slot.schedule }}</small></span>
            <span v-if="preference === slot.id" class="pin-mark"><Pin :size="14" />已固定</span>
          </button>
        </div>
      </section>
    </dialog>
    <dialog ref="picture" class="full-illustration" :aria-label="'乌萨奇 · ' + scene.title" @click.self="picture.close()">
      <img :src="illustrations[scene.id]" :alt="scene.alt" />
      <button type="button" aria-label="关闭插画" @click="picture.close()"><X :size="20" /></button>
    </dialog>
  </header>
</template>

<script setup>
import { computed, nextTick, ref } from 'vue'
import { CalendarDays, Check, ChevronDown, CircleCheck, Clock3, Expand, Images, Pin, Star, X } from 'lucide-vue-next'
import { dayScenes, sceneAt, scenePreference } from '../modules/home/scenes.mjs'
import { illustrations } from './workdayIllustrations'

const props = defineProps({ owner: String, name: String, now: Date, important: Number, pending: Number, due: Number })
const emit = defineEmits(['focus'])
const picture = ref(null)
const chooser = ref(null)
const choosing = ref(false)
const key = 'usagi:home:scene:v1:' + props.owner
const preference = ref('auto')
try {
  preference.value = scenePreference(localStorage.getItem(key))
} catch { /* Session-only preference when storage is unavailable. */ }
async function openScenes() {
  choosing.value = true
  await nextTick()
  chooser.value?.showModal()
}
function select(id) {
  preference.value = id
  try { localStorage.setItem(key, id) } catch { /* Keep the scene for this visit. */ }
  chooser.value?.close()
}
const automatic = computed(() => preference.value === 'auto')
const current = computed(() => sceneAt(props.now.getHours()))
const greeting = computed(() => current.value.greeting)
const scene = computed(() => sceneAt(props.now.getHours(), preference.value))
const stars = [[20,26,19],[23,17,13],[28,31,11],[54,20,16],[88,24,18],[90,36,12]]
const dateLabel = computed(() => props.now.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }) +
  '  ' + props.now.toLocaleDateString('zh-CN', { weekday: 'long' }))
</script>

<style scoped>
.workday-banner {
  --day-height: clamp(180px, 23vh, 250px);
  height: var(--day-height); flex: none; position: relative; isolation: isolate;
  background: linear-gradient(115deg,#fff7e7 10%,#fff2d8 46%,#eff6eb);
  box-shadow: inset 0 0 0 1px #9953230d; overflow: hidden; color: #332c26;
  display: flex; align-items: center; border-radius: 17px;
}
.valley-art {
  position: absolute; pointer-events: none; z-index: -1; inset: 0 0 0 auto; width: min(80%, calc(var(--day-height) * var(--frame,3.84)));
  mask-image: linear-gradient(to right, transparent, #000 26%);
  background-position: right center; background-size: cover; background-repeat: no-repeat;
}
.starfield { position: absolute; inset: 0; }
.sky-star { position: absolute; display: block; color: #239c74; filter: drop-shadow(0 1px 3px #8a693433); }
.sky-star.amber { color: #eea551; }
.today-copy { position: relative; display: grid; gap: 10px; padding-inline: clamp(23px, 2.35vw, 42px); max-width: 49%; }
time,.day-summary,.day-summary button { display: flex; align-items: center; }
time { gap: 7px; white-space: pre; font-size: 14px; color: #715b4b; font-variant-numeric: tabular-nums; }
h1 { font-size: clamp(25px, 2.05vw, 34px); font-weight: 680; line-height: 1.4; letter-spacing: -.025em; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.day-summary { gap: 15px; flex-wrap: wrap; color: #574a3d; font-size: 14px; }
button { background: none; color: inherit; font: inherit; cursor: pointer; padding: 0; border: 0; }
button:focus-visible { outline: 2px solid #954614; outline-offset: 3px; border-radius: 7px; }
.day-summary button { gap: 7px; height: 28px; white-space: nowrap; }
.day-summary button:hover { color: #08695b; }
.day-summary svg { color: #158266; }
.day-summary button:first-child svg { color: #d47b24; }
.day-summary b { color: #30251e; font-size: 17px; font-weight: 650; }
.day-summary i { width: 1px; background: #91755650; height: 14px; }
.due { color: #ab492d; }
.night { color: #fff; background: linear-gradient(120deg,#0d2941, #104268 53%, #185277); }
.night time,.night .day-summary { color: #d4e8f7; }
.night .day-summary b { color: white; }
.night .day-summary i { background: #b6d5e960; }
.night .day-summary button:hover,.night .day-summary svg,.night .sky-star { color: #87f3d6; }
.night .sky-star.amber,.night .day-summary button:first-child svg,.night .due { color: #ffcf86; }
.night button:focus-visible { outline-color: #ffcf86; }
.workday-banner[data-scene=lunch] {
  background:linear-gradient(115deg,#fff4cc,#f4ffeb 42%,#dcf9ec);
}
.workday-banner[data-scene=teatime] { background:linear-gradient(110deg,#fff4e5,#ffebe6 40%,#ffe5dc); }
.workday-banner[data-scene=golden] { background:linear-gradient(115deg,#fff0d9,#ffdfc7 42%,#ffdbbc); }
.workday-banner[data-scene=midnight] { background:linear-gradient(120deg,#212148,#343e7f 53%,#505995); }
.workday-banner[data-scene=lunch] .valley-art { --frame:3.67; background-position: right 72%; }
.workday-banner[data-scene=teatime] .valley-art { --frame:3.7; background-position: right 68%; }
.workday-banner[data-scene=golden] .valley-art { --frame:3.91; background-position: right 65%; }
.workday-banner[data-scene=midnight] .valley-art { --frame:3.46; }
.day-info,.scene-choice { display:flex; align-items:center; gap:12px; }
.scene-choice {
  background:#ffffff99; border-radius:999px; color:#755339; padding:5px 9px;
  font-size:12px; line-height:1.3; border:1px solid #9458372e; gap:5px; white-space:nowrap;
}
.scene-choice:hover { background:#fffefa; border-color:#ca854f; }
.night .scene-choice { background:#fff2; border-color:#fff4; color:#fff; }
.night .scene-choice:hover { background:#fff4; }
.expand-scene,.full-illustration button {
  position:absolute; right:12px; top:12px; display:grid; place-items:center; width:32px; height:32px;
  border-radius:10px; background:#fffdf1e8; color:#603c25; box-shadow:0 2px 8px #38211521;
}
.expand-scene { opacity:0; transition:opacity .16s; }
.workday-banner:hover .expand-scene,.expand-scene:focus-visible { opacity:1; }
@media (hover:none) { .expand-scene { opacity:1; } }
.scene-chooser {
  width:min(840px,94vw); max-height:90dvh; background:var(--bg-card); padding:0; margin:auto;
  color:var(--text); border:1px solid var(--border); box-shadow:var(--shadow-lg);
  border-radius:22px; font-size:14px; text-align:left; scrollbar-width:thin;
}
.scene-chooser::backdrop { background:#2d1c165e; backdrop-filter:blur(5px); }
.scene-chooser section { padding:22px 24px 24px; }
.scene-chooser header,.scene-chooser h2,.auto-scene,.scene-grid button span,.close-gallery {
  display:flex; align-items:center; gap:10px;
}
.scene-chooser header { justify-content:space-between; margin-bottom:16px; }
.scene-chooser h2 { font-size:19px; font-weight:700; margin:0; }
.scene-chooser h2 svg { color:var(--primary); }
.scene-chooser .close-gallery { justify-content:center; width:32px; height:32px; border-radius:50%; background:var(--surface2); }
.scene-chooser button:focus-visible { outline-color:var(--primary); }
.auto-scene,.scene-grid button { text-align:left; border-radius:15px; border:1px solid var(--border); background:var(--surface); }
.auto-scene { width:100%; padding:13px 16px; gap:13px; }
.auto-scene svg { color:var(--primary); flex:none; }
.auto-scene span:first-of-type { display:grid; gap:3px; }
.scene-chooser small { font-size:12px; color:var(--text-muted); font-variant-numeric:tabular-nums; }
.auto-scene .auto-state { display:flex; align-items:center; gap:5px; font-size:13px; margin-left:auto; color:var(--primary); font-weight:600; }
.gallery-label { color:var(--text-dim); font-weight:600; margin:22px 0 12px; }
.scene-grid { display:grid; gap:16px; grid-template-columns:repeat(3,minmax(0,1fr)); }
.scene-grid button { overflow:hidden; position:relative; transition:box-shadow .16s,border-color .16s; }
.scene-grid button:hover,.auto-scene:hover { border-color:var(--border-bright); box-shadow:var(--shadow); }
.scene-grid button[aria-pressed=true],.auto-scene[aria-pressed=true] { background:var(--accent-soft); border-color:var(--border-bright); }
.scene-grid img { width:100%; display:block; aspect-ratio:1.95; object-fit:cover; object-position:right center; }
.scene-grid button span { padding:11px 12px; justify-content:space-between; gap:4px; }
.scene-grid button .pin-mark {
  position:absolute; top:8px; left:8px; border-radius:20px; padding:4px 9px; font-size:12px;
  color:var(--text); background:var(--bg-card); box-shadow:var(--shadow);
}
@media (max-width:790px) { .scene-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
.full-illustration { margin: auto; width: min(94vw, 1900px); border: none; padding: 0; border-radius: 16px; }
.full-illustration img { display: block; width: 100%; max-height: 90vh; object-fit: contain; height: auto; }
.full-illustration::backdrop { background: #080f18bc; backdrop-filter: blur(7px); }
@media (prefers-reduced-motion: no-preference) {
  .sky-star { animation: glint 4.6s ease-in-out infinite; }
}
@keyframes glint { 0%,100% { transform: scale(.7) rotate(-6deg); opacity: .6; } 45% { transform: scale(1.12) rotate(9deg); opacity: 1; } }

@container workspace (max-width: 960px) {
  .today-copy { max-width: 62%; }
  .valley-art { width: min(72%, calc(var(--day-height) * var(--frame, 3.84))); }
  .day-summary { gap: 9px; }
}
</style>
