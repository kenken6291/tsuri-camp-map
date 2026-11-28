/* tide.js — 潮汐グラフ（気象庁潮位表）と手入力フォールバック、AIコメント */
(function () {
  'use strict';
  const App = window.App;
  const { $, esc } = App;

  /** 月齢から潮回り（大潮・中潮…）を推定 */
  function moonAge(date) {
    const base = Date.UTC(2000, 0, 6, 18, 14);
    const days = (date.getTime() - base) / 86400000;
    return ((days % 29.530588853) + 29.530588853) % 29.530588853;
  }
  function tideName(dateStr) {
    const d = new Date((dateStr || App.today()) + 'T12:00:00+09:00');
    const a = Math.round(moonAge(d)) % 30;
    const table = { 0: '大潮', 1: '大潮', 2: '大潮', 3: '中潮', 4: '中潮', 5: '中潮', 6: '中潮', 7: '小潮', 8: '小潮', 9: '小潮', 10: '長潮', 11: '若潮', 12: '中潮', 13: '中潮',
      14: '大潮', 15: '大潮', 16: '大潮', 17: '大潮', 18: '中潮', 19: '中潮', 20: '中潮', 21: '中潮', 22: '小潮', 23: '小潮', 24: '小潮', 25: '長潮', 26: '若潮', 27: '中潮', 28: '中潮', 29: '大潮' };
    return { name: table[a] || '中潮', age: Math.round(moonAge(d) * 10) / 10 };
  }

  /** 手入力の満潮・干潮から毎時のなめらかな曲線を作る */
  function curveFromEvents(highs, lows) {
    const ev = [];
    const toH = t => { const m = String(t).match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) + Number(m[2]) / 60 : null; };
    highs.forEach(e => { const h = toH(e.time); if (h != null) ev.push({ h: h, lv: Number(e.level) || 150 }); });
    lows.forEach(e => { const h = toH(e.time); if (h != null) ev.push({ h: h, lv: Number(e.level) || 30 }); });
    ev.sort((a, b) => a.h - b.h);
    if (ev.length < 2) return null;
    // 前後に約6時間12分間隔で外挿
    const first = ev[0], last = ev[ev.length - 1];
    ev.unshift({ h: first.h - 6.2, lv: ev[1].lv });
    ev.push({ h: last.h + 6.2, lv: ev[ev.length - 2].lv });
    const out = [];
    for (let h = 0; h < 24; h++) {
      let i = 0;
      while (i < ev.length - 2 && ev[i + 1].h < h) i++;
      const a = ev[i], b = ev[i + 1];
      const t = Math.min(1, Math.max(0, (h - a.h) / (b.h - a.h)));
      out.push(Math.round(a.lv + (b.lv - a.lv) * (1 - Math.cos(Math.PI * t)) / 2));
    }
    return out;
  }

  let chart = null;
  function drawChart(canvas, hourly, title) {
    if (chart) { chart.destroy(); chart = null; }
    if (!window.Chart) return;
    chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: hourly.map((_, i) => i + '時'),
        datasets: [{ label: title, data: hourly, borderColor: '#0b4f6c', backgroundColor: 'rgba(11,79,108,.18)', fill: true, tension: .35, pointRadius: 3, borderWidth: 3 }]
      },
      options: {
        responsive: true, maintainAspectRatio: true,
        plugins: { legend: { labels: { font: { size: 15 } } } },
        scales: { y: { title: { display: true, text: '潮位 (cm)', font: { size: 14 } }, ticks: { font: { size: 14 } } }, x: { ticks: { font: { size: 13 } } } }
      }
    });
  }

  App.Tide = {
    tideName: tideName,
    /** ポイント詳細内に潮汐パネルを描く */
    render(container, point) {
      const today = App.today();
      container.innerHTML = `
        <h3>🌊 潮汐と狙い目</h3>
        <div class="row"><label class="grow">日付<input type="date" class="t-date" value="${today}"></label>
          <button type="button" class="btn small t-load">潮位を取得</button></div>
        <p class="t-info hint"></p>
        <div class="chart-box"><canvas class="t-chart" height="200"></canvas></div>
        <div class="t-events"></div>
        <details class="t-manual"><summary class="btn small ghost">✍️ 手入力する（取得できないとき）</summary>
          <p class="hint">潮見表などで調べた満潮・干潮の時刻と潮位（cm）を入れてください。</p>
          <div class="grid-2">
            <label>満潮1<input class="m-h1" placeholder="例 06:12" inputmode="numeric"></label><label>潮位<input class="m-h1l" type="number" placeholder="160"></label>
            <label>満潮2<input class="m-h2" placeholder="例 18:40" inputmode="numeric"></label><label>潮位<input class="m-h2l" type="number" placeholder="150"></label>
            <label>干潮1<input class="m-l1" placeholder="例 00:05" inputmode="numeric"></label><label>潮位<input class="m-l1l" type="number" placeholder="30"></label>
            <label>干潮2<input class="m-l2" placeholder="例 12:25" inputmode="numeric"></label><label>潮位<input class="m-l2l" type="number" placeholder="40"></label>
          </div>
          <button type="button" class="btn small t-manual-draw">グラフにする</button>
        </details>
        <label>狙いたい魚（任意）<input class="t-target" placeholder="例 アジ、クロダイ"></label>
        <button type="button" class="btn forest t-ai">🤖 狙い目の時間帯・立ち位置をAIに聞く</button>
        <div class="t-ai-out"></div>`;
      const state = { highs: [], lows: [], date: today };
      const info = $('.t-info', container);
      const showEvents = () => {
        const tn = tideName(state.date);
        $('.t-events', container).innerHTML = `<dl class="kv"><dt>潮回り</dt><dd>${tn.name}（月齢 約${tn.age}）</dd>
          <dt>満潮</dt><dd>${state.highs.map(e => esc(e.time) + '（' + e.level + 'cm）').join('、') || '—'}</dd>
          <dt>干潮</dt><dd>${state.lows.map(e => esc(e.time) + '（' + e.level + 'cm）').join('、') || '—'}</dd></dl>`;
      };
      const load = async () => {
        state.date = $('.t-date', container).value || today;
        if (point.locationHidden || point.lat === '' || point.lat == null) {
          info.textContent = 'このポイントは位置が非公開のため、潮位は手入力でご利用ください。';
          $('.t-manual', container).open = true; showEvents(); return;
        }
        try {
          const r = await App.api('getTide', { lat: point.lat, lng: point.lng, date: state.date }, { loadingText: '潮位表を取得中…' });
          if (!r.available) {
            info.textContent = (r.message || '取得できませんでした') + (r.station ? '（最寄り：' + r.station.name + '）' : '');
            $('.t-manual', container).open = true; showEvents(); return;
          }
          state.highs = r.highs; state.lows = r.lows;
          info.textContent = '観測地点：' + r.station.name + '（約' + r.station.distKm + 'km）／出典：' + r.source;
          drawChart($('.t-chart', container), r.hourly, r.date + ' ' + r.station.name);
          showEvents();
        } catch (e) {
          info.textContent = '取得できませんでした。手入力をご利用ください。';
          $('.t-manual', container).open = true; showEvents();
        }
      };
      $('.t-load', container).addEventListener('click', load);
      $('.t-date', container).addEventListener('change', load);
      $('.t-manual-draw', container).addEventListener('click', () => {
        const g = c => $(c, container).value.trim();
        state.highs = [[g('.m-h1'), g('.m-h1l')], [g('.m-h2'), g('.m-h2l')]].filter(x => x[0]).map(x => ({ time: x[0], level: Number(x[1]) || 150 }));
        state.lows = [[g('.m-l1'), g('.m-l1l')], [g('.m-l2'), g('.m-l2l')]].filter(x => x[0]).map(x => ({ time: x[0], level: Number(x[1]) || 30 }));
        const curve = curveFromEvents(state.highs, state.lows);
        if (!curve) return App.toast('満潮・干潮をあわせて2つ以上入れてください', true);
        drawChart($('.t-chart', container), curve, state.date + '（手入力・目安）');
        info.textContent = '手入力の値から描いた目安の曲線です。';
        showEvents();
      });
      $('.t-ai', container).addEventListener('click', async () => {
        try {
          const r = await App.ai('tideComment', {
            name: point.name, pointType: point.type, memo: point.memo, date: state.date,
            tideName: tideName(state.date).name, highs: state.highs, lows: state.lows, target: $('.t-target', container).value
          });
          const out = $('.t-ai-out', container);
          out.innerHTML = App.aiBox(r.text, 'AIの狙い目コメント（参考情報・安全第一で）');
          out.appendChild(App.TTS.button(r.text));
        } catch (e) { App.err(e); }
      });
      load();
    }
  };
})();
