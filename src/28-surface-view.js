/* ============================ ST-VIEW-002 ============================ */
/* ST-ART-HERITAGE-002: непрерывная SURF. Запад сохраняет масштаб предыдущего
   прототипа, восток собран из отдельных вырезок оригинала ST-ART-002. */
const ART_X0 = 70;
const ART_GROUND = 239;
const SURF_EAST_X = 650;               // x первого пикселя gagarinHouse.png

const SurfArt = {
  state: 'idle', imgs: null, ms: 0, error: '', WAIT_MS: 10000,
  start() {
    if (this.state !== 'idle') return;
    if (/[?&]surf=proc(?:&|$)/.test(location.search) || typeof Image === 'undefined' || typeof STVIEW_ART_SRC === 'undefined') { this.state = 'off'; return; }
    this.state = 'loading';
    const t0 = performance.now();
    setTimeout(() => { if (this.state === 'loading') { this.state = 'failed'; this.error = 'timeout'; console.warn('ST-VIEW: панорама не успела загрузиться, заглушка'); this.swap(); } }, this.WAIT_MS);
    const sources = { ...STVIEW_ART_SRC, sky: S1_ART_SRC.sky, far: S1_ART_SRC.far, rubble: S1_ART_SRC.rubble };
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

function paintGreyZoneSky(g, width, height) {
  const image = g.getImageData(0, 0, width, height);
  const pixels = image.data;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const light = 73 + (pixels[i] * 0.24 + pixels[i + 1] * 0.63 + pixels[i + 2] * 0.13 - 93) * 0.56;
    pixels[i] = light - 5;
    pixels[i + 1] = light;
    pixels[i + 2] = light + 7;
  }
  g.putImageData(image, 0, 0);
}

function paintGreyZoneFacades(g, width, height, metroX) {
  const image = g.getImageData(0, 0, width, height);
  const pixels = image.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (!pixels[i + 3]) continue;
      const r = pixels[i], green = pixels[i + 1], b = pixels[i + 2];
      const value = r * 0.24 + green * 0.63 + b * 0.13;
      const warm = r - b;
      const lamp = y > 172 && y < ART_GROUND && Math.abs(x - metroX + 16) < 52
        && warm > 39 && green > 64;
      const distant = y < 145 && b >= r + 4;
      if (lamp) {
        const light = value * 0.96;
        pixels[i] = light + (r - value) * 0.83;
        pixels[i + 1] = light + (green - value) * 0.83;
        pixels[i + 2] = light + (b - value) * 0.83;
        continue;
      }
      if (distant) {
        const light = 76 + (value - 91) * 0.58;
        pixels[i] = light - 5;
        pixels[i + 1] = light;
        pixels[i + 2] = light + 7;
        continue;
      }

      // Подтёки и выбоины идут по кладке и бетону. Тёмные проёмы сохраняют глубину.
      const facade = y >= 62 && y <= 226 && ((x >= 114 && x <= 614) || (x >= 685 && x <= 735));
      const shedding = facade && hash(x >> 2, y >> 2) > 0.76 && hash(x >> 4, y >> 5) > 0.59;
      const damp = facade ? Math.max(0, noise1(x / 8, 719) - 0.43) * (8 + hash(x, y >> 4) * 27) : 0;
      const exposed = shedding && value > 74 ? (hash(x, y) - 0.35) * 18 : 0;
      const light = 9 + value * 0.82 - damp + exposed;
      const pigment = r - green > 35 && y < 165 ? 0.40 : 0.22;
      pixels[i] = light + (r - value) * pigment - 2;
      pixels[i + 1] = light + (green - value) * pigment;
      pixels[i + 2] = light + (b - value) * pigment + 3;
    }
  }
  g.putImageData(image, 0, 0);
}

