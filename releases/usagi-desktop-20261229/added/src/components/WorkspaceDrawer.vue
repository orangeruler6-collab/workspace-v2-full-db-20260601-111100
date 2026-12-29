<template>
  <Teleport to="body">
    <div class="desk-shade" @click.self="$emit('dismiss')">
      <aside ref="surface" class="desk-drawer" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1"
        @keydown.esc.stop="$emit('dismiss')" @keydown.tab="keepFocus">
        <header><strong>{{ title }}</strong>
          <button type="button" aria-label="关闭侧栏" @click="$emit('dismiss')"><X :size="19"/></button>
        </header>
        <div class="drawer-body"><slot/></div>
        <footer v-if="$slots.footer"><slot name="footer"/></footer>
      </aside>
    </div>
  </Teleport>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { X } from 'lucide-vue-next'
import { keepDrawerFocus } from './drawerFocus.mjs'
defineProps({ title:String })
defineEmits(['dismiss'])
const surface = ref(null)
let opener = null
onMounted(() => {
  opener = document.activeElement
  surface.value?.focus({preventScroll:true})
})
onBeforeUnmount(() => {
  if (opener?.isConnected) opener.focus({preventScroll:true})
})
function keepFocus(event) {
  keepDrawerFocus(surface.value, event)
}
</script>

<style scoped>
.desk-shade {
  position:fixed; inset:0; display:flex; justify-content:flex-end; background:#1226384d; backdrop-filter:blur(2px);
  z-index:var(--ui-z-modal,10000); font-family:inherit; color:var(--text); text-align:left;
}
.desk-drawer {
  display:flex; flex-direction:column; height:100%; min-height:0; width:min(570px,94vw);
  background:var(--panel-bg,var(--ui-bg-card)); box-shadow:-14px 0 36px #0925411c; outline:none;
}
.desk-drawer > header,.desk-drawer > footer {
  display:flex; align-items:center; flex:none; gap:10px; padding:17px 23px;
}
.desk-drawer > header { border-bottom:1px solid var(--border); justify-content:space-between; }
.desk-drawer > header strong { font-size:18px; font-weight:680; }
.desk-drawer > header button { color:var(--text-dim); background:var(--ui-bg-surface-soft); cursor:pointer; border:none; border-radius:8px; display:grid; place-items:center; width:33px; height:33px; }
.desk-drawer > header button:hover { color:var(--primary); }
.desk-drawer > footer { border-top:1px solid var(--border); justify-content:flex-end; }
.drawer-body { flex:1; overflow:auto; overscroll-behavior:contain; padding:20px 23px 28px; font-size:14px; line-height:1.55; scrollbar-width:thin; }
@media (prefers-reduced-motion:no-preference) {
  .desk-drawer { animation:open-side .17s ease-out; }
  @keyframes open-side { from { transform:translateX(32px); opacity:.4; } }
}
</style>
