(() => {
  const root = document.documentElement;
  if (!root.hasAttribute('data-christmas-theme')) return;

  let initialized = false;
  function initChristmasDecorations() {
    if (initialized) return;
    if (root.dataset.workspaceTheme !== 'apple') return;
    initialized = true;

  const decorations = document.createElement('div');
  decorations.className = 'christmas-decorations';
  decorations.setAttribute('aria-hidden', 'true');
  document.body.append(decorations);

  let seed = 12325;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function canvas(className, width, height) {
    const element = document.createElement('canvas');
    element.className = className;
    element.width = width;
    element.height = height;
    decorations.append(element);
    return element.getContext('2d');
  }

  function dot(context, x, y, radius, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }

  function line(context, x, y, endX, endY, width, color) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(endX, endY);
    context.stroke();
  }

  function pine(context, x, y, length, angle, count = 18) {
    const colors = ['#1d453b', '#315e53', '#3d7667', '#518c7b', '#29584b', '#70998e'];
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    line(context, 0, 0, length, 0, 2.5, '#5d6b4f');
    for (let index = 0; index < count; index++) {
      const position = index / count;
      const base = position * length;
      const tip = base + 5 + random() * 10;
      const spread = (4 + random() * 12) * (1 - position * .65);
      for (const side of [-1, 1]) {
        line(context, base, 0, tip, side * spread, 1.1 + random() * 1.3,
          colors[Math.floor(random() * colors.length)]);
      }
      if (index % 3 === 0) line(context, base + 2, -spread * .55, tip, -spread,
        1.2, 'rgba(245,251,252,.84)');
    }
    context.restore();
  }

  function bauble(context, x, y, radius, palette) {
    const [light, middle, dark] = palette;
    context.save();
    context.shadowBlur = 5;
    context.shadowColor = '#31434a38';
    const gradient = context.createRadialGradient(x - radius * .36, y - radius * .42, 1, x, y, radius);
    gradient.addColorStop(0, light);
    gradient.addColorStop(.44, middle);
    gradient.addColorStop(1, dark);
    dot(context, x, y, radius, gradient);
    context.restore();
    context.fillStyle = '#bd9344';
    context.fillRect(x - radius * .29, y - radius - 3, radius * .58, 4);
    dot(context, x - radius * .35, y - radius * .34, radius * .13, '#ffffffcc');
  }

  function sparkle(context, x, y, radius, color) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x, y - radius);
    context.quadraticCurveTo(x + 1, y - 1, x + radius, y);
    context.quadraticCurveTo(x + 1, y + 1, x, y + radius);
    context.quadraticCurveTo(x - 1, y + 1, x - radius, y);
    context.quadraticCurveTo(x - 1, y - 1, x, y - radius);
    context.fill();
  }

  const red = ['#f89595', '#c8364b', '#7b2035'];
  const gold = ['#fff3be', '#d9a447', '#956b29'];
  const ice = ['#effaff', '#85a8be', '#537789'];
  const garland = canvas('christmas-garland', 740, 132);
  const swag = x => 27 + Math.sin(Math.PI * (x - 22) / 696) * 33;

  for (let x = 30; x <= 712; x += 9) {
    const branchLength = 18 + random() * 33;
    const direction = x < 370 ? Math.PI : 0;
    pine(garland, x, swag(x) + random() * 6, branchLength, direction - .15 - random() * .85);
    pine(garland, x, swag(x) + 2, branchLength * .84, direction + .14 + random() * .65);
  }

  for (let x = 40, index = 0; x < 713; x += 24, index++) {
    const y = swag(x) + 7 * Math.cos(index * .8);
    const color = ['#fcd778', '#db7082', '#9dd0c0'][index % 3];
    garland.save();
    garland.shadowColor = color;
    garland.shadowBlur = 7;
    dot(garland, x, y, 3.6, color);
    dot(garland, x, y, 1.3, '#fff8df');
    garland.restore();
    if (index % 4 === 1) {
      for (let berry = 0; berry < 3; berry++) {
        dot(garland, x + berry * 4, y - 10 + random() * 5, 2.7, '#b83448');
      }
      sparkle(garland, x + 14, y - 25, 6, '#dfb66c');
    }
  }

  for (const [index, x] of [116, 216, 314, 415, 519, 620].entries()) {
    const y = swag(x) + 17 + (index % 2) * 10;
    line(garland, x, swag(x), x, y - 6, 1, '#ba9559');
    bauble(garland, x, y, 8 + (index % 3), [red, gold, ice][index % 3]);
  }

  function addSnow(count, gust = false) {
    const snow = document.createDocumentFragment();
    for (let index = 0; index < count; index++) {
      const flake = document.createElement('i');
      const featured = index % (gust ? 3 : 6) === 0;
      flake.className = 'christmas-snow';
      flake.classList.toggle('christmas-snow-star', featured);
      flake.classList.toggle('christmas-snow-gust', gust);
      if (featured) flake.textContent = '❄';
      flake.style.setProperty('--snow-x', ((index + random()) * 100 / count).toFixed(2) + '%');
      flake.style.setProperty('--snow-duration', (gust ? 3 + random() * 2 : 8 + random() * 12).toFixed(2) + 's');
      flake.style.setProperty('--snow-delay', ((gust ? 1 : -20) * random()).toFixed(2) + 's');
      flake.style.setProperty('--snow-drift', (-34 + random() * 67).toFixed(1) + 'px');
      flake.style.setProperty('--snow-size', (featured ? 13 + random() * 10 : 2.5 + random() * 4.7).toFixed(1) + 'px');
      const rest = (100 * random()).toFixed(2);
      flake.style.setProperty('--snow-rest', rest + '%');
      flake.style.setProperty('--snow-y', rest + 'vh');
      flake.style.setProperty('--snow-opacity', (.63 + random() * .31).toFixed(2));
      snow.append(flake);
    }
    decorations.append(snow);
  }

  addSnow(124);

  const eggs = document.createElement('div');
  eggs.className = 'christmas-eggs';
  document.body.append(eggs);

  function surpriseButton(className, glyph, label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'christmas-surprise ' + className;
    button.textContent = glyph;
    button.setAttribute('aria-label', label);
    button.title = label;
    eggs.append(button);
    return button;
  }

  const star = surpriseButton('christmas-star-button', '✦', '点金星召一阵雪');
  const greeting = document.createElement('p');
  greeting.className = 'christmas-greeting';
  greeting.setAttribute('role', 'status');
  greeting.hidden = true;
  eggs.append(greeting);

  let snowTimer;
  let greetingTimer;

  function showGreeting(text, isStar) {
    clearTimeout(greetingTimer);
    greeting.classList.toggle('christmas-greeting-star', isStar);
    greeting.hidden = false;
    greeting.textContent = text;
    greetingTimer = setTimeout(() => { greeting.hidden = true; }, 3600);
  }

  star.addEventListener('click', () => {
    clearTimeout(snowTimer);
    decorations.querySelectorAll('.christmas-snow-gust').forEach(flake => flake.remove());
    addSnow(62, true);
    showGreeting('叮！雪来了。', true);
    snowTimer = setTimeout(() => {
      decorations.querySelectorAll('.christmas-snow-gust').forEach(flake => flake.remove());
    }, 5900);
  });

  function placeGarland() {
    const left = (document.querySelector('.workspace-path') || document.querySelector('.topbar-left'))?.getBoundingClientRect();
    const right = document.querySelector('.topbar-right')?.getBoundingClientRect();
    if (!left || !right) return;
    const gap = Math.max(0, right.left - left.right - 22);
    const center = (left.right + gap / 2 + 11) + 'px';
    decorations.style.setProperty('--garland-center', center);
    decorations.style.setProperty('--garland-width', Math.min(508, gap) + 'px');
    eggs.style.setProperty('--garland-center', center);
    star.dataset.noSpace = String(gap < 100);
  }

  const resize = new ResizeObserver(placeGarland);
  const app = document.getElementById('app');
  function observeTopbar() {
    const topbar = app.querySelector('.topbar');
    const controls = topbar?.querySelector('.topbar-right');
    if (!controls) return false;
    resize.observe(topbar);
    resize.observe(controls);
    const path = topbar.querySelector('.workspace-path');
    if (path) resize.observe(path);
    placeGarland();
    return true;
  }
  observeTopbar();
  const topbar = app.querySelector('.topbar');
  if (topbar) new MutationObserver(observeTopbar).observe(topbar, { childList: true });
  addEventListener('resize', placeGarland, { passive: true });
  }

  initChristmasDecorations();
  window.addEventListener('usagi:ui-style', (event) => {
    if (event?.detail?.style === 'apple') initChristmasDecorations();
  });
})();
