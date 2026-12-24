/* ===== الواجهات: الرئيسية والمخزون ===== */

ROUTES.home = (el) => {
  const sm = stockMap();
  const wk = new Date(); wk.setDate(wk.getDate() - 6);
  const from = wk.toISOString().slice(0, 10);
  const inW = (d) => d && d >= from;
  const delivered = S.orders.filter(o => inW(o.delivered_date));
  const returned = S.orders.filter(o => o.status === 'returned' && inW(o.returned_date));
  const returnedPieces = returned.reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  const piecesSold = delivered.reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  const gross = delivered.reduce((a, o) => a + n(o.total || orderTotal(o)), 0);
  const returnsValue = returned.reduce((a, o) => a + n(o.total || orderTotal(o)), 0);
  const net = gross - returnsValue;
  const dispatchedPieces = S.batches.filter(b => inW(b.dispatch_date)).reduce((a, b) => a + n(b.qty), 0)
    + S.orders.filter(o => !o.batch_id && o.status !== 'returned' && o.status !== 'cancelled' && inW(o.dispatch_date))
        .reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  const inWarehouse = Object.values(sm).reduce((a, g) => a + g.warehouse, 0);
  const withCarrier = Object.values(sm).reduce((a, g) => a + g.carrier, 0);
  const soldAll = Object.values(sm).reduce((a, g) => a + g.sold, 0);
  const transit = Object.values(sm).reduce((a, g) => a + g.transit, 0);
  const recent = [...S.orders].sort((a, b) => n(b.order_no) - n(a.order_no)).slice(0, 4);
  const brand = (S.settings?.brand_name || 'TOP ZERO').toUpperCase();

  el.innerHTML = `
  <div class="hero">
    <div class="hero-top">
      <div class="hero-brand">
        <img class="hero-logo" src="logo-new.png" alt="">
        <div>
          <div class="hero-name">${esc(brand)}</div>
          <div class="hero-date">${new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        </div>
      </div>
      <span class="chip" style="background:rgba(255,255,255,.1);color:#fff;border-color:rgba(255,255,255,.16)">آخر 7 أيام</span>
    </div>
    <div class="hero-label">مبيعات متسلّمة</div>
    <div class="hero-value">${num(net)} <small>${esc(S.settings?.currency || 'ج.م')}</small></div>
    <div class="hero-foot">
      <div class="hero-chip"><b>${delivered.length}</b><span>أوردر متسلّم · ${piecesSold} قطعة</span></div>
      <div class="hero-chip"><b>${dispatchedPieces}</b><span>قطعة خرجت للشحن</span></div>
      <div class="hero-chip"><b>${returnedPieces}</b><span>مرتجع</span></div>
    </div>
  </div>

  <div class="tiles">
    <button class="tile dark" data-act="new-order">
      <span class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span>
      أوردر جديد
    </button>
    <button class="tile lime" data-act="new-stock">
      <span class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3v10M8 9l4 4 4-4"/><path d="M4 15v4h16v-4"/></svg></span>
      إدخال بضاعة
    </button>
    <button class="tile" data-act="go-shipping">
      <span class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 7h10v9H3z"/><path d="M13 10h4l3 3v3h-7z"/></svg></span>
      إرسالية للشحن
    </button>
    <button class="tile" data-act="go-reports">
      <span class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5"/></svg></span>
      تقرير
    </button>
  </div>

  <div class="sec-title"><b>المخزون دلوقتي</b><a href="#/stock" class="small muted">التفاصيل</a></div>
  <div class="grid3">
    <div class="stat"><div class="k">في المخزن</div><div class="v">${inWarehouse}</div></div>
    <div class="stat"><div class="k">مع الشحن</div><div class="v">${withCarrier}</div></div>
    <div class="stat"><div class="k">متباع</div><div class="v">${soldAll}</div></div>
  </div>
  ${transit ? `<div class="card tight" style="margin-top:10px"><div class="row between"><span class="chip dispatched">مرتجع في الطريق ${transit}</span><span class="tiny muted">مش محسوب في المخزن</span></div></div>` : ''}

  <div class="sec-title"><b>آخر الأوردرات</b><a href="#/orders" class="small muted">الكل</a></div>
  ${recent.length ? recent.map(o => orderRow(o)).join('') : '<div class="empty">مفيش أوردرات لسه — ابدأ بأوردر جديد</div>'}
  `;
  const fab = document.createElement('button');
  fab.className = 'fab'; fab.type = 'button'; fab.textContent = '✦'; fab.title = 'المساعد';
  fab.onclick = () => assistantOpen();
  el.appendChild(fab);
  el.querySelector('[data-act="new-order"]').onclick = () => go('#/orders/new');
  el.querySelector('[data-act="new-stock"]').onclick = () => stockInSheet();
  el.querySelector('[data-act="go-shipping"]').onclick = () => go('#/shipping');
  el.querySelector('[data-act="go-reports"]').onclick = () => go('#/reports');
  bindOrderRows(el);
};

