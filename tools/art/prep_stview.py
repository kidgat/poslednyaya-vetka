#!/usr/bin/env python3
"""ST-VIEW-002: игровой фон поверхности SURF из утверждённой панорамы art/ST-ART-001/01-surface-gagarinskaya.png.

Запуск (Python 3, Pillow, numpy; в CI не нужен):  python3 tools/art/prep_stview.py
Результат: art/stview/game/panorama.png + meta.json → node tools/art/pack.mjs stview → src/29-stview-art.js.

Поверхность — отдельная длинная горизонтальная сцена (как S1 «Дворы»), прокручивается камерой.
Панорама не перекомпоновывается: композиция сохраняется как на рисунке (левый завал → действующий
укреплённый вход → длинная пятиэтажка → проход во «Дворы» → перпендикулярный дом → разрушенный
двухэтажный павильон → правый завал). Здесь только:
  1) лёгкое приведение к палитре «Дворов» (мягко, чтобы не потерять утверждённый вид);
  2) обрезка верхнего неба и нижней перспективной площади — остаётся полоса зданий до линии земли
     (мокрую дорогу/лужи/передний план рисует Canvas в src/29-stview-art.js);
  3) масштаб в игровые пиксели: этаж ≈ 64 px (Глеб 40 px). Исходник не меняется (SHA256SUMS).
"""
import io
import json, os, sys
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
from prep_s1 import crop_scale, png8, pink_count          # тот же BOX-масштаб и PNG8, что у «Дворов»

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'art', 'ST-ART-002', '01-surface-gagarinskaya.png')   # редакция 2 (уточнённый арт); композиция и ориентиры как у ST-ART-001
ROAD_SRC = os.path.join(ROOT, 'art', 'stview', 'source', 'surf-road.jpg')
S1G = os.path.join(ROOT, 'art', 's1', 'game')
OUT = os.path.join(ROOT, 'art', 'stview', 'game')

K = 0.42               # ST-VIEW fix: масштаб панорамы, чтобы Глеб (40 px) читался как взрослый у двери метро
                       # (вся механика сцены SURF выведена из K и X0 — см. tools/art/prep_stview.py и CONFIG.SCENES.SURF;
                       #  замена картинки того же размера 2172×724 и той же композиции не требует правок механики)
CROP_TOP = 8           # верх: чуть выше крон и крыш (небо панорамы оставляем — оно часть фона)
GROUND = 576           # линия земли зданий на рисунке (ниже — мокрая перспективная площадь, её срезаем)
CROP_BOT = 586         # низ полосы: немного ниже оснований зданий (бордюр), дальше — Canvas-дорога
GRADE = 0.30           # мягкое приведение к палитре «Дворов» (0 — как на рисунке, 1 — полностью под S1)


def lum(x):
    return x[..., :3] @ np.array([0.30, 0.59, 0.11], np.float32)


def grade(rgb, ref, k):
    """Мягко к палитре «Дворов»: частичное обесцвечивание + перенос среднего/разброса каналов домов S1, смешанный долей k."""
    l = lum(rgb)[..., None]
    g = l + (rgb - l) * (1 - 0.35 * k)                       # лёгкое обесцвечивание
    m, s = g.reshape(-1, 3).mean(0), g.reshape(-1, 3).std(0) + 1e-4
    g = (g - m) / s * ref[1] + ref[0]
    return np.clip(rgb * (1 - k) + g * k, 0, 1)


