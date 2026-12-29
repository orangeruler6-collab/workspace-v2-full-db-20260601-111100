<template>
  <dialog ref="card" class="spring-wish" aria-labelledby="spring-title" @close="emit('close')" @click.self="card.close()">
    <article>
      <header>
        <SpringTrim />
        <button class="wish-close" type="button" aria-label="关闭新春祝福" @click="card.close()"><X :size="18" /></button>
        <span>乌萨奇给你拜年啦</span>
      </header>
      <UsagiSticker :key="wish.pose" :pose="wish.pose" :size="104" />
      <h2 id="spring-title">{{ wish.title }}</h2>
      <p>{{ wish.note }}</p>
      <footer>
        <button type="button" @click="index = (index + 1) % blessings.length"><RefreshCw :size="15"/>换一签</button>
        <button type="button" autofocus @click="card.close()">收下祝福</button>
      </footer>
    </article>
  </dialog>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue'
import { RefreshCw, X } from 'lucide-vue-next'
import SpringTrim from './SpringTrim.vue'
import UsagiSticker from './UsagiSticker.vue'
import { blessings } from '../utils/holidayDecor'
const emit = defineEmits(['close'])
const index = ref(Math.floor(Math.random() * blessings.length))
const wish = computed(() => blessings[index.value])
const card = ref(null)
onMounted(() => card.value.showModal())
</script>
<style scoped>
.spring-wish { width: min(394px,92vw); padding: 0; border: 1px solid #f7ce91; border-radius: 23px; margin: auto; color: #442c21; background: #fff9ed; box-shadow: 0 30px 100px #290b0d55; }
.spring-wish::backdrop { background: #24101273; backdrop-filter: blur(3px); }
article { text-align: center; padding-bottom: 26px; }
header { background: radial-gradient(ellipse at 50% 80%,#b04430,#862426); color: #ffe8be; position: relative; padding: 0 18px 54px; border-radius: 0 0 48% 48% / 0 0 16% 16%; }
header span { display: block; font: 560 14px/1.6 var(--ui-font-sans); letter-spacing: .14em; }
.spring-trim { height: 70px; max-width: 300px; }
.usagi-sticker { margin: -46px auto 0; position: relative; }
h2 { font: 700 32px/1.5 'STKaiti','KaiTi',serif; color: #922d24; letter-spacing: .16em; margin: 5px 0 7px; }
p { max-width: 270px; min-height: 56px; margin: auto; font-size: 15px; line-height: 1.85; text-wrap: balance; }
footer { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 18px; }
button { display: inline-flex; justify-content: center; align-items: center; gap: 6px; cursor: pointer; }
footer button { border: 1px solid #e2c396; border-radius: 10px; min-height: 40px; width: 115px; color: #853128; background: #fff8e7; font-size: 14px; font-weight: 600; }
footer button:last-child { background: #9e3429; color: #fff9ed; border-color: #9e3429; }
.wish-close { position: absolute; top: 10px; right: 10px; width: 32px; height: 32px; border: 0; border-radius: 50%; color: inherit; background: transparent; }
button:hover { filter: brightness(.93); }
button:focus-visible { outline: 2px solid #ba8332; outline-offset: 3px; }
</style>
