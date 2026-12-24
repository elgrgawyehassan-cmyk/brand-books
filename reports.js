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
  const delivered = S.orders.filter(o => !!o.delivered_date && inR(o.delivered_date));
  const returned = S.orders.filter(o => o.status === 'returned' && inR(o.returned_date));
  const cancelled = S.orders.filter(o => o.status === 'cancelled' && inR((o.created_at || '').slice(0, 10)));
  const dispatched = S.orders.filter(o => inR(o.dispatch_date));
  const gross = delivered.reduce((a, o) => a + n(o.total || orderTotal(o)), 0);
  const returnsValue = returned.reduce((a, o) => a + n(o.total || orderTotal(o)), 0);
  const retShip = returned.reduce((a, o) => a + n(o.ship_return_cost), 0);
  const sales = gross - returnsValue;
  const pieces = delivered.reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  const retPieces = returned.reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  const cancelPieces = cancelled.reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  const rate = (delivered.length + returned.length) ? (returned.length / (delivered.length + returned.length) * 100) : 0;
  const sm = stockMap();
  const settleRows = S.settlements.filter(s => (s.period_to || '') >= from && (s.period_from || '') <= to).map(s => {
    const r = settleCalc(s);
    return { carrier: carrierName(s.carrier_id), from: s.period_from, to: s.period_to, count: r.orders.length, expected: r.expected, received: n(s.amount_received), diff: n(s.amount_received) - r.expected };
  });
  const openDelivered = S.orders.filter(o => !!o.delivered_date && !o.settlement_id && inR(o.delivered_date));
  // القطع اللي خرجت للشحن في الفترة (إرساليات + أوردرات مباشرة)
  const batchPieces = S.batches.filter(b => inR(b.dispatch_date)).reduce((a, b) => a + n(b.qty), 0)
    + S.orders.filter(o => !o.batch_id && o.status !== 'returned' && o.status !== 'cancelled' && inR(o.dispatch_date)).reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  // شحن المرتجعات المتحمّل على حسابه (من التسويات)
  const settleFees = S.settlements.filter(s => (s.period_to || '') >= from && (s.period_from || '') <= to).reduce((a, s) => a + n(s.fees), 0);
  const received = settleRows.reduce((a, x) => a + x.received, 0);
  const openValue = openDelivered.reduce((a, o) => a + n(o.total || orderTotal(o)), 0);
  // المرتجع بيرجع مخزون، مش بينقص من الفلوس — اللي بيتخصم هو شحن المرتجع
  const net = gross - settleFees;
  return { from, to, label, delivered, returned, cancelled, cancelPieces, dispatched, gross, returnsValue, retShip, sales, pieces, retPieces, rate, sm, settleRows, openDelivered, openValue, batchPieces, settleFees, received, net, total: net };
}

