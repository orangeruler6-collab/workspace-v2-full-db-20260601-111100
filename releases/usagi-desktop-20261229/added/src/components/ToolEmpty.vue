<template>
  <div class="tool-void" :data-tone="tone">
    <div class="tool-art" aria-hidden="true">
      <div class="tool-rings"></div>
      <span class="tool-page"><i></i><i></i><i></i><i></i></span>
      <span class="tool-preview"><component :is="icon" :size="33" :stroke-width="1.75" /></span>
      <Sparkle class="tool-shine" :size="19" fill="currentColor" />
      <Sparkle class="tool-shine second" :size="13" fill="currentColor" />
    </div>
    <strong>{{ title }}</strong><p>{{ note }}</p>
    <slot />
  </div>
</template>
<script setup>
import { Sparkle } from 'lucide-vue-next'
defineProps({ icon: [Object,Function], title: String, note: String, tone: String })
</script>
<style scoped>
.tool-void { --ink:#138b79; color:var(--text); text-align:center; padding:27px; display:flex; flex:1; align-items:center;
  flex-direction:column; justify-content:center; min-height:200px; }
.tool-void[data-tone=amber] { --ink:#d38323; }
.tool-void[data-tone=blue] { --ink:#527ed2; }
.tool-art { position:relative; width:158px; height:110px; display:grid; place-items:center; margin-bottom:15px; }
.tool-rings { width:125px; height:85px; border-radius:50%; transform:rotate(-16deg); background:color-mix(in srgb,var(--ink) 7%,transparent);
  outline:1px dashed color-mix(in srgb,var(--ink) 32%,transparent); outline-offset:8px; }
.tool-page, .tool-preview { position:absolute; display:flex; align-items:flex-start; flex-direction:column; gap:7px; background:white;
  border-radius:10px; box-shadow:0 5px 12px #26354812; color:var(--ink); border:1px solid color-mix(in srgb,var(--ink) 34%,white); }
.tool-page { width:65px; height:79px; top:9px; left:68px; transform:rotate(13deg); padding:15px 10px; }
.tool-page i { width:100%; border-radius:4px; height:4px; background:color-mix(in srgb,var(--ink) 21%,white); }
.tool-page i:first-child { width:65%; background:var(--ink); }
.tool-preview { display:grid; place-items:center; top:34px; left:27px; transform:rotate(-9deg); width:76px; height:55px;
  color:white; background:linear-gradient(145deg,color-mix(in srgb,var(--ink) 72%,white),var(--ink)); border:2px solid white; }
.tool-shine { position:absolute; inset:5px auto auto 29px; color:var(--ink); }
.tool-shine.second { inset:auto 12px 13px auto; color:#ecac48; }
.tool-void strong { font-size:17px; line-height:1.45; font-weight:640; }
.tool-void p { color:var(--text-muted); font-size:14px; line-height:1.7; max-width:320px; margin:7px 0 0; }
</style>
