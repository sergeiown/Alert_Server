// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const BRIDGES = [
    { uk: 'Північний міст', en: 'Pivnichnyi Bridge', from: [50.4892, 30.5308], to: [50.4923, 30.541], zoom: 11.5 },
    { uk: 'Подільський міст', en: 'Podilskyi Bridge', from: [50.4738, 30.5315], to: [50.4712, 30.542], zoom: 11.5 },
    { uk: 'міст Метро', en: 'Metro Bridge', from: [50.4414, 30.56], to: [50.4438, 30.5688], zoom: 11.5 },
    { uk: 'міст Патона', en: 'Paton Bridge', from: [50.4256, 30.5765], to: [50.4293, 30.5889], zoom: 11.5 },
    { uk: 'Дарницький міст', en: 'Darnytskyi Bridge', from: [50.4138, 30.5775], to: [50.4174, 30.593], zoom: 11.5 },
    { uk: 'Південний міст', en: 'Pivdennyi Bridge', from: [50.3957, 30.5759], to: [50.3947, 30.5943], zoom: 11.5 },
    { uk: 'дамба Київської ГЕС', en: 'Kyiv HPP dam', from: [50.5865, 30.52], to: [50.5842, 30.5423], zoom: 11 },
    { uk: 'Рибальський міст', en: 'Rybalskyi Bridge', from: [50.4837, 30.5416], to: [50.4837, 30.5556], zoom: 13 },
    { uk: 'Гаванський міст', en: 'Havanskyi Bridge', from: [50.468, 30.5255], to: [50.4705, 30.5291], zoom: 13 },
    { uk: 'Парковий міст', en: 'Parkovyi Bridge', from: [50.4559, 30.5333], to: [50.4586, 30.5363], zoom: 13 },
    { uk: 'Венеційський міст', en: 'Venice Bridge', from: [50.4476, 30.5758], to: [50.4489, 30.5749], zoom: 14 },
];

const PLACES = [
    { uk: 'аеропорт «Бориспіль»', en: 'Boryspil Airport', at: [50.345, 30.8947], zoom: 10.8 },
    { uk: 'аеропорт «Жуляни»', en: 'Zhuliany Airport', at: [50.4016, 30.45], zoom: 11.3 },
    { uk: 'Центральний вокзал', en: 'Central Station', at: [50.44, 30.4885], zoom: 11.3 },
    { uk: 'Труханів острів', en: 'Trukhaniv Island', at: [50.4625, 30.5505], zoom: 11.8 },
    { uk: 'острів Муромець', en: 'Muromets Island', at: [50.528, 30.549], zoom: 11.8 },
    { uk: 'Гідропарк', en: 'Hydropark', at: [50.4395, 30.5782], zoom: 12.3 },
    { uk: 'Оболонський острів', en: 'Obolonskyi Island', at: [50.5079, 30.5207], zoom: 13 },
    { uk: 'Голосіївський ліс', en: 'Holosiivskyi Forest', at: [50.3709, 30.4936], zoom: 11.8, kind: 'green' },
    { uk: 'Биківнянський ліс', en: 'Bykivnia Forest', at: [50.482, 30.692], zoom: 11.8, kind: 'green' },
    { uk: 'Пуща-Водиця', en: 'Pushcha-Vodytsia', at: [50.5371, 30.3564], zoom: 11.3, kind: 'green' },
    { uk: 'Феофанія', en: 'Feofaniia', at: [50.3422, 30.4895], zoom: 12.3, kind: 'green' },
    { uk: 'ВДНГ', en: 'VDNH', at: [50.3697, 30.4757], zoom: 12.6, kind: 'green' },
    { uk: 'Десенка', en: 'Desenka', at: [50.5, 30.5606], zoom: 12.3, kind: 'water' },
    { uk: 'Русанівська протока', en: 'Rusanivska Strait', at: [50.4365, 30.5868], zoom: 13, kind: 'water' },
    { uk: 'Либідська площа', en: 'Lybidska Square', at: [50.4131, 30.5248], zoom: 12.6 },
    { uk: 'Деміївська площа', en: 'Demiivska Square', at: [50.4066, 30.5172], zoom: 13.4 },
    { uk: 'Контрактова площа', en: 'Kontraktova Square', at: [50.4658, 30.5151], zoom: 13 },
    { uk: 'Олімпійський стадіон', en: 'Olympic Stadium', at: [50.4335, 30.5213], zoom: 13 },
];

const BRIDGE_SHARE = 0.42;
const GAP_PX = 4;

const crosses = (a, b) => a.left < b.right + GAP_PX && a.right > b.left - GAP_PX && a.top < b.bottom + GAP_PX && a.bottom > b.top - GAP_PX;

function alongAngle(from, to) {
    const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
    return angle > 90 ? angle - 180 : angle <= -90 ? angle + 180 : angle;
}

function createKyivPlaces(isEnglish, parent) {
    const items = [...BRIDGES, ...PLACES].map((place) => {
        const node = L.DomUtil.create('span', `kyiv-place ${place.from ? 'bridge' : place.kind || ''}`.trim(), parent);
        const text = L.DomUtil.create('span', '', node);
        text.textContent = isEnglish ? place.en : place.uk;
        return { place, node, text };
    });

    const show = (map, taken) => {
        const zoom = map.getZoom();
        const kept = [...taken];
        items.forEach(({ place, node, text }) => {
            node.style.display = 'none';
            if (zoom < place.zoom) return;
            const from = place.from && map.latLngToLayerPoint(place.from);
            const to = place.to && map.latLngToLayerPoint(place.to);
            const point = place.from ? from.add(to).divideBy(2) : map.latLngToLayerPoint(place.at);
            node.style.display = '';
            L.DomUtil.setPosition(node, point.round());
            text.style.transform = `translate(-50%, -50%)${place.from ? ` rotate(${alongAngle(from, to).toFixed(1)}deg)` : ''}`;
            const box = text.getBoundingClientRect();
            const fits = place.from ? from.distanceTo(to) >= text.offsetWidth * BRIDGE_SHARE : !kept.some((other) => crosses(box, other));
            if (fits) kept.push(box);
            else node.style.display = 'none';
        });
    };

    return { show };
}

export { createKyivPlaces, alongAngle, BRIDGES, PLACES };
