export function keepDrawerFocus(root, event) {
  if (!root) return
  const targets = Array.from(root.querySelectorAll('button, input, select, textarea, summary, [tabindex], a[href]'))
    .filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length)
  const before = event.shiftKey
  if (!targets.length || (document.activeElement !== root && document.activeElement !== (before ? targets[0] : targets.at(-1)))) return
  event.preventDefault()
  const target = before ? targets.at(-1) : targets[0]
  target.focus()
}
