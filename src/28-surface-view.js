/* ============================ ST-VIEW-002 ============================ */
/* Эталон — длинный дом 886×379. На первом плане оба павильона взяты
   из ST-ART-002 с одинаковым шагом 0,504 px на пиксель оригинала. */
const ART_X0 = 70;
const ART_GROUND = 239;
const SURF_REFLECTION_X = 212;         // фиксированное положение блика в исходной текстуре дороги
const SURF_WEST_SCALE = 0.42;          // panorama.png в масштабе исходника ST-ART-002
const SURF_METRO_SCALE = 0.504;

const SurfArt = {
  state: 'idle', imgs: null, ms: 0, error: '', WAIT_MS: 10000,
  start() {
    if (this.state !== 'idle') return;
    if (/[?&]surf=proc(?:&|$)/.test(location.search) || typeof Image === 'undefined' || typeof STVIEW_ART_SRC === 'undefined') { this.state = 'off'; return; }
    this.state = 'loading';
    const t0 = performance.now();
    setTimeout(() => { if (this.state === 'loading') { this.state = 'failed'; this.error = 'timeout'; console.warn('ST-VIEW: панорама не успела загрузиться, заглушка'); this.swap(); } }, this.WAIT_MS);
    const sources = { ...STVIEW_ART_SRC, mainFacade: './art/stview/game/surfMainFacade.webp',
      sky: S1_ART_SRC.sky, far: S1_ART_SRC.far, rubble: S1_ART_SRC.rubble,
      car: S1_ART_SRC.car, tree: S1_ART_SRC.tree, yard: S1_ART_SRC.yard,
      houseA: S1_ART_SRC.houseA, asphalt: S1_ART_SRC.asphalt, brush: S1_ART_SRC.clump2,
      block: S1_ART_SRC.clump0, endhouse: ST_ART_SRC.endhouse };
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

/** Маска по координатам оригинала ST-ART-002. Картинка oldFacade уже приведена к палитре SURF. */
function drawSurfWestCutout(g, oldFacade, outline, x, y, sourceX, sourceY, scale) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.translate(-sourceX, -sourceY);
  g.beginPath();
  for (const [sx, sy] of outline) g.lineTo(sx, sy);
  g.closePath();
  g.clip();
  g.drawImage(oldFacade, -ART_X0 / SURF_WEST_SCALE, 8,
    oldFacade.width / SURF_WEST_SCALE, oldFacade.height / SURF_WEST_SCALE);
  g.restore();
}

function drawSurfCar(g, west, donor, x, ground) {
  // Панорама обрезана на y=586 посередине колёс. Нижние половины колёс
  // берём с такого же седана S1. Кузов и багажник остаются из ST-ART-002.
  const k = 96 / 203;                 // габарит с багажником около 4,20 × 1,66 м
  g.fillStyle = 'rgba(0,0,0,.54)';
  g.fillRect(x - 46, ground - 3, 92, 3);
  for (const [wheel, src] of [[-27, 16], [27, 74]]) {
    g.drawImage(donor, src - 7, 24, 14, 14, x + wheel - 7, ground - 14, 14, 14);
  }
  drawSurfWestCutout(g, west, [
    [456,561],[463,553],[493,549],[509,523],[571,519],[589,525],
    [607,549],[647,552],[659,557],[659,584],[456,584],
  ], x, ground, 557, 600, k);
}

function drawSurfRuins(g, image, x, ground) {
  // В исходном рисунке правый павильон шире на один пролёт. Совмещаем
  // крайние секции по стойкам, не сжимая проёмы. Лицевой фасад между x=61
  // и x=372 даёт 187 px против 186 px у действующего входа. За ним остаются
  // торец и обломки. Отметка земли в ruinedPavilion.png — строка 291.
  const k = SURF_METRO_SCALE / 0.84;
  g.save();
  g.translate(x, ground - 291 * k);
  g.scale(k, k);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  const part = (sx, sy, endX, endY, dx) => {
    const w = endX - sx, h = endY - sy;
    g.drawImage(image, sx, sy, w, h, dx, sy, w, h);
  };
  part(0, 0, 240, image.height, 0);                   // левый торец и начало фасада
  part(368, 0, image.width, image.height, 240);       // правая стена с остатками второго этажа
  part(240, 149, 351, image.height, 240);             // непрерывная дверь и витрина до стойки
  part(266, 100, 334, 146, 193);                     // знак «М» над дверью
  g.restore();
}

/** Отдельные торцы за линией тротуара. В ST-ART-002 нижняя часть стены
 * №47 закрыта павильоном. Её подложка и торец №45 взяты из ST-ART-001.
 * Исходный мурал остаётся поверх подложки в собственных координатах. */
function surfEndWall(I, mural) {
  const img = I.gagarinHouse;
  const wall = makeCanvas(img.width, img.height), g = wall.getContext('2d', { willReadFrequently: true });
  const panels = makeCanvas(I.endhouse.width, I.endhouse.height);
  const gp = panels.getContext('2d', { willReadFrequently: true });
  gp.drawImage(I.endhouse, 0, 0);
  paintGreyZoneFacades(gp, panels.width, panels.height, -1000);
  // Глухой торец с цоколем. Окна боковой стены уходят в глубину двора.
  g.drawImage(img, 0, 0);
  if (mural) {
    // Угол среза идёт от (120,264) к (243,163). Сводим две текстуры
    // только вдоль утраченной кромки, сохраняя портрет на родной стене.
    const join = gp.createLinearGradient(146, 81, 161, 103);
    join.addColorStop(0, 'transparent'); join.addColorStop(1, '#000');
    gp.globalCompositeOperation = 'destination-in';
    gp.fillStyle = join;
    gp.fillRect(0, 0, panels.width, panels.height);
    g.drawImage(panels, 133, 0, 156, 240, 91, 143, 152, 273);
  } else {
    g.drawImage(panels, 134, 0, 155, 115, 91, 38, 152, 119);
    g.drawImage(panels, 134, 0, 155, 240, 91, 157, 152, 259);
  }
  return wall;
}

/** Светлая полоса в исходной дороге находится под старой дверью. Обмениваем
 * её с мокрым асфальтом под новой без масштабирования остальной дороги. */
function alignSurfReflection(g, ground, h, from, to) {
  const r = 88, band = makeCanvas(r * 2, h), b = band.getContext('2d');
  const fade = b.createLinearGradient(0, 0, band.width, 0);
  fade.addColorStop(0, 'transparent'); fade.addColorStop(0.23, '#000');
  fade.addColorStop(0.77, '#000'); fade.addColorStop(1, 'transparent');
  const swap = (srcX, dstX) => {
    b.globalCompositeOperation = 'copy';
    b.drawImage(copy, srcX - r, 0, band.width, h, 0, 0, band.width, h);
    b.globalCompositeOperation = 'destination-in';
    b.fillStyle = fade; b.fillRect(0, 0, band.width, h);
    g.drawImage(band, dstX - r, ground);
  };
  if (from === to) return;
  const copy = makeCanvas(g.canvas.width, h);
  copy.getContext('2d').drawImage(g.canvas, 0, ground, copy.width, h, 0, 0, copy.width, h);
  g.save();
  g.resetTransform();
  swap(from, to);
  swap(to, from);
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

/** Планы SURF в мировых координатах. Слои {c, p, y0} как в S1. */
function buildSurfaceArtScene(I) {
  const t0 = performance.now(), sc = CONFIG.SCENES.SURF, W = sc.W, TOP = CONFIG.STREET.TOP, GY = GROUND_Y;
  const { facadeX, carX } = sc.layout, facadeEnd = facadeX + I.mainFacade.width;
  const metroX = sc.doors.find(door => door.id === 'D_metro').x;
  const ctx = c => { const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; return g; };
  const rng = makeRng(1402);
  // Пять планов в порядке от дороги до неба. Малый сдвиг основного
  // фасада сохраняет привязку входов к игровым точкам взаимодействия.
  const buildingP = 0.97, buildingOffset = -14;
  const backP = 0.88, cityP = 0.55, skyP = 0.06;

  const width = Math.max(W, CONFIG.WORLD_W) + 1;                    // в том числе широкий кадр и его запасной столбец
  const artTop = Math.min(TOP, GY - I.mainFacade.height - 20);
  const sky = makeCanvas(width, GY - artTop + 1), gs = ctx(sky);
  gs.drawImage(I.sky, 0, 0, width, sky.height);
  paintGreyZoneSky(gs, width, sky.height);
  const far = makeCanvas(width, I.far.height), gd = ctx(far);
  gd.globalAlpha = 0.40;
  gd.drawImage(I.far, 0, 0, width, far.height);

  const west = makeCanvas(ART_X0 + I.panorama.width, I.panorama.height), gw = ctx(west);
  gw.drawImage(I.panorama, ART_X0, 0);
  paintGreyZoneFacades(gw, west.width, west.height, SURF_REFLECTION_X);
  gw.globalCompositeOperation = 'destination-out';
  const westEdge = gw.createLinearGradient(ART_X0, 0, ART_X0 + 26, 0);
  westEdge.addColorStop(0, '#fff'); westEdge.addColorStop(1, 'transparent');
  gw.fillStyle = westEdge;
  gw.fillRect(ART_X0, 0, 26, west.height);

  // Фрагмент двора за разрывами между домами. Коэффициент параллакса
  // отличается от торцов, поэтому при ходьбе открывается дальний план.
  const court = makeCanvas(width, I.yard.height), gc = ctx(court);
  gc.globalAlpha = 0.66;
  for (let x = 0; x < width; x += I.yard.width - 10) {
    gc.drawImage(I.yard, 5, 0, I.yard.width - 10, I.yard.height, x, 0, I.yard.width - 10, I.yard.height);
  }

  const distant = makeCanvas(W + 1, 268), gdistant = ctx(distant);
  const neighbour = makeCanvas(W + 1, 268), gn = ctx(neighbour);
  const backY = GY - distant.height + 3;
  const atDepth = centre => Math.round(centre - (1 - backP) * Math.max(0, centre - 316));
  // Сначала переулок, затем боковая стена №47. Между домами видно небо.
  const lane = makeCanvas(I.yardPassage.width, I.yardPassage.height), gl = ctx(lane);
  gl.drawImage(I.yardPassage, 0, 0);
  const mist = gl.createLinearGradient(0, 15, 0, 70);
  mist.addColorStop(0, 'transparent'); mist.addColorStop(1, '#000');
  gl.globalCompositeOperation = 'destination-in';
  gl.fillStyle = mist; gl.fillRect(0, 0, lane.width, lane.height);
  const yardX = sc.doors.find(door => door.id === 'D_yard').x;
  gdistant.drawImage(I.asphalt, 0, 0, I.asphalt.width, 13, facadeEnd - 6 + atDepth(yardX) - yardX, distant.height - 20, I.asphalt.width, 13);
  gdistant.drawImage(lane, atDepth(yardX) - 62, distant.height - lane.height);
  const endHouse = (g, centre, k, isMural, anchor) => {
    const wall = surfEndWall(I, isMural);
    // В проекции карты привязка проходит через центр торца (x=164).
    // Поправка за параллакс при подходе к дому, стекло и двери на p=1.
    const x = anchor - Math.round(164 * k);
    const h = Math.round(wall.height * k);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(wall, x, GY - backY - 14 - h, Math.round(wall.width * k), h);
  };
  endHouse(gdistant, sc.layout.muralX, 0.54, true, atDepth(sc.layout.muralX));
  // №45 на дальнем плане. Сохраняет положение за правым павильоном
  // при подходе к нему, а при движении открывает пространство двора.
  endHouse(gn, sc.layout.neighbourX, 0.52, false, Math.round(sc.layout.neighbourX - (1 - cityP) * 1000));

  const homes = makeCanvas(W + 1, GY - artTop + 5), gh = ctx(homes);
  gh.translate(buildingOffset, -artTop);
  const walk = S1_ART_META.cells.walk.r;
  for (let x = 0; x < W; x += walk[2]) {
    gh.drawImage(I.houseA, ...walk, x, GY - walk[3], walk[2], walk[3]);
  }
  gh.drawImage(I.mainFacade, facadeX, GY - I.mainFacade.height - walk[3]);
  const treeW = I.tree.width - 4;
  const tree = (x, h, mirror) => {
    gh.save();
    gh.translate(x, GY - 2);
    if (mirror) gh.scale(-1, 1);
    const w = Math.round(treeW * h / I.tree.height);
    gh.drawImage(I.tree, 0, 0, treeW, I.tree.height, 12 - w, -h, w, h);
    gh.restore();
  };
  tree(301, 224, false);
  tree(1285, 194, true);
  gh.drawImage(I.brush, 1170, GY - I.brush.height + 1);
  gh.drawImage(I.block, 1330, GY - 38, 102, 40);

  const stations = makeCanvas(width, 302), gm = ctx(stations);
  const streetObjects = makeCanvas(width, 302), go = ctx(streetObjects);
  const pavilionY = GY - stations.height + 5;
  gm.translate(buildingOffset, -pavilionY);
  go.translate(0, -pavilionY);
  const rubble = I.rubble;
  drawSurfWestCutout(go, west, [
    [0,485],[51,496],[95,504],[116,521],[117,577],[0,577],
  ], ART_X0 + 8, GY - ART_GROUND, 0, 8, SURF_WEST_SCALE);
  go.drawImage(rubble, -14, GY - 93, 138, 97);
  drawSurfWestCutout(gm, west, [
    [104,401],[127,385],[166,373],[229,361],[243,350],
    [262,302],[281,302],[308,352],[354,361],[411,374],
    [474,397],[470,550],[454,556],[454,577],[110,577],
  ], metroX, GY, 293, 576, SURF_METRO_SCALE);
  // Тень павильона ложится на дальний фасад. После вырезания исходника
  // её можно вынести за контур крыши, не захватывая соседние здания.
  gh.save();
  gh.shadowColor = 'rgba(9,11,15,0.88)'; gh.shadowBlur = 9; gh.shadowOffsetX = 5;
  gh.drawImage(stations, metroX - 100 + buildingOffset, 0, 200, stations.height, metroX - 100, pavilionY, 200, stations.height);
  gh.restore();
  drawSurfCar(go, west, I.car, carX, GY);
  drawSurfRuins(gm, I.ruinedPavilion, sc.layout.ruinsX - 136, GY);
  go.save();
  go.translate(W + 30, GY - 123);
  go.scale(-1, 1);
  go.drawImage(rubble, 0, 0, 178, 127);
  go.restore();

  // ---------- игровая плоскость (1): мокрый асфальт, бордюр, лужи, мусор, трава под ногами ----------
  const pc = makeCanvas(width, I.road.height + 14), g = ctx(pc), roadY = GY - 12;
  g.translate(0, -roadY);
  const road = makeCanvas(I.road.width, -TOP + 1), gr = ctx(road);
  gr.setTransform(1, 0, 0, 1, 0, -TOP);
  gr.drawImage(I.road, 0, GY);
  paintGreyZoneRoad(gr, road.width, GY - TOP, I.road.height, SURF_REFLECTION_X);
  const extension = makeCanvas(I.road.width, I.road.height);
  ctx(extension).drawImage(road, 0, GY - TOP, extension.width, extension.height, 0, 0, extension.width, extension.height);
  drawSurfRoadExtension(g, extension, width, GY);
  const westDoors = [{ x: SURF_REFLECTION_X }, { x: 652 }];                    // прежняя расчистка у входов на сохранённой дороге
  paintSurfRoadWear(gr, road.width - 1, GY, westDoors, rubble);
  const clump = (x, y, k) => {                                           // клок травы/бурьяна
    const hC = 51 + ((rng() * 20) | 0), ww = (14 * k) | 0, hh = (12 * k) | 0;
    for (let i = 0; i < 6 * k; i++) { const bx = x + ((rng() * ww) | 0), by = y - ((rng() * hh) | 0); gr.fillStyle = `rgb(${hC - 12},${hC},${hC - 15 + (rng() * 12 | 0)})`; gr.fillRect(bx, by, 1, hh - (by - y + hh)); }
  };
  for (let x = 12; x < road.width - 1; x += 12 + (rng() * 25 | 0)) {
    if (westDoors.some(door => Math.abs(door.x - x) < 14)) continue;
    clump(x, GY + 2 + (rng() * 5 | 0), 0.4 + rng() * 0.35);
  }
  alignSurfReflection(gr, GY - TOP, I.road.height, SURF_REFLECTION_X, metroX);
  g.drawImage(road, 0, TOP);

  // ---------- передний план (1,15): трава и обломки ниже ступней (верх не выше −112) ----------
  const fw = Math.ceil(W * 1.15 + 200), fc = makeCanvas(fw, 150), gf = ctx(fc);
  for (let x = 0; x < fw; x += 120 + ((rng() * 220) | 0)) {
    const base = 112 + ((rng() * 26) | 0), hC = 48 + ((rng() * 21) | 0), ww = 18 + ((rng() * 16) | 0), hh = 14 + ((rng() * 12) | 0);
    for (let i = 0; i < 10; i++) { const bx = x + ((rng() * ww) | 0), by = base - ((rng() * hh) | 0); gf.fillStyle = `rgb(${hC - 11},${hC},${hC - 10 + (rng() * 15 | 0)})`; gf.fillRect(bx, by, 1, base - by); }
  }
  const front = { c: fc, p: 1, y0: -150 };

  const layers = [
    { c: sky, p: skyP, y0: artTop },
    { c: far, p: cityP, y0: GY - far.height + 1 },
    { c: court, p: cityP, y0: GY - court.height },
    { c: neighbour, p: cityP, y0: backY },
    { c: distant, p: backP, y0: backY },
    { c: homes, p: buildingP, y0: artTop },
    { c: stations, p: buildingP, y0: pavilionY },
    { c: streetObjects, p: 1, y0: pavilionY },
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