function paintGreyZoneRoad(g, width, groundRow, height, metroX) {
  const image = g.getImageData(0, groundRow, width, height);
  const pixels = image.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const r = pixels[i], green = pixels[i + 1], b = pixels[i + 2];
      const value = r * 0.24 + green * 0.63 + b * 0.13;
      const lightPool = Math.max(0, 1 - Math.abs(x - metroX) / 47) * Math.max(0, 1 - y / 75);
      const warm = (r - b > 36 ? 1 : 0) * lightPool;
      const rut = Math.max(0, noise1(x / 55, y >> 3) - 0.55) * Math.max(0, 1 - Math.abs(y - 34) / 34) * 10;
      const reflection = Math.max(0, value - 69);
      const light = Math.max(7, value * (0.78 + warm * 0.12) - reflection * (0.47 - warm * 0.22) - rut);
      const pigment = 0.18 + warm * 0.62;
      pixels[i] = light + (r - value) * pigment - 1;
      pixels[i + 1] = light + (green - value) * pigment + 1;
      pixels[i + 2] = light + (b - value) * pigment + (1 - warm) * 4;
    }
  }
  g.putImageData(image, 0, groundRow);
}

/** Осевший мусор, разрушение асфальта и небольшие обвалы вдоль дороги SURF. */
function paintSurfRoadWear(g, W, ground, doors, rubble) {
  const rng = makeRng(1987);
  const between = (min, max) => min + rng() * (max - min);
  const nearDoor = x => doors.some(door => Math.abs(door.x - x) < 34);
  const materials = [
    { dark: '#493d37', light: '#78655d' },  // кирпич
    { dark: '#3e4040', light: '#72746f' },  // бетон и гравий
    { dark: '#3b4444', light: '#697471' },  // тусклое стекло
    { dark: '#484333', light: '#746c4c' },  // слежавшиеся листья
  ];
  const fragment = (x, y, size, material) => {
    g.fillStyle = 'rgba(25,22,18,.5)';
    g.fillRect(x - 1, y + 1, size + 2, 1 + (size >> 2));
    g.fillStyle = material.dark;
    g.fillRect(x, y, size, Math.max(1, size >> 1));
    g.fillStyle = material.light;
    g.fillRect(x + (size >> 2), y, Math.max(1, size >> 1), 1);
  };
  for (const [x, y, width] of [[359, 26, 42], [684, 53, 24], [897, 25, 55]]) {
    g.save();
    g.translate(x, ground + y);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(width * 0.22, -4);
    g.lineTo(width * 0.58, -5);
    g.lineTo(width * 0.71, -2);
    g.lineTo(width, 0);
    g.lineTo(width * 0.84, 5);
    g.lineTo(width * 0.51, 6);
    g.lineTo(width * 0.29, 3);
    g.lineTo(width * 0.12, 4);
    g.closePath();
    g.fillStyle = 'rgba(27,25,22,.86)';
    g.fill();
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(125,110,91,.58)';
    g.stroke();
    g.fillStyle = 'rgba(101,107,111,.42)';
    g.fillRect(Math.floor(width * 0.28), 1, Math.floor(width * 0.46), 2);
    g.restore();
  }
  for (let x = 25; x < W - 30; x += between(43, 82)) {
    if (nearDoor(x)) continue;
    const y = ground + between(15, 80);
    const direction = rng() < 0.5 ? -1 : 1;
    g.strokeStyle = 'rgba(25,23,20,.62)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + direction * 5, y + 2);
    g.lineTo(x + direction * 13, y + 1);
    g.lineTo(x + direction * 23, y + 6);
    g.lineTo(x + direction * 32, y + 8);
    g.moveTo(x + direction * 13, y + 1);
    g.lineTo(x + direction * 16, y - 4);
    g.lineTo(x + direction * 22, y - 7);
    g.stroke();
  }
  for (let x = 16; x < W - 16; x += between(25, 61)) {
    if (nearDoor(x)) continue;
    const y = ground + between(5, 25);
    const density = Math.floor(between(3, 14));
    for (let i = 0; i < density; i++) {
      const dx = Math.round(x + between(-13, 13));
      const dy = Math.round(y + between(-3, 5));
      fragment(dx, dy, Math.round(between(1, 5)), materials[Math.floor(between(0, materials.length))]);
    }
  }
  for (let x = 24; x < W - 18; x += between(18, 38)) {
    if (nearDoor(x) && rng() < 0.75) continue;
    fragment(Math.round(x), Math.round(ground + between(31, 99)), Math.round(between(1, 4)),
      materials[Math.floor(between(0, materials.length))]);
  }
  for (const [x, y, spread] of [[287, 14, 14], [383, 36, 20], [510, 19, 16], [587, 49, 18],
                                [730, 13, 19], [797, 32, 24], [877, 20, 23], [947, 45, 28]]) {
    g.fillStyle = 'rgba(42,32,23,.39)';
    g.beginPath();
    g.ellipse(x, ground + y, spread + 3, 5, 0, 0, 2 * Math.PI);
    g.fill();
    for (let i = 0; i < 10; i++) {
      const dx = Math.round(x + between(-spread, spread));
      const dy = Math.round(ground + y + between(-5, 5));
      fragment(dx, dy, Math.round(between(3, 8)), materials[Math.floor(between(0, 2))]);
    }
  }
  for (const [x, y, w] of [[43, 29, 43], [523, 24, 24], [900, 38, 51]]) {
    const h = Math.round(w * rubble.height / rubble.width);
    g.save();
    if (x > 500) { g.translate(2 * x + w, 0); g.scale(-1, 1); }
    g.globalAlpha = 0.78;
    g.drawImage(rubble, x, ground + y - h + 4, w, h);
    g.restore();
  }
}