function orderRow(o) {
  const total = orderTotal(o);
  const qty = orderLines(o.$id).reduce((a, l) => a + n(l.qty), 0);
  return `<div class="item" data-order="${o.$id}" style="cursor:pointer">
    <div class="thumb">#${esc(o.order_no || '—')}</div>
    <div class="grow">
      <div class="t">${esc(o.customer_name || 'بدون اسم')} <span class="chip ${o.status}">${STATUS[o.status] || o.status}</span></div>
      <div class="s">${qty} قطعة · ${money(total)} · ${esc(carrierName(o.carrier_id))}</div>
      <div class="tiny muted">${o.shipment_no ? 'شحنة: ' + esc(o.shipment_no) + ' · ' : ''}${dstr(o.dispatch_date)}</div>
    </div>
  </div>`;
}
function bindOrderRows(el) {
  $$('[data-order]', el).forEach(node => node.onclick = () => go('#/orders/' + node.dataset.order));
}

/* ---------- المخزون ---------- */
ROUTES.stock = (el) => {
  const sm = stockMap();
  const q = (S._stockQuery || '').trim();
  const list = S.products
    .filter(p => !q || [p.code, p.name, p.color, p.size, p.sku].join(' ').toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.code || a.name || '').localeCompare(b.code || b.name || ''));
  const totals = Object.values(sm).reduce((a, g) => ({
    warehouse: a.warehouse + g.warehouse, carrier: a.carrier + g.carrier, sold: a.sold + g.sold, returned: a.returned + g.returned, transit: a.transit + g.transit
  }), { warehouse: 0, carrier: 0, sold: 0, returned: 0, transit: 0 });

  el.innerHTML = `
  <div class="grid3" style="margin-bottom:10px">
    <div class="stat"><div class="k">في المخزن</div><div class="v">${totals.warehouse}</div></div>
    <div class="stat"><div class="k">مع الشحن</div><div class="v">${totals.carrier}</div></div>
    <div class="stat"><div class="k">متباع</div><div class="v">${totals.sold}</div></div>
  </div>
  ${totals.transit ? `<div class="card tight" style="margin-bottom:10px"><div class="row between"><span class="chip dispatched">مرتجع في الطريق ${totals.transit}</span><span class="tiny muted">مش محسوب في المخزن المتاح</span></div></div>` : ''}
  <div class="row" style="gap:8px;margin-bottom:8px">
    <button class="btn primary grow" data-act="add-product">+ منتج جديد</button>
    <button class="btn grow" data-act="stock-in">إدخال بضاعة</button>
  </div>
  <div class="search"><span class="ico">⌕</span><input id="stock-q" placeholder="دور بالموديل أو اللون أو المقاس" value="${esc(q)}"></div>
  <div id="stock-list">${list.length ? list.map(p => productRow(p, sm[p.$id])).join('') : '<div class="empty">مفيش منتجات. اضغط «منتج جديد».</div>'}</div>
  `;
  $('#stock-q', el).addEventListener('input', (e) => { S._stockQuery = e.target.value; ROUTES.stock(el); setTimeout(() => { const i = $('#stock-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 0); });
  el.querySelector('[data-act="add-product"]').onclick = () => productSheet();
  el.querySelector('[data-act="stock-in"]').onclick = () => stockInSheet();
  $$('[data-product]', el).forEach(node => node.onclick = () => productSheet(S.products.find(p => p.$id === node.dataset.product)));
};

function productRow(p, g) {
  g = g || { warehouse: 0, carrier: 0, sold: 0, returned: 0 };
  return `<div class="item" data-product="${p.$id}" style="cursor:pointer">
    <div class="thumb">${esc((p.size || p.code || '؟').slice(0, 4))}</div>
    <div class="grow">
      <div class="t">${esc([p.code, p.name].filter(Boolean).join(' — '))}</div>
      <div class="s">${esc([p.color, p.size].filter(Boolean).join(' · ') || '—')}</div>
      <div class="row wrap" style="gap:5px;margin-top:5px">
        <span class="chip">مخزن ${g.warehouse}</span>
        <span class="chip dispatched">مع الشحن ${g.carrier}</span>
        <span class="chip delivered">متباع ${g.sold}</span>
        ${g.returned ? `<span class="chip returned">مرتجع ${g.returned}</span>` : ''}
        ${g.transit ? `<span class="chip dispatched">في الطريق ${g.transit}</span>` : ''}
      </div>
    </div>
  </div>`;
}

/* ---------- نماذج المنتج ---------- */
function productSheet(p) {
  const isNew = !p;
  p = p || {};
  openSheet(isNew ? 'منتج جديد' : 'تعديل المنتج', `
    <label class="field"><span>الموديل / الكود</span><input id="f-code" value="${esc(p.code || '')}" placeholder="503"></label>
    <label class="field"><span>الاسم</span><input id="f-name" value="${esc(p.name || '')}" placeholder="هودي ميلتون"></label>
    <div class="grid2">
      <label class="field"><span>اللون</span><input id="f-color" value="${esc(p.color || '')}" placeholder="أسود"></label>
      <label class="field"><span>المقاس</span><input id="f-size" value="${esc(p.size || '')}" placeholder="L"></label>
    </div>
    <div class="grid2">
      <label class="field"><span>سعر افتراضي (اختياري)</span><input id="f-price" type="number" inputmode="decimal" value="${p.default_price != null ? p.default_price : ''}"></label>
      <label class="field"><span>SKU (اختياري)</span><input id="f-sku" value="${esc(p.sku || '')}"></label>
    </div>
    <label class="field"><span>ملاحظات</span><textarea id="f-notes">${esc(p.notes || '')}</textarea></label>
    <div class="actions">
      <button class="btn primary grow" id="save">حفظ</button>
      ${isNew ? '' : '<button class="btn danger" id="del">حذف</button>'}
    </div>
    ${isNew ? '' : '<div class="actions"><button class="btn grow" id="in">إدخال بضاعة للمنتج</button><button class="btn grow" id="adjust">تسوية كمية</button></div>'}
  `, (body) => {
    body.querySelector('#save').onclick = async () => {
      const data = {
        code: $('#f-code', body).value.trim(), name: $('#f-name', body).value.trim(),
        color: $('#f-color', body).value.trim(), size: $('#f-size', body).value.trim(),
        sku: $('#f-sku', body).value.trim(), notes: $('#f-notes', body).value.trim(),
        default_price: n($('#f-price', body).value), active: true,
        created_at: p.created_at || new Date().toISOString()
      };
      if (!data.code && !data.name) return toast('اكتب الموديل أو الاسم', true);
      busy(true);
      try {
        await saveRow('products', p.$id, data);
        await loadAll(); closeSheet(); route(); toast('تم الحفظ');
      } catch (e) { toast('فشل الحفظ', true); } finally { busy(false); }
    };
    if (!isNew) {
      body.querySelector('#del').onclick = async () => {
        if (!confirm('حذف المنتج؟ حركاته القديمة هتفضل في الأوردرات.')) return;
        busy(true);
        try { await delRow('products', p.$id); await loadAll(); closeSheet(); route(); toast('تم الحذف'); }
        catch (e) { toast('فشل الحذف', true); } finally { busy(false); }
      };
      body.querySelector('#in').onclick = () => { closeSheet(); stockInSheet(p.$id); };
      body.querySelector('#adjust').onclick = () => { closeSheet(); adjustSheet(p.$id); };
    }
  });
}

function stockInSheet(productId) {
  const opts = S.products.map(p => `<option value="${p.$id}" ${p.$id === productId ? 'selected' : ''}>${esc(productLabel(p))}</option>`).join('');
  openSheet('إدخال بضاعة', `
    <label class="field"><span>المنتج</span><select id="f-prod">${opts || '<option value="">مفيش منتجات</option>'}</select></label>
    <div class="grid2">
      <label class="field"><span>الكمية</span><input id="f-qty" type="number" inputmode="numeric" min="1" value="1"></label>
      <label class="field"><span>التاريخ</span><input id="f-date" type="date" value="${todayISO()}"></label>
    </div>
    <label class="field"><span>ملاحظة</span><input id="f-note" placeholder="دفعة من المصنع"></label>
    <div class="actions"><button class="btn primary block" id="save">تسجيل الدخول للمخزن</button></div>
  `, (body) => {
    body.querySelector('#save').onclick = async () => {
      const pid = $('#f-prod', body).value, qty = n($('#f-qty', body).value);
      if (!pid) return toast('اختار منتج', true);
      if (qty <= 0) return toast('الكمية لازم تكون أكبر من صفر', true);
      busy(true);
      try {
        await saveRow('stock_ins', null, { product_id: pid, qty, date: $('#f-date', body).value || todayISO(), note: $('#f-note', body).value.trim() });
        await loadAll(); closeSheet(); route(); toast('تم إدخال البضاعة');
      } catch (e) { toast('فشل الحفظ', true); } finally { busy(false); }
    };
  });
}

function adjustSheet(productId) {
  const opts = S.products.map(p => `<option value="${p.$id}" ${p.$id === productId ? 'selected' : ''}>${esc(productLabel(p))}</option>`).join('');
  openSheet('تسوية كمية', `
    <p class="small muted">استخدمها لو الجرد مختلف عن النظام. اكتب الكمية بالزيادة (+) أو بالنقص (−).</p>
    <label class="field"><span>المنتج</span><select id="f-prod">${opts}</select></label>
    <div class="grid2">
      <label class="field"><span>التعديل</span><input id="f-qty" type="number" inputmode="numeric" value="-1"></label>
      <label class="field"><span>التاريخ</span><input id="f-date" type="date" value="${todayISO()}"></label>
    </div>
    <label class="field"><span>السبب</span><input id="f-reason" placeholder="جرد / تالف"></label>
    <div class="actions"><button class="btn primary block" id="save">تسجيل التسوية</button></div>
  `, (body) => {
    body.querySelector('#save').onclick = async () => {
      const qty = n($('#f-qty', body).value);
      if (!qty) return toast('اكتب رقم غير صفر', true);
      busy(true);
      try {
        await saveRow('adjustments', null, { product_id: $('#f-prod', body).value, qty, date: $('#f-date', body).value || todayISO(), reason: $('#f-reason', body).value.trim() });
        await loadAll(); closeSheet(); route(); toast('تم تسجيل التسوية');
      } catch (e) { toast('فشل الحفظ', true); } finally { busy(false); }
    };
  });
}
