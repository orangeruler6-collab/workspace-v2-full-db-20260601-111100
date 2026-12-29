<template>
  <div class="creation-start">
    <div class="painting">
      <div class="painting-copy">
        <h2>今天想画什么？</h2>
        <p>写下画面，或用一张参考图开始。</p>
        <div>
          <button type="button" class="add-photo" @click="$emit('choose-file')"><ImagePlus :size="17" />上传参考图</button>
          <button type="button" @click="$emit('library')"><Images :size="16" />从素材库选</button>
        </div>
      </div>
    </div>
    <div class="starter-title">
      <h3>常用构图</h3>
      <span>点选后填入提示词和比例，可继续编辑</span>
    </div>
    <div class="starters">
      <button v-for="starter in creationStarters" :key="starter.layout" type="button"
        :class="['starter', starter.layout]" :title="starter.description"
        @click="$emit('apply', starter)">
        <span class="preview" aria-hidden="true">
          <i v-for="i in starter.layout === 'story' ? 4 : 1" :key="i"></i>
        </span>
        <span class="starter-copy"><strong>{{ starter.title }}</strong><small>{{ starter.ratio }}</small></span>
        <ArrowUpRight class="apply-symbol" :size="16"/>
      </button>
    </div>
  </div>
</template>
<script setup>
import { ArrowUpRight, ImagePlus, Images } from 'lucide-vue-next'
import { creationStarters } from './creationStarters.mjs'
defineEmits(['choose-file','library','apply'])
</script>
<style scoped>
.creation-start {
  width:100%; max-width:var(--art-width); margin:auto; flex-shrink:0;
  color:var(--iw-text,var(--text)); text-align:left;
}
.painting {
  display:flex; align-items:center; position:relative; aspect-ratio:3.9; min-height:182px;
  max-height:clamp(190px,31vh,385px); overflow:hidden; isolation:isolate; border-radius:19px;
  border:1px solid #24668614; background:#f7f5ee url('../../assets/workspace/usagi-painter.webp') right 54% / cover no-repeat;
}
.painting::before { content:""; position:absolute; inset:0; background:linear-gradient(90deg,#fffaf1a6,#fffdf366 28%,transparent 52%); z-index:-1; }
.painting-copy { padding:clamp(20px,3.1vw,55px); }
.painting h2 { margin:0; color:#202f36; font-size:clamp(26px,2.35vw,40px); line-height:1.32; letter-spacing:.01em; font-weight:760; }
.painting p { margin:8px 0 25px; color:#496066; font-size:clamp(14px,1.06vw,18px); line-height:1.6; }
.painting-copy > div { display:flex; align-items:center; flex-wrap:wrap; gap:10px; }
.creation-start .painting-copy button {
  display:flex; align-items:center; gap:7px; border-radius:10px; border:1px solid #d9e4e6; color:#20565b; background:#fffe;
  font-weight:600; font-size:14px; padding:9px 14px; height:39px; cursor:pointer; box-shadow:0 3px 6px #192e4005;
}
.creation-start .painting-copy button.add-photo { background:#087c73; color:white; border-color:#087c73; box-shadow:0 3px 12px #087c7327; }
.creation-start .painting-copy button:hover { filter:brightness(.96); }
html[data-ui-style=studio] .creation-start .painting h2 { color:var(--text); }
html[data-ui-style=studio] .creation-start .painting p { color:var(--text-dim); }
html[data-ui-style=studio] .creation-start .painting-copy button {
  border-color:var(--border-mid); color:var(--text-dim);
}
html[data-ui-style=studio] .creation-start .painting-copy button.add-photo {
  color:var(--butter-ink); background:var(--butter); border-color:var(--butter-edge); box-shadow:var(--butter-shadow);
}
.starter-title { display:flex; align-items:baseline; flex-wrap:wrap; gap:10px; margin:clamp(16px,2.8vh,30px) 0 13px; }
.starter-title h3 { margin:0; font-weight:710; line-height:1.5; font-size:16px; }
.starter-title span { font-size:12px; color:var(--iw-muted); line-height:1.5; }
.starters { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:clamp(9px,1.1vw,19px); }
.creation-start .starter {
  --sky:#cef2ec; --near:#339482; --far:#73bdac; --sun:#fff8bd;
  display:flex; position:relative; align-items:center; gap:clamp(8px,1.1vw,18px); min-width:0; width:100%;
  background:var(--surface,var(--panel-bg)); border:1px solid var(--border); border-radius:14px; box-shadow:0 2px 6px #18395603;
  padding:clamp(12px,1.2vw,21px); text-align:left; cursor:pointer;
  transition:border-color .16s, box-shadow .16s, transform .16s;
}
.creation-start .starter.portrait { --sky:#ffebd0; --near:#de8751; --far:#f3b373; --sun:#fff9de; }
.creation-start .starter.story { --sky:#e4e6ff; --near:#7872bc; --far:#afa4e3; --sun:#fff0c6; }
.creation-start .starter.panorama { --sky:#d2e6ff; --near:#4384c9; --far:#90b6e7; --sun:#fff6cf; }
.creation-start .starter:hover,.creation-start .starter:focus-visible {
  border-color:var(--near); transform:translateY(-2px); box-shadow:0 5px 16px #142d4810;
}
.creation-start .starter .preview { display:grid; place-items:center; width:54px; height:47px; flex:none; }
.preview i {
  width:100%; aspect-ratio:1.6; border-radius:6px; display:block;
  background:
   linear-gradient(149deg,transparent 58%,var(--near) 59%) bottom,
   radial-gradient(ellipse 80% 75% at 8% 112%,var(--far) 98%,transparent 100%),
   radial-gradient(circle at 70% 31%,var(--sun) 10%,transparent 11%),
   linear-gradient(163deg,var(--sky),color-mix(in srgb,var(--sky) 60%,white));
  box-shadow:0 3px 8px color-mix(in srgb,var(--near) 10%,transparent);
}
.portrait .preview i { aspect-ratio:9/14; width:auto; height:100%; }
.panorama .preview i { aspect-ratio:2.23; }
.creation-start .starter.story .preview { grid-template-columns:1fr 1fr; grid-template-rows:auto auto; gap:3px; align-content:center; }
.story .preview i { border-radius:3px; }
.story .preview i:nth-child(2),.story .preview i:nth-child(3) { transform:scaleX(-1); }
.starter-copy strong,.starter-copy small { display:block; }
.starter-copy strong { color:var(--text); font-size:15px; font-weight:650; white-space:nowrap; }
.starter-copy small { font-size:13px; font-variant-numeric:tabular-nums; margin-top:4px; color:var(--iw-muted); }
.apply-symbol { position:absolute; right:12px; top:13px; color:var(--iw-muted); opacity:.6; }
.starter:hover .apply-symbol { color:var(--near); opacity:1; }
@container image-studio (max-width:930px) {
 .creation-start .starter { gap:9px; }
 .creation-start .starter .preview { width:42px; height:40px; }
 .apply-symbol { display:none; }
 .painting-copy { padding:24px; }
}
@container image-studio (max-width:680px) {
 .starters { grid-template-columns:repeat(2,minmax(0,1fr)); }
 .painting::before { background:linear-gradient(90deg,#fffdf2f5 23%,#fffdf293 55%,transparent); }
}
@media (max-height:780px) {
 .painting { max-height:29vh; min-height:152px; }
 .painting-copy { padding-block:14px; }
 .painting h2 { font-size:26px; }
 .painting p { margin:6px 0 15px; }
 .starter-title { margin:14px 0 9px; }
 .creation-start .starter { padding-block:10px; }
}
@media (prefers-reduced-motion:reduce) {
 .creation-start .starter:is(:hover,:focus-visible) { transform:none; }
}
</style>