/** Возвращает перед фасадом пиксели двух деревьев из исходной панорамы. */
function drawSurfHeritageTrees(g, oldFacade, artY) {
  const branches = [
    [4, [[208,154],[209,143],[209,132],[207,121],[204,107],[205,93]]],
    [2, [[208,140],[203,132],[198,126],[194,117],[190,110]]],
    [2, [[209,130],[212,121],[217,116],[221,109],[225,103]]],
    [2, [[207,121],[209,112],[212,102],[214,90]]],
    [2, [[204,113],[199,108],[194,101],[191,92]]],
    [2, [[205,105],[208,98],[208,90],[207,85]]],
    [2, [[209,154],[213,147],[220,142],[225,134]]],
    [6, [[456,154],[456,140],[455,126],[454,113],[453,98],[451,85],[449,75]]],
    [4, [[452,92],[455,77],[458,66],[458,54],[454,42],[455,26],[453,14]]],
    [3, [[456,139],[462,131],[466,120],[472,114],[479,111]]],
    [3, [[455,129],[460,122],[463,113],[469,106],[475,96],[483,90]]],
    [2, [[459,118],[455,109],[449,105],[446,95],[441,88],[437,79]]],
    [2, [[457,107],[461,96],[466,90],[473,83],[478,72],[478,63]]],
    [3, [[454,100],[449,93],[443,83],[439,75],[437,61],[434,50]]],
    [2, [[458,72],[463,58],[469,50],[473,44],[475,32]]],
    [2, [[454,61],[450,51],[445,43],[442,34],[442,18]]],
    [2, [[453,51],[456,40],[461,33],[464,28],[469,22]]],
    [2, [[452,48],[447,42],[444,38],[438,27],[435,24]]],
    [2, [[456,42],[456,30],[453,23],[453,8]]],
    [2, [[464,55],[466,45],[471,38],[475,30],[480,27]]],
    [2, [[464,147],[472,140],[478,135],[483,126],[486,121]]],
    [2, [[448,115],[444,108],[438,105],[432,100],[429,88]]],
  ];
  const mask = makeCanvas(oldFacade.width, ART_GROUND - 85), mg = mask.getContext('2d', { willReadFrequently: true });
  for (const [width, points] of branches) {
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i];
      L(mg, ART_X0 + x0, y0, ART_X0 + x1, y1, '#fff', width);
    }
  }
  mg.globalCompositeOperation = 'source-in';
  mg.drawImage(oldFacade, 0, 0);
  const cutout = mg.getImageData(0, 0, mask.width, mask.height);
  const pixels = cutout.data;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    const value = (pixels[i] + pixels[i + 1] * 2 + pixels[i + 2]) / 4;
    pixels[i + 3] *= clamp((92 - value) / 28, 0, 1);
  }
  mg.putImageData(cutout, 0, 0);
  g.drawImage(mask, 0, artY);
}

