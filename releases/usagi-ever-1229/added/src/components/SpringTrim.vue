<template>
  <svg class="spring-trim" viewBox="0 0 374 62" preserveAspectRatio="xMidYMin meet" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient :id="uid + 'silk'" cx="50%" cy="41%" r="61%">
        <stop stop-color="#ffae68"/><stop offset=".53" stop-color="#f06342"/><stop offset="1" stop-color="#be3730"/>
      </radialGradient>
      <g :id="uid + 'lantern'" stroke="#f6ce81" stroke-width=".85">
        <path d="M0 -32V1M0 28V39" fill="none"/>
        <rect x="-6" width="12" height="31" rx="2" fill="#ffdb8b"/>
        <rect x="-16.7" y="3" width="33.4" height="25" rx="12" :fill="`url(#${uid}silk)`"/>
        <path d="M-4 3C-13 5 -13 26 -4 28M4 3C13 5 13 26 4 28M0 3V28" fill="none" opacity=".72"/>
        <circle cy="34" r="1.5" fill="#f29b59"/><path d="M0 36L-1.8 43L0 42L1.8 43Z" fill="#ffc67f"/>
      </g>
      <g :id="uid + 'flower'">
        <ellipse v-for="n in 5" :key="n" cy="-3.4" rx="2.9" ry="3.6" :transform="`rotate(${n*72})`" fill="currentColor"/>
        <circle r="2.1" fill="#f8bb67"/><circle r=".9" fill="#a53d33"/>
      </g>
      <g :id="uid + 'twig'" stroke-linecap="round">
        <g fill="none" stroke="#efbe79">
          <path d="M2 1Q26 7 50 8T99 21L114 19" stroke-width="1.5"/>
          <path d="M27 6L43 16L62 20M42 16L49 25M57 9L72 5L80 7M78 15L93 12M90 18L104 27"/>
        </g>
        <use :href="`#${uid}flower`" x="39" y="14" color="#ee7966"/>
        <use :href="`#${uid}flower`" x="54" y="22" color="#ffbf93"/>
        <use :href="`#${uid}flower`" x="83" y="11" color="#fab496"/>
        <use :href="`#${uid}flower`" transform="translate(104 24) scale(.7)" color="#ed8063"/>
        <g fill="#dea356"><circle cx="67" cy="25" r="1.9"/><circle cx="114" cy="19" r="2"/>
          <path d="M86 30q.4 5 4 5q-3.6 0-4 5q0-5-4-5q4 0 4-5M19 12q0 4 3 4q-3 0-3 4q0-4-3-4q3 0 3-4"/></g>
        <path d="M7 39h27c7 0 6-9 1-8c0-8-12-9-13-1c-6-3-10 6-2 6h12m-4 7h20m-37-7h4" fill="none" stroke="#f5c87d" opacity=".68"/>
      </g>
    </defs>
    <use :href="`#${uid}twig`"/><use :href="`#${uid}twig`" transform="translate(374 0) scale(-1 1)"/>
    <path d="M104 0Q187 40 270 0" fill="none" stroke="#e4ac67" stroke-width=".8"/>
    <g v-for="(position,i) in lights" :key="i" :transform="position">
      <use class="spring-light" :href="`#${uid}lantern`"/>
    </g>
    <path d="M154 35l1.4 4.6l4.6 1.4l-4.6 1.4L154 47l-1.4-4.6L148 41l4.6-1.4ZM220 35l1.4 4.6l4.6 1.4l-4.6 1.4L220 47l-1.4-4.6L214 41l4.6-1.4Z" fill="#d6974c"/>
  </svg>
</template>

<script setup>
import { getCurrentInstance } from 'vue'
const uid = `spring-${getCurrentInstance().uid}-`
const lights = ['translate(128 9) scale(.74)', 'translate(187 15)', 'translate(246 9) scale(.74)']
</script>

<style scoped>
.spring-trim { display: block; margin: auto; width: 100%; height: 100%; max-width: 380px; overflow: hidden; pointer-events: none; }
@media (prefers-reduced-motion: no-preference) {
  .spring-trim .spring-light { transform-origin: 0 -10px; }
  button:is(:hover,:focus-visible) .spring-trim .spring-light { animation: glow-swing 1.5s ease-in-out; }
  @keyframes glow-swing { 22% { transform: rotate(-6deg); } 52% { transform: rotate(4deg); } 80% { transform: rotate(-2deg); } }
}
</style>