def prepare_road():
    # Полоса бордюра и мокрого асфальта из авторского кадра, без чёрных полей.
    # Раздельный масштаб по сторонам от блика совмещает его с дверью D_metro.
    road_width, road_height = 1043, 123
    door_x, reflection_x = 212, 150
    with Image.open(ROAD_SRC) as source:
        if source.size != (1280, 426):
            raise ValueError(f'Размер исходника дороги SURF изменился: {source.size}')
        band = source.convert('RGB').crop((0, 165, source.width, 342))
    road = Image.new('RGB', (road_width, road_height))
    for left, right, dest_x, dest_width in (
        (0, reflection_x, 0, door_x),
        (reflection_x, band.width, door_x, road_width - door_x),
    ):
        segment = band.crop((left, 0, right, band.height))
        road.paste(segment.resize((dest_width, road_height), Image.Resampling.BOX), (dest_x, 0))
    pixels = np.asarray(road.convert('RGBA')).astype(np.float32) / 255
    out, back = png8(pixels)
    buffer = io.BytesIO()
    out.save(buffer, format='PNG', optimize=True)
    data = buffer.getvalue()
    err = float(np.abs(back[..., :3] - pixels[..., :3]).mean() * 255)
    return data, {'w': road_width, 'h': road_height, 'pink': pink_count(back),
                  'err': round(err, 2), 'bytes': len(data)}


def main():
    src = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32) / 255
    # эталон палитры «Дворов»: дома S1 (среднее и разброс каналов непрозрачных пикселей)
    px = []
    for n in ('houseA', 'houseB'):
        im = np.asarray(Image.open(os.path.join(S1G, n + '.png')).convert('RGBA')).astype(np.float32) / 255
        px.append(im[im[..., 3] > 0][:, :3])
    px = np.concatenate(px); ref = (px.mean(0), px.std(0))
    graded = grade(src.copy(), ref, GRADE)

    # полоса зданий до земли (без верхнего неба обрезать не будем — небо панорамы остаётся фоном сцены)
    a = np.dstack([graded, np.ones(graded.shape[:2], np.float32)])          # непрозрачный прямоугольник
    band = crop_scale(a, (0, CROP_TOP, src.shape[1], CROP_BOT), K)
    ground_row = round((GROUND - CROP_TOP) * K)                             # строка линии земли внутри картинки

    os.makedirs(OUT, exist_ok=True)
    out, back = png8(band)
    p = os.path.join(OUT, 'panorama.png')
    out.save(p, optimize=True)
    err = float(np.abs(back[..., :3] - band[..., :3]).mean() * 255)
    meta = {
        'note': 'Сгенерировано tools/art/prep_stview.py из art/ST-ART-001 — не править руками',
        'scale': {'k': K, 'pxPerM': 40 / 1.75},
        'ground': ground_row,                                               # линия земли (feet) внутри panorama.png
        'landmarks_src': {'metro_door': 338, 'yard_passage': 1402},         # x на исходнике: тёплый вход и проход во «Дворы»
        'images': {'panorama': {'w': int(band.shape[1]), 'h': int(band.shape[0]),
                                'pink': pink_count(back), 'err': round(err, 2), 'bytes': os.path.getsize(p)}},
    }
    road, meta['images']['road'] = prepare_road()
    with open(os.path.join(OUT, 'road.png'), 'wb') as file:
        file.write(road)
    # Отдельный фасад готовится из авторского изображения по разметке этажей.
    facade_path = os.path.join(OUT, 'heritageFacade.png')
    if os.path.isfile(facade_path):
        with Image.open(facade_path) as facade:
            if facade.size != (514, 294):
                raise ValueError(f'Некорректный размер фасада SURF: {facade.size}')
        meta['images']['heritageFacade'] = {'w': 514, 'h': 294, 'pink': 0,
                                          'bytes': os.path.getsize(facade_path),
                                          'bands': [38, 64, 64, 64, 64]}
    meta['totalBytes'] = sum(image['bytes'] for image in meta['images'].values())
    with open(os.path.join(OUT, 'meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    v = meta['images']['panorama']
    print(f"panorama {v['w']}x{v['h']}  {v['bytes']/1024:.1f} КБ  err={v['err']}  ground_row={ground_row}")
    Image.fromarray((np.clip(band[..., :3], 0, 1) * 255).astype(np.uint8)).save('/tmp/stview_preview.png')


if __name__ == '__main__':
    main()
