/* ===== التقارير ===== */

const RPT = { preset: 'month', from: '', to: '', stamp: false, sections: { summary: true, stock: true, orders: true, returns: true, settle: true } };

function periodRange() {
  const t = todayISO();
  if (RPT.preset === 'today') return { from: t, to: t, label: 'تقرير يوم ' + dstr(t) };
  if (RPT.preset === 'week') { const d = new Date(); d.setDate(d.getDate() - 6); return { from: d.toISOString().slice(0, 10), to: t, label: 'آخر 7 أيام' }; }
  if (RPT.preset === 'month') return { from: t.slice(0, 8) + '01', to: t, label: 'شهر ' + dstr(t).slice(3) };
  return { from: RPT.from || t, to: RPT.to || t, label: dstr(RPT.from || t) + ' ← ' + dstr(RPT.to || t) };
}

function buildReport() {
  const { from, to, label } = periodRange();
  const inR = (d) => d && d >= from && d <= to;
  const delivered = S.orders.filter(o => o.status === 'delivered' && inR(o.delivered_date));
  const returned = S.orders.filter(o => o.status === 'returned' && inR(o.returned_date));
  const dispatched = S.orders.filter(o => inR(o.dispatch_date));
  const sales = delivered.reduce((a, o) => a + orderTotal(o), 0);
  const pieces = delivered.reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  const retPieces = returned.reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  const rate = (delivered.length + returned.length) ? (returned.length / (delivered.length + returned.length) * 100) : 0;
  const sm = stockMap();
  const settleRows = S.settlements.filter(s => (s.period_to || '') >= from && (s.period_from || '') <= to).map(s => {
    const r = settleCalc(s.carrier_id, s.period_from, s.period_to);
    return { carrier: carrierName(s.carrier_id), from: s.period_from, to: s.period_to, expected: r.expected, received: n(s.amount_received), diff: n(s.amount_received) - r.expected };
  });
  return { from, to, label, delivered, returned, dispatched, sales, pieces, retPieces, rate, sm, settleRows, total: sales };
}

