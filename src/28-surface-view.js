/* ============================ ST-VIEW-002 ============================ */
/* Поверхность над «Гагаринской» — отдельная длинная сцена SURF (как «Дворы»): завал · рабочий вход в метро ·
   длинный дом · проход «Во дворы» · торцевой дом · заброшенный павильон · завал. Гибрид: панорама-картинка
   (data URI из src/29-stview-art.js, подготовка tools/art/prep_stview.py из art/ST-ART-001) + Canvas-дорога.
   Композиция и масштаб — с утверждённого рисунка: панорама слева на ART_X0, этаж ≈ 64 px (Глеб 40 px).
   Резерв: пока картинка не декодирована, при ошибке или с ?surf=proc — процедурная заглушка. */
const ART_X0 = 70;                    // мировой x левого края панорамы (двери: x = ART_X0 + src·K; см. CONFIG.SCENES.SURF и tools/art/prep_stview.py)
const ART_GROUND = 239;              // строка линии земли внутри panorama.png (meta.ground при текущем K) → GROUND_Y

const SurfArt = {
  state: 'idle', imgs: null, ms: 0, error: '', WAIT_MS: 10000,
  start() {
    if (this.state !== 'idle') return;
    if (/[?&]surf=proc(?:&|$)/.test(location.search) || typeof Image === 'undefined' || typeof STVIEW_ART_SRC === 'undefined') { this.state = 'off'; return; }
    this.state = 'loading';
    const t0 = performance.now();
    setTimeout(() => { if (this.state === 'loading') { this.state = 'failed'; this.error = 'timeout'; console.warn('ST-VIEW: панорама не успела загрузиться, заглушка'); this.swap(); } }, this.WAIT_MS);
    const sources = { ...STVIEW_ART_SRC, sky: S1_ART_SRC.sky };
    Promise.all(Object.entries(sources).map(([k, src]) => {
      const im = new Image(); im.src = src;
      return (im.decode ? im.decode() : new Promise((ok, no) => { im.onload = ok; im.onerror = no; })).then(() => [k, im]);
    })).then(list => {
      if (this.state !== 'loading') return;
      this.imgs = Object.fromEntries(list); this.state = 'ready'; this.ms = Math.round(performance.now() - t0); this.swap();
    }).catch(e => { if (this.state !== 'loading') return; this.state = 'failed'; this.error = String(e && e.message || e); console.warn('ST-VIEW: панорама не загрузилась, заглушка', e); this.swap(); });
  },
  /** Какая поверхность нужна: картинка / процедурная заглушка (резерв). */
  kind() { return this.state === 'ready' ? 'art' : 'proc'; },
  /** SURF уже в кэше сцен другого вида — пересобрать на месте; иначе соберётся при входе. */
  swap() {
    const old = Scene.cache.get('SURF');
    if (!old || old.kind === this.kind()) return;
    const w = buildOutdoor('SURF');
    Scene.cache.set('SURF', w); Scene.builds++;
    if (old.canvases) for (const c of old.canvases) { c.width = 0; c.height = 0; }
  },
};

