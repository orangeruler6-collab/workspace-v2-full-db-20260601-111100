(() => {
  'use strict';
  // Only the R83 cat can use WebGL. No paths or scripts come from ZIP metadata.
  function createPetModel(canvas, redraw) {
    let engine = null;
    let script = null;
    let loading = false;
    let failed = false;
    let lost = false;
    let wanted = false;
    let generation = 0;
    let releaseTimer;

    function loadBundle() {
      if (window.Hakimi3DEngine) return Promise.resolve();
      if (!script) script = new Promise((resolve,reject) => {
        const file = document.createElement('script');
        file.onload = () => window.Hakimi3DEngine ? resolve() : reject(new Error('模型引擎未就绪'));
        file.onerror = () => reject(new Error('模型引擎未加载'));
        file.src = '../hakimi3d/hakimi-3d-bundle.js';
        document.head.append(file);
      });
      return script;
    }
    async function loadModel() {
      const response = await fetch('../hakimi3d/Hakimi.glb');
      if (!response.ok) throw new Error('模型不可用');
      return response.arrayBuffer();
    }
    function release() {
      clearTimeout(releaseTimer);
      generation++;
      loading = false;
      canvas.hidden = true;
      try { engine?.destroy(); } catch {}
      engine = null;
    }
    function fallback() {
      release();
      script = null;
      failed = true;
      canvas.dataset.mode = 'poster';
    }
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      lost = true;
      fallback();
      redraw();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      lost = failed = false;
      redraw();
    });
    window.addEventListener('pagehide', release);
    async function load() {
      const id = ++generation;
      loading = true;
      canvas.dataset.mode = 'loading';
      let instance;
      try {
        if (!window.WebGL2RenderingContext || !canvas.getContext('webgl2', { alpha: true, antialias: true, stencil: true })) {
          throw new Error('WebGL2 不可用');
        }
        const [bytes] = await Promise.all([loadModel(), loadBundle()]);
        if (generation !== id) return;
        instance = window.Hakimi3DEngine.createPet3DController(canvas);
        if (!await instance.loadFromArrayBuffer(bytes)) throw new Error('模型解析失败');
        if (generation !== id) return;
        engine = instance;
        instance = null;
        loading = false;
        redraw();
      } catch {
        if (generation === id) {
          fallback();
          queueMicrotask(redraw);
        }
      } finally {
        try { instance?.destroy(); } catch {}
      }
    }
    function sync(cue) {
      if (!cue) {
        if (!wanted) return false;
        wanted = false;
        canvas.hidden = true;
        canvas.dataset.mode = 'paused';
        if (loading) release();
        else if (engine) {
          try { engine.stop(); } catch { release(); }
          releaseTimer = setTimeout(release, 15000);
        }
        failed = false;
        return false;
      }
      wanted = true;
      clearTimeout(releaseTimer);
      if (failed || lost || loading) return false;
      if (!engine) {
        void load();
        return false;
      }
      try {
        const running = engine.getStatus().running;
        const pose = cue.name === 'lift' ? 'lift' : ['type', 'editing'].includes(cue.name) ? 'type'
          : ['think', 'pomodoro'].includes(cue.name) ? 'think' : 'idle';
        engine.setScene(cue);
        engine.setState(pose, { immediate: !running });
        engine.setHover(cue.hovered);
        engine.setCheer(cue.name === 'done');
        if (!running) {
          canvas.hidden = false;
          if (!engine.start()) throw new Error('首帧不可用');
        }
        canvas.dataset.mode = 'live';
        canvas.dataset.scene = cue.name;
        return true;
      } catch {
        fallback();
        return false;
      }
    }
    return {
      sync,
      look(gx, gy, vx = 0, vy = 0) { if (wanted) engine?.setGaze({ gx, gy, vx, vy }); },
      poke() { if (wanted) engine?.triggerPoke?.(0, 0.7); },
    };
  }
  window.createPetModel = createPetModel;
})();
