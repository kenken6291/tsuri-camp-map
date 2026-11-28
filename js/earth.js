/* earth.js — Google Earth Studio プロジェクトファイル（.esp）の生成 */
(function () {
  'use strict';
  const App = window.App;
  const { $, esc } = App;

  const RANGE = {
    lng: [-180, 180], lat: [-89.9999, 89.9999], alt: [1, 65117481]
  };
  const norm = (v, r) => (v - r[0]) / (r[1] - r[0]);
  const kf = (time, value) => ({
    time: time, value: value,
    transitionIn: { x: 0, y: 0, influence: 0 },
    transitionOut: { x: 0, y: 0, influence: 0 }
  });

  /**
   * カメラ経路を作る
   * @return {Array<{t,lat,lng,alt}>} t は 0〜1
   */
  function buildPath(p, o) {
    const lat0 = Number(p.lat), lng0 = Number(p.lng);
    const mPerDegLat = 111320, mPerDegLng = 111320 * Math.cos(lat0 * Math.PI / 180);
    const at = (theta, r, alt) => ({
      lat: lat0 + (r * Math.cos(theta)) / mPerDegLat,
      lng: lng0 + (r * Math.sin(theta)) / mPerDegLng,
      alt: alt
    });
    const path = [];
    const orbitStart = o.approach ? 0.3 : 0;
    if (o.approach) {
      path.push(Object.assign({ t: 0 }, at(Math.PI, o.radius * 6, o.altitude * 12)));
      path.push(Object.assign({ t: 0.15 }, at(Math.PI, o.radius * 2.5, o.altitude * 4)));
    }
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const theta = Math.PI + (2 * Math.PI * o.turns) * (i / n);
      const t = orbitStart + (1 - orbitStart) * (i / n);
      path.push(Object.assign({ t: Math.round(t * 10000) / 10000 }, at(theta, o.radius, o.altitude)));
    }
    return path;
  }

  function buildEsp(p, o) {
    const fps = 30;
    const frames = Math.round(o.seconds * fps);
    const path = buildPath(p, o);
    const attr = (type, range, keys) => ({ type: type, value: { maxValueRange: range[1], minValueRange: range[0] }, keyframes: keys });
    return {
      modelVersion: 16,
      settings: {
        name: (p.name || 'point') + '_空撮',
        frameRate: fps,
        dimensions: { width: o.width, height: o.height },
        duration: frames,
        timeFormat: 'frames'
      },
      scenes: [{
        animationModel: { roving: false, logarithmic: false, groupedPosition: true },
        duration: frames,
        attributes: [{
          type: 'cameraGroup',
          attributes: [
            {
              type: 'cameraPositionGroup',
              attributes: [{
                type: 'position',
                value: { maxValueRange: 71488366.22893658, minValueRange: 0 },
                attributes: [
                  attr('longitude', RANGE.lng, path.map(k => kf(k.t, norm(k.lng, RANGE.lng)))),
                  attr('latitude', RANGE.lat, path.map(k => kf(k.t, norm(k.lat, RANGE.lat)))),
                  attr('altitude', RANGE.alt, path.map(k => kf(k.t, norm(k.alt, RANGE.alt))))
                ]
              }]
            },
            {
              type: 'cameraTargetEffect',
              attributes: [
                {
                  type: 'poi',
                  value: { maxValueRange: 71488366.22893658, minValueRange: 0 },
                  attributes: [
                    attr('longitudePOI', RANGE.lng, [kf(0, norm(Number(p.lng), RANGE.lng))]),
                    attr('latitudePOI', RANGE.lat, [kf(0, norm(Number(p.lat), RANGE.lat))]),
                    attr('altitudePOI', [-6371000, 65117481], [kf(0, norm(o.targetAlt, [-6371000, 65117481]))])
                  ]
                },
                { type: 'influence', value: { maxValueRange: 1, minValueRange: 0 }, keyframes: [kf(0, 1)] }
              ]
            }
          ]
        }]
      }],
      playbackManager: { range: { start: 0, end: frames } }
    };
  }

  function download(name, text, mime) {
    const blob = new Blob([text], { type: mime || 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const safeName = s => String(s || 'point').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);

  App.Earth = {
    render(container, p) {
      if (p.lat === '' || p.lat == null || p.locationHidden) {
        container.innerHTML = '<h3>🌍 Earth Studio 空撮</h3><p class="hint">位置が非公開のため、空撮プロジェクトは作れません。</p>';
        return;
      }
      container.innerHTML = `
        <h3>🌍 Google Earth Studio 空撮プロジェクト</h3>
        ${p.locationBlurred ? '<p class="notice">このポイントは約1kmぼかした位置です。空撮もぼかした位置が中心になります。</p>' : ''}
        <p class="hint">ポイントを中心に旋回・接近するカメラの設定ファイル（.esp）を作ります。Earth Studio で開いてレンダリングしてください。</p>
        <div class="grid-2">
          <label>動きかた<select class="e-mode"><option value="approach">接近してから旋回</option><option value="orbit">旋回のみ</option></select></label>
          <label>長さ（秒）<select class="e-sec"><option>10</option><option selected>20</option><option>30</option></select></label>
          <label>旋回の半径<select class="e-r"><option value="250">250m（近い）</option><option value="600" selected>600m</option><option value="1200">1.2km（広い）</option></select></label>
          <label>カメラの高さ<select class="e-alt"><option value="150">150m（低空）</option><option value="350" selected>350m</option><option value="800">800m（高空）</option></select></label>
          <label>回転数<select class="e-turns"><option value="0.5">半周</option><option value="1" selected>1周</option></select></label>
          <label>画面サイズ<select class="e-size"><option value="1920x1080" selected>横 1920×1080</option><option value="1080x1920">縦 1080×1920（スマホ）</option><option value="1280x720">横 1280×720（軽い）</option></select></label>
        </div>
        <div class="actions">
          <button type="button" class="btn primary e-dl">⬇ .esp をダウンロード</button>
          <button type="button" class="btn small e-copy">📋 座標をコピー</button>
          <button type="button" class="btn small e-json">⬇ キーフレーム表（CSV）</button>
        </div>
        <p class="hint">読み込めないときは、Earth Studio の「Quick Start → Orbit」で座標 <b class="e-coord"></b> を入力しても同じような映像が作れます。手順は「使い方」をご覧ください。</p>`;
      const coord = Number(p.lat).toFixed(5) + ', ' + Number(p.lng).toFixed(5);
      $('.e-coord', container).textContent = coord;
      const opts = () => {
        const [w, h] = $('.e-size', container).value.split('x').map(Number);
        return {
          approach: $('.e-mode', container).value === 'approach',
          seconds: Number($('.e-sec', container).value),
          radius: Number($('.e-r', container).value),
          altitude: Number($('.e-alt', container).value),
          turns: Number($('.e-turns', container).value),
          width: w, height: h, targetAlt: 0
        };
      };
      $('.e-dl', container).addEventListener('click', () => {
        const esp = buildEsp(p, opts());
        download(safeName(p.name) + '.esp', JSON.stringify(esp));
        App.toast('.esp をダウンロードしました');
      });
      $('.e-copy', container).addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(coord); App.toast('座標をコピーしました'); } catch (e) { window.prompt('座標', coord); }
      });
      $('.e-json', container).addEventListener('click', () => {
        const o = opts();
        const fps = 30, frames = o.seconds * fps;
        const rows = ['frame,latitude,longitude,altitude_m,target_lat,target_lng'].concat(
          buildPath(p, o).map(k => [Math.round(k.t * frames), k.lat.toFixed(6), k.lng.toFixed(6), Math.round(k.alt), Number(p.lat).toFixed(6), Number(p.lng).toFixed(6)].join(',')));
        download(safeName(p.name) + '_keyframes.csv', '﻿' + rows.join('\n'), 'text/csv');
      });
    },
    buildEsp: buildEsp
  };
})();