/** Маска по координатам оригинала ST-ART-002. Картинка oldFacade уже приведена к палитре SURF. */
function drawSurfWestCutout(g, oldFacade, artY, outline) {
  g.save();
  g.beginPath();
  for (const [x, y] of outline) g.lineTo(ART_X0 + x * 0.42, artY + (y - 8) * 0.42);
  g.closePath();
  g.clip();
  g.drawImage(oldFacade, 0, artY);
  g.restore();
}

function drawSurfRoadExtension(g, road, width, ground) {
  // Первоначальная дорога целиком остаётся в мировых координатах. Восточнее
  // подкладываем несколько участков того же мокрого асфальта с перекрытием.
  const left = road.width, tileWidth = 377, overlap = 38;
  const strip = makeCanvas(tileWidth, road.height), sg = strip.getContext('2d');
  for (let x = left; x < width; x += tileWidth - overlap) {
    const sourceX = x === left ? road.width - tileWidth : 240 + x % 137;
    sg.globalCompositeOperation = 'copy';
    sg.drawImage(road, sourceX, 0, tileWidth, road.height, 0, 0, tileWidth, road.height);
    if (x === left) {
      // Совпадающий начальный край и короткий переход к текстуре продолжения.
      sg.globalCompositeOperation = 'source-over';
      for (let i = 0; i < overlap; i++) {
        sg.globalAlpha = 1 - i / overlap;
        sg.drawImage(road, road.width - 1 - i, 0, 1, road.height, i, 0, 1, road.height);
      }
      sg.globalAlpha = 1;
    } else {
      sg.globalCompositeOperation = 'destination-in';
      const blend = sg.createLinearGradient(0, 0, overlap, 0);
      blend.addColorStop(0, 'transparent'); blend.addColorStop(1, '#fff');
      sg.fillStyle = blend;
      sg.fillRect(0, 0, tileWidth, road.height);
    }
    g.drawImage(strip, x, ground);
  }
}