/** Поверхность SURF из панорамы: слой зданий (картинка) + Canvas мокрая дорога + передний план. Слои {c, p, y0} как в S1. */
function buildSurfaceArtScene(I) {
  const t0 = performance.now(), sc = CONFIG.SCENES.SURF, W = sc.W, TOP = CONFIG.STREET.TOP, GY = GROUND_Y;
  const ctx = c => { const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; return g; };
  const rng = makeRng(1402);

  const width = W + 1;                                                    // дополнительный столбец кадрового буфера
  const pano = I.panorama, right = ART_X0 + pano.width, artTop = GY - ART_GROUND - TOP, fade = 8;
  const sky = makeCanvas(width, -TOP + 1), gs = ctx(sky);
  gs.drawImage(I.sky, 0, 0, width, GY - TOP + 1);
  const bC = makeCanvas(width, pano.height), gb = ctx(bC);
  // Продление существующего рисунка за завалами. Положение исходной панорамы не меняется.
  gb.save();
  gb.translate(ART_X0, 0);
  gb.scale(-1, 1);
  gb.drawImage(pano, 0, 0, ART_X0, pano.height, 0, 0, ART_X0, pano.height);
  gb.restore();
  const tail = width - right;
  gb.save();
  gb.translate(width, 0);
  gb.scale(-1, 1);
  gb.drawImage(pano, pano.width - tail, 0, tail, pano.height, 0, 0, tail, pano.height);
  gb.restore();
  gb.drawImage(pano, ART_X0, 0);
  const topBlend = gb.createLinearGradient(0, 0, 0, fade);
  topBlend.addColorStop(0, 'transparent'); topBlend.addColorStop(1, '#fff');
  gb.globalCompositeOperation = 'destination-in';
  gb.fillStyle = topBlend; gb.fillRect(0, 0, width, pano.height);
  gb.globalCompositeOperation = 'source-over';
  const background = { c: sky, p: 0.06, y0: TOP };
  const buildings = { c: bC, p: 1, y0: TOP + artTop };

  // ---------- игровая плоскость (1): мокрый асфальт, бордюр, лужи, мусор, трава под ногами ----------
  const pc = makeCanvas(width, -TOP + 1), g = ctx(pc); g.setTransform(1, 0, 0, 1, 0, -TOP);
  g.drawImage(I.road, 0, GY);
  const clump = (x, y, k) => {                                           // клок травы/бурьяна
    const hC = 60 + ((rng() * 30) | 0), ww = (14 * k) | 0, hh = (12 * k) | 0;
    for (let i = 0; i < 6 * k; i++) { const bx = x + ((rng() * ww) | 0), by = y - ((rng() * hh) | 0); g.fillStyle = `rgb(${hC - 20},${hC},${40 + (rng() * 20 | 0)})`; g.fillRect(bx, by, 1, hh - (by - y + hh)); }
  };
  for (let x = 12; x < W; x += 12 + (rng() * 25 | 0)) {
    if (sc.doors.some(door => Math.abs(door.x - x) < 14)) continue;
    clump(x, GY + 2 + (rng() * 5 | 0), 0.4 + rng() * 0.35);
  }
  const play = { c: pc, p: 1, y0: TOP };

  // ---------- передний план (1,15): трава и обломки ниже ступней (верх не выше −112) ----------
  const fw = Math.ceil(W * 1.15 + 200), fc = makeCanvas(fw, 150), gf = ctx(fc);
  for (let x = 0; x < fw; x += 120 + ((rng() * 220) | 0)) {
    const base = 112 + ((rng() * 26) | 0), hC = 58 + ((rng() * 28) | 0), ww = 18 + ((rng() * 16) | 0), hh = 14 + ((rng() * 12) | 0);
    for (let i = 0; i < 10; i++) { const bx = x + ((rng() * ww) | 0), by = base - ((rng() * hh) | 0); gf.fillStyle = `rgb(${hC - 18},${hC},${44 + (rng() * 22 | 0)})`; gf.fillRect(bx, by, 1, base - by); }
  }
  const front = { c: fc, p: 1.15, y0: -150 };

  const cv = [sky, bC, pc, fc];
  return { layered: true, art: true, kind: 'art', layers: [background, buildings, play], front, canvases: cv, lights: [], emissive: [],
    buildMs: performance.now() - t0, bytes: cv.reduce((a, c) => a + c.width * c.height * 4, 0) };
}

/** Заглушка поверхности (резерв): ровная улица с подписями у дверей и точек сбора — для проверки переходов и сохранений. */
function buildSurfPlaceholder() {
  const t0 = performance.now(), sc = CONFIG.SCENES.SURF, w = sc.W, F = sc.floors.surface;
  const surf = makeCanvas(w, SURF_H), gm = surf.getContext('2d', { willReadFrequently: true });
  const R2 = (x, y, ww, hh, c) => R(gm, x, surfRow(y), ww, hh, c);
  paintStreet(gm, w);
  drawBlock(R2, 180, 300, 5, 11, [92, 86, 74]);                          // рабочий павильон слева (у входа в метро)
  drawBlock(R2, 560, 900, 5, 22, [96, 90, 78]);                          // длинный дом
  drawBlock(R2, 1500, 320, 5, 33, [92, 88, 80]);                         // торцевой дом
  drawBlock(R2, 1860, 260, 2, 44, [90, 86, 80]);                         // заброшенный павильон справа
  R2(F.minX - 40, GROUND_Y - 70, 60, 70, '#2a2724'); R2(w - 40, GROUND_Y - 70, 60, 70, '#2a2724');   // завалы по краям
  for (const d of sc.doors) { const lbl = d.label.replace(/^[^ ]+ /, ''); drawText(gm, lbl, d.x - (textWidth(lbl) >> 1), surfRow(GROUND_Y - 80), '#d8c090', 'rgba(0,0,0,.5)'); R2(d.x - 1, GROUND_Y - 76, 2, 76, '#d8c090'); }
  for (const s of CONFIG.SCAVENGE.SPOTS) { const cx = (s.trigger[0] + s.trigger[1]) >> 1; drawText(gm, s.title, cx - (textWidth(s.title) >> 1), surfRow(GROUND_Y - 50), '#9a9488', null); }
  return { surface: surf, lights: [], emissive: [], kind: 'proc', canvases: [surf], buildMs: performance.now() - t0, bytes: w * SURF_H * 4 };
}