function reportHTML(d) {
  const st = S.settings || {};
  const sec = [];
  if (RPT.sections.summary) sec.push(`
    <div class="rp-sec"><h4>الملخص</h4>
      <table class="rp-table">
        <tr><th>خرج للشحن</th><td class="num">${d.batchPieces} قطعة</td><td class="num">—</td></tr>
        <tr><th>أوردرات متسلّمة</th><td class="num">${d.delivered.length} أوردر · ${d.pieces} قطعة</td><td class="num bold">${money(d.gross)}</td></tr>
        <tr><th>مرتجع وصل المخزن</th><td class="num">${d.returned.length} أوردر · ${d.retPieces} قطعة</td><td class="num">—</td></tr>
        <tr><th>شحن مرتجع متحمّل</th><td class="num">${d.settleFees ? 'من التسوية' : '—'}</td><td class="num">${d.settleFees ? '− ' + money(d.settleFees) : '—'}</td></tr>
        <tr><th>الإجمالي المستحق</th><td class="num"></td><td class="num bold">${money(d.net)}</td></tr>
        <tr><th>اتسلّم من الشركة</th><td class="num">${d.settleRows.length} تسوية</td><td class="num">${money(d.received)}</td></tr>
        <tr><th>أوردرات ملغية</th><td class="num">${d.cancelled.length} أوردر · ${d.cancelPieces} قطعة</td><td class="num">—</td></tr>
        <tr><th>لسه مستحق ليك</th><td class="num">${d.openDelivered.length} أوردر</td><td class="num bold">${money(d.openValue)}</td></tr>
        <tr><th>نسبة المرتجع</th><td class="num"></td><td class="num">${d.rate.toFixed(1)}%</td></tr>
      </table>
    </div>`);
  if (RPT.sections.stock) sec.push(`
    <div class="rp-sec"><h4>المخزون</h4>
      <table class="rp-table"><tr><th>القطعة</th><th>مخزن</th><th>مع الشحن</th><th>متباع</th><th>مرتجع</th></tr>
      ${S.products.map(p => { const g = d.sm[p.$id] || {}; return `<tr><td>${esc(productLabel(p))}</td><td class="num">${g.warehouse || 0}</td><td class="num">${g.carrier || 0}</td><td class="num">${g.sold || 0}</td><td class="num">${g.returned || 0}</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">مفيش منتجات</td></tr>'}
      </table>
    </div>`);
  if (RPT.sections.orders) sec.push(`
    <div class="rp-sec"><h4>الأوردرات المتسلّمة (${d.delivered.length})</h4>
      <table class="rp-table"><tr><th>#</th><th>العميل</th><th>الشحنة</th><th>التاريخ</th><th>المبلغ</th></tr>
      ${d.delivered.map(o => `<tr><td class="num">${esc(o.order_no)}</td><td>${esc(o.customer_name || '—')}</td><td class="num">${esc(o.shipment_no || '—')}</td><td class="num">${dstr(o.delivered_date)}</td><td class="num">${money(orderTotal(o))}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">مفيش</td></tr>'}
      </table>
      <div class="rp-total"><span>إجمالي المبيعات</span><span class="num">${money(d.gross)}</span></div>
    </div>`);
  if (RPT.sections.returns) sec.push(`
    <div class="rp-sec"><h4>المرتجعات (${d.returned.length})</h4>
      <table class="rp-table"><tr><th>#</th><th>العميل</th><th>التاريخ</th><th>شحن المرتجع</th></tr>
      ${d.returned.map(o => `<tr><td class="num">${esc(o.order_no)}</td><td>${esc(o.customer_name || '—')}</td><td class="num">${dstr(o.returned_date)}</td><td class="num">${money(o.ship_return_cost)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">مفيش</td></tr>'}
      </table>
    </div>`);
  if (RPT.sections.returns && d.cancelled.length) sec.push(`
    <div class="rp-sec"><h4>الأوردرات الملغية (${d.cancelled.length})</h4>
      <table class="rp-table"><tr><th>#</th><th>القطعة</th><th>الكمية</th><th>التاريخ</th></tr>
      ${d.cancelled.map(o => `<tr><td class="num">${esc(o.order_no)}</td><td>${esc((orderLines(o.$id)[0] || {}).product_label || '—')}</td><td class="num">${orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0)}</td><td class="num">${dstr((o.created_at || '').slice(0, 10))}</td></tr>`).join('')}
      </table>
    </div>`);
  if (RPT.sections.settle) sec.push(`
    <div class="rp-sec"><h4>تسويات شركات الشحن</h4>
      <table class="rp-table"><tr><th>الشركة</th><th>الفترة</th><th>المفروض</th><th>وصل</th><th>الفرق</th></tr>
      ${d.settleRows.map(x => `<tr><td>${esc(x.carrier)}</td><td class="num">${dstr(x.from)} ← ${dstr(x.to)}</td><td class="num">${money(x.expected)}</td><td class="num">${money(x.received)}</td><td class="num">${money(x.diff)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">مفيش تسويات في الفترة دي</td></tr>'}
      </table>
      ${d.openValue ? `<div class="rp-total"><span>مستحق ليك من الشركة (${d.openDelivered.length} أوردر متسلّم لسه)</span><span class="num">${money(d.openValue)}</span></div>` : ''}
    </div>`);
  return `<div class="report-preview" id="rp">
    <div class="rp-band">
      <img src="logo-new.png" alt="Top Zero">
      <div class="grow">
        <div class="rp-title">${esc(st.report_title || 'تقرير البراند')}</div>
        <div class="rp-sub">${esc(st.brand_name || 'Top Zero')} · ${esc(d.label)}</div>
        <div class="rp-sub">${dstr(d.from)} ← ${dstr(d.to)}</div>
      </div>
    </div>
    <div class="rp-body">${sec.join('')}</div>
    <div class="rp-foot">
      <div class="credit-line">Designed by Eng. Hassan Elgrgawye</div>
      <div class="rp-stamp-slot">${RPT.stamp ? '<img src="stamp.png" alt="ختم">' : 'مكان الختم'}</div>
    </div>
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
    const W = 1080, P = 56, MAXW = W - P * 2;
    const font = (w, s2) => `${w} ${s2}px "Segoe UI", system-ui, "Noto Kufi Arabic", Tahoma, sans-serif`;
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d');
    ctx.direction = 'rtl';
    const blocks = [];
    const H = (t) => blocks.push({ kind: 'h', t });
    const R = (label, value, opt = {}) => blocks.push({ kind: 'r', label, value, ...opt });
    const SPC = (h) => blocks.push({ kind: 's', h });

    if (RPT.sections.summary) {
      H('الملخص');
      R('مبيعات متسلّمة', `${money(d.sales)}  ·  ${d.delivered.length} أوردر · ${d.pieces} قطعة`, { strong: true });
      R('خرج للشحن', `${d.dispatched.length} أوردر`);
      R('مرتجعات', `${d.returned.length} أوردر · ${d.retPieces} قطعة  ·  ${d.rate.toFixed(1)}%`);
      SPC(18);
    }
    if (RPT.sections.stock) {
      H('المخزون');
      S.products.forEach(p => { const g = d.sm[p.$id] || {}; R(productLabel(p), `مخزن ${g.warehouse || 0} · شحن ${g.carrier || 0} · متباع ${g.sold || 0}`); });
      SPC(18);
    }
    if (RPT.sections.orders) {
      H(`الأوردرات المتسلّمة (${d.delivered.length})`);
      d.delivered.forEach(o => R(`#${o.order_no} · ${o.customer_name || '—'}`, `${money(orderTotal(o))}  ·  ${dstr(o.delivered_date)}`));
      if (!d.delivered.length) R('مفيش أوردرات متسلّمة في الفترة دي', '');
      R('إجمالي المبيعات', money(d.sales), { total: true });
      SPC(18);
    }
    if (RPT.sections.returns) {
      H(`المرتجعات (${d.returned.length})`);
      d.returned.forEach(o => R(`#${o.order_no} · ${o.customer_name || '—'}`, `${money(o.ship_return_cost)} شحن  ·  ${dstr(o.returned_date)}`));
      if (!d.returned.length) R('مفيش مرتجعات في الفترة دي', '');
      SPC(18);
    }
    if (RPT.sections.settle) {
      H('تسويات شركات الشحن');
      d.settleRows.forEach(x => R(`${x.carrier} · ${dstr(x.from)} ← ${dstr(x.to)}`, `وصل ${money(x.received)} · الفرق ${money(x.diff)}`));
      if (!d.settleRows.length) R('مفيش تسويات في الفترة دي', '');
    }

    // measure
    const headerH = 200, footerH = 190, lineH = 44;
    const wrap = (text, maxW, f) => {
      ctx.font = f;
      const words = String(text).split(' '); const lines = []; let cur = '';
      for (const w of words) { const t2 = cur ? cur + ' ' + w : w; if (ctx.measureText(t2).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t2; }
      if (cur) lines.push(cur); return lines;
    };
    let bodyH = 0;
    for (const b of blocks) {
      if (b.kind === 's') { bodyH += b.h; continue; }
      if (b.kind === 'h') { bodyH += 64; continue; }
      const f = font(b.total || b.strong ? 800 : 500, 27);
      const lw = wrap(b.label, MAXW - 330, f).length;
      bodyH += Math.max(1, lw) * 34 + 18;
    }
    const Hc = headerH + bodyH + 30 + footerH;
    cv.width = W; cv.height = Hc;
    const g = cv.getContext('2d');
    g.direction = 'rtl';

    // background + header band
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, Hc);
    g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, W, headerH);
    g.fillStyle = '#c9f53d'; g.fillRect(0, headerH, W, 8);
    g.drawImage(logo, W - P - 108, 46, 108, 108);
    g.textAlign = 'right'; g.fillStyle = '#ffffff';
    g.font = font(800, 42); g.fillText(S.settings?.report_title || 'تقرير البراند', W - P - 130, 92);
    g.font = font(500, 26); g.fillStyle = '#b9beb4';
    g.fillText(`${S.settings?.brand_name || 'Top Zero'} · ${d.label}`, W - P - 130, 136);
    g.fillText(`${dstr(d.from)} ← ${dstr(d.to)}`, W - P - 130, 172);

    let y = headerH + 52;
    for (const b of blocks) {
      if (b.kind === 's') { y += b.h; continue; }
      if (b.kind === 'h') {
        g.fillStyle = '#c9f53d'; g.fillRect(W - P - 6, y - 26, 6, 30);
        g.fillStyle = '#0b0b0b'; g.font = font(800, 31); g.textAlign = 'right';
        g.fillText(b.t, W - P - 20, y);
        y += 64; continue;
      }
      const isStrong = b.total || b.strong;
      const f = font(isStrong ? 800 : 500, 27);
      const lines = wrap(b.label, MAXW - 340, f);
      g.textAlign = 'right'; g.fillStyle = isStrong ? '#0b0b0b' : '#2a2d28';
      g.font = f;
      lines.forEach((ln, i) => g.fillText(ln, W - P, y + i * 34));
      if (b.value) {
        g.textAlign = 'left'; g.fillStyle = isStrong ? '#0b0b0b' : '#4a4f47';
        g.font = font(isStrong ? 800 : 600, 27);
        g.fillText(b.value, P, y);
      }
      y += Math.max(1, lines.length) * 34 + 18;
      if (b.total) { g.strokeStyle = '#0b0b0b'; g.lineWidth = 3; g.beginPath(); g.moveTo(P, y - 26); g.lineTo(W - P, y - 26); g.stroke(); }
    }

    // footer
    const fy = Hc - footerH + 34;
    g.strokeStyle = '#dfe3d6'; g.lineWidth = 2; g.setLineDash([8, 8]);
    g.beginPath(); g.moveTo(P, fy - 22); g.lineTo(W - P, fy - 22); g.stroke(); g.setLineDash([]);
    g.textAlign = 'right'; g.fillStyle = '#a8ada4'; g.font = font(500, 22);
    g.fillText('Designed by Eng. Hassan Elgrgawye', W - P, fy + 42);
    if (stamp) { g.globalAlpha = .92; g.drawImage(stamp, P, fy - 14, 130, 130); g.globalAlpha = 1; }

    const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    window.__lastReportBlob = blob;
    const file = new File([blob], 'top-zero-report-' + d.from + '.png', { type: 'image/png' });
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