function reportHTML(d) {
  const st = S.settings || {};
  const sec = [];
  if (RPT.sections.summary) sec.push(`
    <div class="rp-sec"><h4>الملخص</h4>
      <table class="rp-table">
        <tr><th>مبيعات متسلّمة</th><td class="num">${d.delivered.length} أوردر · ${d.pieces} قطعة</td><td class="num bold">${money(d.sales)}</td></tr>
        <tr><th>خرج للشحن</th><td class="num">${d.dispatched.length} أوردر</td><td class="num">—</td></tr>
        <tr><th>مرتجعات</th><td class="num">${d.returned.length} أوردر · ${d.retPieces} قطعة</td><td class="num">${d.rate.toFixed(1)}% نسبة مرتجع</td></tr>
      </table>
    </div>`);
  if (RPT.sections.stock) sec.push(`
    <div class="rp-sec"><h4>المخزون</h4>
      <table class="rp-table"><tr><th>القطعة</th><th>في المخزن</th><th>مع الشحن</th><th>متباع</th><th>مرتجع</th></tr>
      ${S.products.map(p => { const g = d.sm[p.$id] || {}; return `<tr><td>${esc(productLabel(p))}</td><td class="num">${g.warehouse || 0}</td><td class="num">${g.carrier || 0}</td><td class="num">${g.sold || 0}</td><td class="num">${g.returned || 0}</td></tr>`; }).join('')}
      </table>
    </div>`);
  if (RPT.sections.orders) sec.push(`
    <div class="rp-sec"><h4>الأوردرات المتسلّمة (${d.delivered.length})</h4>
      <table class="rp-table"><tr><th>#</th><th>العميل</th><th>الشحنة</th><th>التاريخ</th><th>المبلغ</th></tr>
      ${d.delivered.map(o => `<tr><td class="num">${esc(o.order_no)}</td><td>${esc(o.customer_name || '—')}</td><td class="num">${esc(o.shipment_no || '—')}</td><td class="num">${dstr(o.delivered_date)}</td><td class="num">${money(orderTotal(o))}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">مفيش</td></tr>'}
      </table>
      <div class="rp-total"><span>إجمالي المبيعات</span><span class="num">${money(d.sales)}</span></div>
    </div>`);
  if (RPT.sections.returns) sec.push(`
    <div class="rp-sec"><h4>المرتجعات (${d.returned.length})</h4>
      <table class="rp-table"><tr><th>#</th><th>العميل</th><th>التاريخ</th><th>شحن المرتجع</th></tr>
      ${d.returned.map(o => `<tr><td class="num">${esc(o.order_no)}</td><td>${esc(o.customer_name || '—')}</td><td class="num">${dstr(o.returned_date)}</td><td class="num">${money(o.ship_return_cost)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">مفيش</td></tr>'}
      </table>
    </div>`);
  if (RPT.sections.settle) sec.push(`
    <div class="rp-sec"><h4>تسويات شركات الشحن</h4>
      <table class="rp-table"><tr><th>الشركة</th><th>الفترة</th><th>المفروض</th><th>وصل</th><th>الفرق</th></tr>
      ${d.settleRows.map(s => `<tr><td>${esc(s.carrier)}</td><td class="num">${dstr(s.from)} ← ${dstr(s.to)}</td><td class="num">${money(s.expected)}</td><td class="num">${money(s.received)}</td><td class="num">${money(s.diff)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">مفيش تسويات في الفترة دي</td></tr>'}
      </table>
    </div>`);
  return `<div class="report-preview" id="rp">
    <div class="rp-head">
      <img src="logo-new.png" alt="">
      <div class="grow">
        <div class="rp-title">${esc(st.report_title || 'تقرير البراند')}</div>
        <div class="rp-sub">${esc(st.brand_name || 'Top Zero')} · ${esc(d.label)}</div>
        <div class="rp-sub">${dstr(d.from)} ← ${dstr(d.to)}</div>
      </div>
    </div>
    ${sec.join('')}
    ${RPT.stamp ? '<img src="stamp.png" class="rp-stamp" alt="ختم">' : ''}
    <div class="rp-foot">Designed by Eng. Hassan Elgrgawye</div>
  </div>`;
}

ROUTES.reports = (el) => {
  el.innerHTML = `
  <div class="card">
    <div class="sec-title" style="margin-top:0">الفترة</div>
    <div class="pill-tabs" id="p-preset">
      ${[['today', 'النهاردة'], ['week', 'أسبوع'], ['month', 'الشهر'], ['custom', 'مخصص']].map(([k, v]) => `<button data-p="${k}" class="${RPT.preset === k ? 'active' : ''}">${v}</button>`).join('')}
    </div>
    <div class="grid2 ${RPT.preset === 'custom' ? '' : 'hidden'}" id="custom-range">
      <label class="field"><span>من</span><input id="p-from" type="date" value="${RPT.from || todayISO()}"></label>
      <label class="field"><span>إلى</span><input id="p-to" type="date" value="${RPT.to || todayISO()}"></label>
    </div>
    <div class="sec-title">الأقسام</div>
    ${[['summary', 'الملخص'], ['stock', 'المخزون'], ['orders', 'الأوردرات المتسلّمة'], ['returns', 'المرتجعات'], ['settle', 'تسويات الشحن']].map(([k, v]) =>
      `<label class="check-row"><input type="checkbox" data-sec="${k}" ${RPT.sections[k] ? 'checked' : ''}><label>${v}</label></label>`).join('')}
    <button class="btn lime block" id="gen" style="margin-top:10px">تكوين التقرير</button>
  </div>
  <div id="rpt-out"></div>
  `;
  $$('#p-preset button', el).forEach(b => b.onclick = () => {
    RPT.preset = b.dataset.p;
    $$('#p-preset button', el).forEach(x => x.classList.toggle('active', x === b));
    $('#custom-range', el).classList.toggle('hidden', RPT.preset !== 'custom');
  });
  $$('[data-sec]', el).forEach(c => c.onchange = () => { RPT.sections[c.dataset.sec] = c.checked; });
  el.querySelector('#gen').onclick = () => {
    if (RPT.preset === 'custom') { RPT.from = $('#p-from', el).value; RPT.to = $('#p-to', el).value; }
    const d = buildReport();
    const out = $('#rpt-out', el);
    out.innerHTML = reportHTML(d) + `
      <div class="grid2" style="margin-top:10px">
        <button class="btn primary block" id="pdf">طباعة / PDF</button>
        <button class="btn block" id="img">صورة للمشاركة</button>
      </div>
      <button class="btn ${RPT.stamp ? 'lime' : ''} block" id="stamp" style="margin-top:8px">${RPT.stamp ? '✓ الختم مطبوع — اضغط للفكه' : 'اطبع الختم'}</button>
      <p class="tiny muted" style="text-align:center;margin-top:8px">الختم بيتطبع لما انت تضغط بس، مش تلقائي.</p>`;
    out.querySelector('#stamp').onclick = () => { RPT.stamp = !RPT.stamp; el.querySelector('#gen').click(); };
    out.querySelector('#pdf').onclick = () => printReport(d);
    out.querySelector('#img').onclick = () => imageReport(d);
    window._lastReport = d;
  };
  if (window._lastReport) el.querySelector('#gen').click();
};

function printReport(d) {
  const root = $('#print-root');
  root.innerHTML = reportHTML(d);
  root.style.display = 'block';
  setTimeout(() => { window.print(); setTimeout(() => { root.style.display = 'none'; root.innerHTML = ''; }, 800); }, 120);
}

/* ---------- صورة التقرير (كانفس) ---------- */
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }

async function imageReport(d) {
  busy(true);
  try {
    const [logo, stamp] = await Promise.all([loadImg('logo-new.png'), RPT.stamp ? loadImg('stamp.png') : Promise.resolve(null)]);
    const W = 1000, P = 44;
    const rows = [];
    const push = (t, o = {}) => rows.push({ t, ...o });
    push((S.settings?.report_title || 'تقرير البراند'), { size: 40, weight: 800, gap: 6 });
    push(`${S.settings?.brand_name || 'Top Zero'} · ${d.label}`, { size: 22, color: '#555' });
    push(`${dstr(d.from)} ← ${dstr(d.to)}`, { size: 22, color: '#777', gap: 26 });
    if (RPT.sections.summary) {
      push('الملخص', { size: 26, weight: 800, gap: 12, rule: true });
      push(`مبيعات متسلّمة: ${d.delivered.length} أوردر · ${d.pieces} قطعة — ${money(d.sales)}`, { size: 23 });
      push(`خرج للشحن: ${d.dispatched.length} أوردر`, { size: 23 });
      push(`مرتجعات: ${d.returned.length} أوردر · ${d.retPieces} قطعة — نسبة المرتجع ${d.rate.toFixed(1)}%`, { size: 23, gap: 18 });
    }
    if (RPT.sections.stock) {
      push('المخزون', { size: 26, weight: 800, gap: 10, rule: true });
      S.products.forEach(p => { const g = d.sm[p.$id] || {}; push(`${productLabel(p)}   —   مخزن ${g.warehouse || 0} · شحن ${g.carrier || 0} · متباع ${g.sold || 0}`, { size: 21 }); });
      rows.push({ t: '', gap: 12 });
    }
    if (RPT.sections.orders) {
      push(`الأوردرات المتسلّمة (${d.delivered.length})`, { size: 26, weight: 800, gap: 10, rule: true });
      d.delivered.slice(0, 40).forEach(o => push(`#${o.order_no} · ${o.customer_name || '—'} · ${dstr(o.delivered_date)} — ${money(orderTotal(o))}`, { size: 21 }));
      if (d.delivered.length > 40) push(`+ ${d.delivered.length - 40} أوردر كمان`, { size: 20, color: '#777' });
      push(`الإجمالي: ${money(d.sales)}`, { size: 24, weight: 800, gap: 16 });
    }
    if (RPT.sections.returns) {
      push(`المرتجعات (${d.returned.length})`, { size: 26, weight: 800, gap: 10, rule: true });
      d.returned.slice(0, 25).forEach(o => push(`#${o.order_no} · ${o.customer_name || '—'} · ${dstr(o.returned_date)} — شحن ${money(o.ship_return_cost)}`, { size: 21 }));
      if (!d.returned.length) push('مفيش مرتجعات في الفترة دي', { size: 21, color: '#777' });
      rows.push({ t: '', gap: 12 });
    }
    if (RPT.sections.settle) {
      push('تسويات شركات الشحن', { size: 26, weight: 800, gap: 10, rule: true });
      d.settleRows.forEach(s => push(`${s.carrier}: المفروض ${money(s.expected)} · وصل ${money(s.received)} · الفرق ${money(s.diff)}`, { size: 21 }));
      if (!d.settleRows.length) push('مفيش تسويات في الفترة دي', { size: 21, color: '#777' });
    }
    push('Designed by Eng. Hassan Elgrgawye', { size: 17, color: '#999', gap: 24, center: true });

    let H = P;
    rows.forEach(r => { H += (r.size || 22) * 1.65 + (r.gap || 4); });
    H += 40;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.direction = 'rtl'; ctx.textAlign = 'right';
    // header logo
    ctx.drawImage(logo, W - P - 70, P - 6, 70, 70);
    let y = P + 8;
    const maxW = W - P * 2 - 80;
    for (const r of rows) {
      const size = r.size || 22;
      ctx.font = `${r.weight || 400} ${size}px "Segoe UI", system-ui, "Noto Kufi Arabic", Tahoma, sans-serif`;
      ctx.fillStyle = r.color || '#111';
      if (r.rule) { ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(P, y + 2); ctx.lineTo(W - P, y + 2); ctx.stroke(); y += 10; }
      ctx.textAlign = r.center ? 'center' : 'right';
      const x = r.center ? W / 2 : W - P;
      const words = String(r.t).split(' ');
      let line = '', first = true;
      const lines = [];
      for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
      }
      if (line) lines.push(line);
      for (const ln of lines) {
        if (first) y += size * 1.25; else y += size * 1.15;
        ctx.fillText(ln, x, y);
        first = false;
      }
      y += r.gap || 4;
    }
    if (stamp) { ctx.globalAlpha = .9; ctx.drawImage(stamp, P, H - 150, 120, 120); ctx.globalAlpha = 1; }
    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
    const file = new File([blob], 'report-' + d.from + '.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'تقرير البراند' });
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast('تم تنزيل الصورة');
    }
  } catch (e) { console.error(e); toast('فشل تكوين الصورة', true); }
  finally { busy(false); }
}