/** Пять независимых планов SURF, в мировых координатах. Слои {c, p, y0} как в S1. */
function buildSurfaceArtScene(I) {
  const t0 = performance.now(), sc = CONFIG.SCENES.SURF, W = sc.W, TOP = CONFIG.STREET.TOP, GY = GROUND_Y;
  const metroX = sc.doors.find(door => door.id === 'D_metro').x;
  const ctx = c => { const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; return g; };
  const rng = makeRng(1402);

  const width = Math.max(W, CONFIG.WORLD_W) + 1;                    // в том числе широкий кадр и его запасной столбец
  const eastY = GY + 3 - I.gagarinHouse.height;
  const artTop = Math.min(TOP, eastY - 12);
  const sky = makeCanvas(width, GY - artTop + 1), gs = ctx(sky);
  gs.drawImage(I.sky, 0, 0, width, sky.height);
  paintGreyZoneSky(gs, width, sky.height);
  const far = makeCanvas(width, I.far.height), gd = ctx(far);
  gd.globalAlpha = 0.40;
  gd.drawImage(I.far, 0, 0, width, far.height);

  const west = makeCanvas(ART_X0 + I.panorama.width, I.panorama.height), gw = ctx(west);
  gw.drawImage(I.panorama, ART_X0, 0);
  paintGreyZoneFacades(gw, west.width, west.height, metroX);
  gw.globalCompositeOperation = 'destination-out';
  const westEdge = gw.createLinearGradient(ART_X0, 0, ART_X0 + 26, 0);
  westEdge.addColorStop(0, '#fff'); westEdge.addColorStop(1, 'transparent');
  gw.fillStyle = westEdge;
  gw.fillRect(ART_X0, 0, 26, west.height);
  const artY = GY - ART_GROUND;

  const homes = makeCanvas(W + 1, GY - artTop + 5), gh = ctx(homes);
  gh.translate(0, -artTop);
  gh.drawImage(I.yardPassage, 623, GY + 3 - I.yardPassage.height);
  drawSurfWestCutout(gh, west, artY, [
    [90,146],[1310,126],[1323,148],[1323,392],[1318,560],[1322,579],
    [0,579],[0,405],[70,415],[89,357],
  ]);
  gh.drawImage(I.heritageFacade, 112, GY - 85 - I.heritageFacade.height);
  drawSurfHeritageTrees(gh, west, artY);
  gh.drawImage(I.gagarinHouse, SURF_EAST_X, eastY);

  const stations = makeCanvas(width, 302), gm = ctx(stations);
  const pavilionY = GY - stations.height + 5;
  gm.translate(0, -pavilionY);
  const rubble = I.rubble;
  gm.drawImage(rubble, -33, GY - 77, 146, 81);
  drawSurfWestCutout(gm, west, artY, [
    [104,401],[127,385],[166,373],[229,361],[243,350],
    [262,302],[281,302],[308,352],[354,361],[411,374],
    [474,397],[470,557],[445,580],[110,580],
  ]);
  gm.drawImage(rubble, W - 153, GY - 84, 189, 88);
  gm.drawImage(I.ruinedPavilion, SURF_EAST_X + 113, GY + 3 - I.ruinedPavilion.height);  // 113 = (1484 − 1350) · 0,84

  // ---------- игровая плоскость (1): мокрый асфальт, бордюр, лужи, мусор, трава под ногами ----------
  const pc = makeCanvas(width, I.road.height + 14), g = ctx(pc), roadY = GY - 12;
  g.translate(0, -roadY);
  const road = makeCanvas(I.road.width, -TOP + 1), gr = ctx(road);
  gr.setTransform(1, 0, 0, 1, 0, -TOP);
  gr.drawImage(I.road, 0, GY);
  paintGreyZoneRoad(gr, road.width, GY - TOP, I.road.height, metroX);
  const extension = makeCanvas(I.road.width, I.road.height);
  ctx(extension).drawImage(road, 0, GY - TOP, extension.width, extension.height, 0, 0, extension.width, extension.height);
  drawSurfRoadExtension(g, extension, width, GY);
  const westDoors = [sc.doors[0], { x: 652 }];                    // прежняя расчистка у входов на сохранённой дороге
  paintSurfRoadWear(gr, road.width - 1, GY, westDoors, rubble);
  const clump = (x, y, k) => {                                           // клок травы/бурьяна
    const hC = 51 + ((rng() * 20) | 0), ww = (14 * k) | 0, hh = (12 * k) | 0;
    for (let i = 0; i < 6 * k; i++) { const bx = x + ((rng() * ww) | 0), by = y - ((rng() * hh) | 0); gr.fillStyle = `rgb(${hC - 12},${hC},${hC - 15 + (rng() * 12 | 0)})`; gr.fillRect(bx, by, 1, hh - (by - y + hh)); }
  };
  for (let x = 12; x < road.width - 1; x += 12 + (rng() * 25 | 0)) {
    if (westDoors.some(door => Math.abs(door.x - x) < 14)) continue;
    clump(x, GY + 2 + (rng() * 5 | 0), 0.4 + rng() * 0.35);
  }
  g.drawImage(road, 0, TOP);

  // ---------- передний план (1,15): трава и обломки ниже ступней (верх не выше −112) ----------
  const fw = Math.ceil(W * 1.15 + 200), fc = makeCanvas(fw, 150), gf = ctx(fc);
  for (let x = 0; x < fw; x += 120 + ((rng() * 220) | 0)) {
    const base = 112 + ((rng() * 26) | 0), hC = 48 + ((rng() * 21) | 0), ww = 18 + ((rng() * 16) | 0), hh = 14 + ((rng() * 12) | 0);
    for (let i = 0; i < 10; i++) { const bx = x + ((rng() * ww) | 0), by = base - ((rng() * hh) | 0); gf.fillStyle = `rgb(${hC - 11},${hC},${hC - 10 + (rng() * 15 | 0)})`; gf.fillRect(bx, by, 1, base - by); }
  }
  const front = { c: fc, p: 1.15, y0: -150 };

  const layers = [
    { c: sky, p: 0.06, y0: artTop },
    { c: far, p: 0.25, y0: GY - far.height + 1 },
    { c: homes, p: 1, y0: artTop },
    { c: stations, p: 1, y0: pavilionY },
    { c: pc, p: 1, y0: roadY },
  ];
  const cv = [...layers.map(layer => layer.c), fc];
  return { layered: true, art: true, kind: 'art', layers, front, canvases: cv, lights: [], emissive: [],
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
