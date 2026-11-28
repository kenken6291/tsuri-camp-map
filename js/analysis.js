/* analysis.js — 自分の釣果の傾向分析（Chart.js + Gemini） */
(function () {
  'use strict';
  const App = window.App;
  const { $, esc } = App;
  const charts = [];
  const COLORS = ['#0b4f6c', '#2f6b3a', '#c97c10', '#7a3e9d', '#b3261e', '#1f8a8a', '#6b6b2f', '#3b5bdb', '#a0522d', '#555'];
  const TIDE_ORDER = ['大潮', '中潮', '小潮', '長潮', '若潮', '不明'];

  function bar(canvas, labels, data, label, horizontal) {
    charts.push(new Chart(canvas, {
      type: 'bar',
      data: { labels: labels, datasets: [{ label: label, data: data, backgroundColor: labels.map((_, i) => COLORS[i % COLORS.length]) }] },
      options: {
        indexAxis: horizontal ? 'y' : 'x', responsive: true,
        plugins: { legend: { display: false } },
        scales: { x: { ticks: { font: { size: 14 } } }, y: { beginAtZero: true, ticks: { font: { size: 14 }, precision: 0 } } }
      }
    }));
  }

  App.route('analysis', async (el) => {
    charts.splice(0).forEach(c => c.destroy());
    el.innerHTML = `<h2>📊 傾向分析</h2>
      <p class="hint">自分の釣果をもとに、魚種別・月別・潮回り別に集計します。</p>
      <div class="row"><label class="grow">集計の単位<select id="an-unit"><option value="count">匹数</option><option value="times">釣行（記録）回数</option></select></label>
      <label class="grow">期間<select id="an-range"><option value="all">すべて</option><option value="365">直近1年</option><option value="90">直近3か月</option></select></label></div>
      <div id="an-body"><p class="hint">読み込み中…</p></div>`;
    let items = [];
    try { items = (await App.api('listItems', { type: 'catch', scope: 'mine', limit: 1000 }, { silent: true })).items; }
    catch (e) { return App.err(e); }

    const draw = () => {
      charts.splice(0).forEach(c => c.destroy());
      const unit = $('#an-unit').value;
      const range = $('#an-range').value;
      const since = range === 'all' ? 0 : Date.now() - Number(range) * 86400000;
      const list = items.filter(c => !since || new Date(c.datetime).getTime() >= since);
      if (!list.length) { $('#an-body').innerHTML = '<p class="empty">集計できる釣果がありません。まずは釣果を記録しましょう。</p>'; return; }
      const val = c => unit === 'count' ? (Number(c.count) || 1) : 1;
      const byFish = {}, byMonth = {}, byTide = {}, sizeMax = {};
      list.forEach(c => {
        const f = c.fish || '不明';
        byFish[f] = (byFish[f] || 0) + val(c);
        const m = new Date(c.datetime).getMonth() + 1;
        if (m) byMonth[m] = (byMonth[m] || 0) + val(c);
        const t = c.tide || '不明';
        byTide[t] = (byTide[t] || 0) + val(c);
        if (c.size) sizeMax[f] = Math.max(sizeMax[f] || 0, Number(c.size));
      });
      const fishSorted = Object.keys(byFish).sort((a, b) => byFish[b] - byFish[a]).slice(0, 10);
      const months = Array.from({ length: 12 }, (_, i) => i + 1);
      const tides = TIDE_ORDER.filter(t => byTide[t]);
      const total = list.reduce((s, c) => s + val(c), 0);
      const unitLabel = unit === 'count' ? '匹' : '回';
      $('#an-body').innerHTML = `
        <div class="card"><dl class="kv"><dt>記録数</dt><dd>${list.length}件</dd><dt>合計</dt><dd>${total}${unitLabel}</dd><dt>魚種数</dt><dd>${Object.keys(byFish).length}種</dd>
          <dt>最大サイズ</dt><dd>${Object.keys(sizeMax).sort((a, b) => sizeMax[b] - sizeMax[a]).slice(0, 3).map(f => esc(f) + ' ' + sizeMax[f] + 'cm').join('、') || '—'}</dd></dl></div>
        <div class="chart-box"><h3>魚種別（上位10）</h3><canvas id="ch-fish"></canvas></div>
        <div class="chart-box"><h3>月別</h3><canvas id="ch-month"></canvas></div>
        <div class="chart-box"><h3>潮回り別</h3><canvas id="ch-tide"></canvas></div>
        <button class="btn forest block" id="an-ai">🤖 AIに傾向コメントをもらう</button>
        <div id="an-ai-out"></div>`;
      bar($('#ch-fish'), fishSorted, fishSorted.map(f => byFish[f]), unitLabel, true);
      bar($('#ch-month'), months.map(m => m + '月'), months.map(m => byMonth[m] || 0), unitLabel);
      bar($('#ch-tide'), tides, tides.map(t => byTide[t]), unitLabel);
      $('#an-ai').addEventListener('click', async () => {
        // 個人情報や位置は送らず、集計値だけを送る
        const stats = {
          unit: unitLabel, records: list.length, total: total,
          byFish: byFish, byMonth: byMonth, byTide: byTide, maxSizeCm: sizeMax,
          byWeather: list.reduce((m, c) => { const w = c.weather || '不明'; m[w] = (m[w] || 0) + val(c); return m; }, {}),
          byHour: list.reduce((m, c) => { const h = new Date(c.datetime).getHours(); if (!isNaN(h)) m[h + '時'] = (m[h + '時'] || 0) + val(c); return m; }, {})
        };
        try {
          const r = await App.ai('trend', { stats: stats });
          $('#an-ai-out').innerHTML = App.aiBox(r.text, 'AIの傾向コメント（参考情報）');
          $('#an-ai-out').appendChild(App.TTS.button(r.text));
        } catch (e) { App.err(e); }
      });
    };
    $('#an-unit').addEventListener('change', draw);
    $('#an-range').addEventListener('change', draw);
    draw();
  });
})();
