/* ===== الواجهات: الأوردرات ===== */

ROUTES.orders = (el, param) => {
  if (param === 'new') return orderForm(el, null);
  if (param && param.endsWith('/edit')) return orderForm(el, S.orders.find(x => x.$id === param.split('/')[0]));
  if (param) return orderDetail(el, param);
  return ordersList(el);
};

function ordersList(el) {
  const q = (S._ordQuery || '').trim().toLowerCase();
  const f = S._ordFilter || 'all';
  let list = [...S.orders].sort((a, b) => n(b.order_no) - n(a.order_no));
  if (f !== 'all') list = list.filter(o => o.status === f);
  if (q) list = list.filter(o => [o.order_no, o.shipment_no, o.customer_name, o.customer_phone].join(' ').toLowerCase().includes(q));
  const batchList = batchRowsFor(f, q);
  const batchPieces = batchList.reduce((a, x) => a + x.st.remaining, 0);
  el.innerHTML = `
  <button class="btn primary block" data-act="new" style="margin-bottom:10px">+ أوردر جديد</button>
  <div class="search"><span class="ico">⌕</span><input id="ord-q" placeholder="دور برقم الأوردر أو رقم الشحنة أو اسم العميل" value="${esc(S._ordQuery || '')}"></div>
  <div class="pill-tabs" id="ord-filter">
    ${[['all', 'الكل'], ['dispatched', 'مع الشحن'], ['delivered', 'متباع'], ['returned', 'مرتجع'], ['cancelled', 'ملغي']]
      .map(([k, v]) => `<button data-f="${k}" class="${f === k ? 'active' : ''}">${v}</button>`).join('')}
  </div>
  <div class="small muted" style="margin:2px 2px 8px">${list.length} أوردر · إجمالي ${money(list.reduce((a, o) => a + orderTotal(o), 0))}${batchPieces ? ` · ${batchPieces} قطعة مع الشحن` : ''}</div>
  ${batchList.map(x => batchRow(x)).join('')}
  ${list.length ? list.map(o => orderRow(o)).join('') : (batchList.length ? '' : '<div class="empty">مفيش نتايج</div>')}
  `;
  el.querySelector('[data-act="new"]').onclick = () => go('#/orders/new');
  const qi = $('#ord-q', el);
  qi.addEventListener('input', (e) => {
    S._ordQuery = e.target.value; ordersList(el);
    const i = $('#ord-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length);
  });
  $$('#ord-filter button', el).forEach(b => b.onclick = () => { S._ordFilter = b.dataset.f; ordersList(el); });
  bindOrderRows(el);
  $$('[data-batch]', el).forEach(node => node.onclick = () => batchDetail(S.batches.find(b => b.$id === node.dataset.batch)));
  $$('[data-bdeliver]', el).forEach(btn => btn.onclick = (e) => { e.stopPropagation(); deliverFromBatch(S.batches.find(b => b.$id === btn.dataset.bdeliver)); });
  $$('[data-breturn]', el).forEach(btn => btn.onclick = (e) => { e.stopPropagation(); returnFromBatch(S.batches.find(b => b.$id === btn.dataset.breturn)); });
}

/* القطع اللي مع شركة الشحن من الإرساليات — بتظهر في تبويب الأوردرات */
function batchRowsFor(f, q) {
  if (f !== 'all' && f !== 'dispatched') return [];
  return S.batches
    .map(b => ({ b, st: batchStats(b), p: productById(b.product_id) }))
    .filter(x => x.st.remaining > 0)
    .filter(x => !q || [productLabel(x.p), carrierName(x.b.carrier_id), 'ارسالية', 'إرسالية'].join(' ').toLowerCase().includes(q))
    .sort((a, c) => (c.b.dispatch_date || '').localeCompare(a.b.dispatch_date || ''));
}

function batchRow(x) {
  const { b, st, p } = x;
  return `<div class="item" data-batch="${b.$id}" style="cursor:pointer;align-items:flex-start">
    <div class="thumb" style="background:#eef7d6">⛟</div>
    <div class="grow">
      <div class="t">${esc(productLabel(p))} <span class="chip dispatched">إرسالية</span></div>
      <div class="s">${st.remaining} قطعة · ${money(n(b.unit_price))} للقطعة · ${esc(carrierName(b.carrier_id))}</div>
      <div class="tiny muted">${dstr(b.dispatch_date)}${b.date_estimated ? ' · تقديري' : ''}</div>
      <div class="row wrap" style="gap:6px;margin-top:8px">
        <button class="btn sm lime" data-bdeliver="${b.$id}">تسليم قطعة لعميل</button>
        <button class="btn sm" data-breturn="${b.$id}">رجوع للمخزن</button>
      </div>
    </div>
  </div>`;
}

/* ---------- أوردر جديد / تعديل ---------- */
function orderForm(el, order) {
  const isNew = !order;
  const o = order || { status: 'dispatched', dispatch_date: todayISO() };
  let lines = isNew ? [] : orderLines(order.$id).map(l => ({ product_id: l.product_id, qty: n(l.qty), unit_price: n(l.unit_price) }));
  if (!lines.length) lines = [{ product_id: '', qty: 1, unit_price: '' }];

  el.innerHTML = `
  <div class="row between" style="margin-bottom:8px">
    <h2 style="font-size:17px">${isNew ? 'أوردر جديد' : 'تعديل أوردر #' + esc(o.order_no)}</h2>
    <button class="btn sm" data-act="back">رجوع</button>
  </div>
  <div class="card">
    <label class="field"><span>شركة الشحن</span><select id="f-carrier">
      ${S.carriers.filter(c => c.active !== false).map(c => `<option value="${c.$id}" ${c.$id === o.carrier_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('') || '<option value="">أضف شركة شحن من تبويب الشحن</option>'}
    </select></label>
    <div class="grid2">
      <label class="field"><span>اسم العميل</span><input id="f-name" value="${esc(o.customer_name || '')}"></label>
      <label class="field"><span>تليفون العميل</span><input id="f-phone" type="tel" inputmode="tel" value="${esc(o.customer_phone || '')}"></label>
    </div>
    <label class="field"><span>العنوان</span><input id="f-addr" value="${esc(o.customer_address || '')}"></label>
    <div class="grid2">
      <label class="field"><span>رقم الشحنة (من الشركة)</span><input id="f-shipno" inputmode="numeric" value="${esc(o.shipment_no || '')}" placeholder="الباركود"></label>
      <label class="field"><span>تاريخ الخروج للشحن</span><input id="f-date" type="date" value="${esc(o.dispatch_date || todayISO())}"></label>
    </div>
    <label class="field"><span>تكلفة الشحن (اختياري — مش بتتخصم من الشركة)</span><input id="f-shipcost" type="number" inputmode="decimal" value="${o.ship_out_cost != null ? o.ship_out_cost : ''}"></label>
  </div>
  <div class="sec-title">القطع</div>
  <div id="lines"></div>
  <button class="btn block" data-act="addline" style="margin-bottom:10px">+ إضافة قطعة</button>
  <div class="card"><div class="row between"><span class="bold">الإجمالي</span><span class="bold num" id="total">0</span></div></div>
  <label class="field"><span>ملاحظات</span><textarea id="f-notes">${esc(o.notes || '')}</textarea></label>
  <button class="btn primary block" data-act="save">${isNew ? 'حفظ الأوردر' : 'حفظ التعديلات'}</button>
  `;
  el.querySelector('[data-act="back"]').onclick = () => go(isNew ? '#/orders' : '#/orders/' + o.$id);
  el.querySelector('[data-act="addline"]').onclick = () => { lines.push({ product_id: '', qty: 1, unit_price: '' }); drawLines(); };
  el.querySelector('[data-act="save"]').onclick = save;
  drawLines();

  function drawLines() {
    const box = $('#lines', el);
    box.innerHTML = lines.map((l, i) => `
      <div class="line-row">
        <label class="field"><span>القطعة</span><select data-i="${i}" class="lp">
          <option value="">اختار</option>
          ${S.products.map(p => `<option value="${p.$id}" ${p.$id === l.product_id ? 'selected' : ''}>${esc(productLabel(p))}</option>`).join('')}
        </select></label>
        <label class="field"><span>كمية</span><input data-i="${i}" class="lq" type="number" inputmode="numeric" min="1" value="${l.qty}"></label>
        <label class="field"><span>سعر</span><input data-i="${i}" class="lu" type="number" inputmode="decimal" value="${l.unit_price}"></label>
        <button class="del" data-i="${i}">✕</button>
      </div>`).join('');
    $$('.lp', box).forEach(s => s.onchange = () => {
      const i = +s.dataset.i; lines[i].product_id = s.value;
      const p = productById(s.value);
      if (p && !n(lines[i].unit_price) && n(p.default_price)) { lines[i].unit_price = n(p.default_price); drawLines(); return; }
      calc();
    });
    $$('.lq', box).forEach(inp => inp.oninput = () => { lines[+inp.dataset.i].qty = n(inp.value); calc(); });
    $$('.lu', box).forEach(inp => inp.oninput = () => { lines[+inp.dataset.i].unit_price = n(inp.value); calc(); });
    $$('.del', box).forEach(b => b.onclick = () => {
      lines.splice(+b.dataset.i, 1);
      if (!lines.length) lines.push({ product_id: '', qty: 1, unit_price: '' });
      drawLines();
    });
    calc();
  }
  function calc() {
    const t = lines.reduce((a, l) => a + n(l.qty) * n(l.unit_price), 0);
    const node = $('#total', el); if (node) node.textContent = money(t);
  }

  async function save() {
    const valid = lines.filter(l => l.product_id && n(l.qty) > 0);
    if (!valid.length) return toast('ضيف قطعة واحدة على الأقل', true);
    const data = {
      carrier_id: $('#f-carrier', el).value,
      customer_name: $('#f-name', el).value.trim(),
      customer_phone: $('#f-phone', el).value.trim(),
      customer_address: $('#f-addr', el).value.trim(),
      shipment_no: $('#f-shipno', el).value.trim(),
      dispatch_date: $('#f-date', el).value || todayISO(),
      ship_out_cost: n($('#f-shipcost', el).value),
      notes: $('#f-notes', el).value.trim(),
      status: o.status || 'dispatched',
      date_estimated: false,
      created_at: o.created_at || new Date().toISOString(),
      total: valid.reduce((a, l) => a + n(l.qty) * n(l.unit_price), 0)
    };
    busy(true);
    try {
      let id = o.$id;
      if (isNew) {
        data.order_no = S.orders.reduce((m, x) => Math.max(m, n(x.order_no)), 0) + 1;
        data.delivered_date = ''; data.returned_date = ''; data.ship_return_cost = 0;
        const created = await saveRow('orders', null, data);
        id = created.$id;
      } else {
        await saveRow('orders', id, data);
        for (const l of orderLines(id)) await delRow('order_lines', l.$id);
      }
      for (const l of valid) {
        await saveRow('order_lines', null, {
          order_id: id, product_id: l.product_id, product_label: productLabel(productById(l.product_id)),
          qty: n(l.qty), unit_price: n(l.unit_price)
        });
      }
      await loadAll();
      toast(isNew ? 'تم حفظ الأوردر #' + data.order_no : 'تم الحفظ');
      go('#/orders/' + id);
    } catch (e) { console.error(e); toast('فشل الحفظ', true); }
    finally { busy(false); }
  }
}

/* ---------- تفاصيل الأوردر ---------- */
function orderDetail(el, id) {
  const o = S.orders.find(x => x.$id === id);
  if (!o) { el.innerHTML = '<div class="empty">الأوردر مش موجود</div>'; return; }
  const lines = orderLines(id);
  el.innerHTML = `
  <div class="row between" style="margin-bottom:8px">
    <h2 style="font-size:17px">أوردر #${esc(o.order_no)} <span class="chip ${o.status}">${STATUS[o.status]}</span></h2>
    <button class="btn sm" data-act="back">رجوع</button>
  </div>
  <div class="card">
    <div class="row between"><span class="muted small">العميل</span><span class="bold">${esc(o.customer_name || '—')}</span></div>
    ${o.customer_phone ? `<div class="row between"><span class="muted small">التليفون</span><a class="bold" href="tel:${esc(o.customer_phone)}">${esc(o.customer_phone)}</a></div>` : ''}
    ${o.customer_address ? `<div class="row between"><span class="muted small">العنوان</span><span class="small" style="text-align:left">${esc(o.customer_address)}</span></div>` : ''}
    <div class="divider"></div>
    <div class="row between"><span class="muted small">رقم الشحنة</span><span class="bold num">${esc(o.shipment_no || '—')}</span></div>
    <div class="row between"><span class="muted small">شركة الشحن</span><span class="bold">${esc(carrierName(o.carrier_id))}</span></div>
    ${o.batch_id ? '<div class="row between"><span class="muted small">المصدر</span><span class="small">إرسالية للشحن</span></div>' : ''}
    <div class="row between"><span class="muted small">خارج للشحن</span><span class="small">${dstr(o.dispatch_date)}${o.date_estimated ? ' · <span class="chip" style="font-size:10px;padding:1px 7px">تقديري</span>' : ''}</span></div>
    ${o.delivered_date ? `<div class="row between"><span class="muted small">تاريخ التسليم</span><span class="small">${dstr(o.delivered_date)}</span></div>` : ''}
    ${o.returned_date ? `<div class="row between"><span class="muted small">تاريخ المرتجع</span><span class="small">${dstr(o.returned_date)}</span></div>` : ''}
    ${o.status === 'returned' ? `<div class="row between"><span class="muted small">حالة القطعة</span><span class="chip ${(o.return_state === 'received') ? 'delivered' : 'dispatched'}">${(o.return_state === 'received') ? 'رجعت المخزن' : 'مرتجع في الطريق'}</span></div>` : ''}
  </div>
  <div class="card">
    ${lines.map(l => `<div class="row between" style="padding:4px 0"><span class="small">${esc(l.product_label || productLabel(productById(l.product_id)))} × ${l.qty}</span><span class="num bold">${money(n(l.qty) * n(l.unit_price))}</span></div>`).join('')}
    <div class="divider"></div>
    <div class="row between"><span class="bold">الإجمالي</span><span class="bold num">${money(orderTotal(o))}</span></div>
    <div class="row between"><span class="muted small">شحن خارج</span><span class="small num">${money(o.ship_out_cost)}</span></div>
    ${o.status === 'returned' ? `<div class="row between"><span class="muted small">شحن المرتجع (عليك)</span><span class="small num">${money(o.ship_return_cost)}</span></div>` : ''}
  </div>
  ${o.notes ? `<div class="card"><div class="muted small">ملاحظات</div><div class="small">${esc(o.notes)}</div></div>` : ''}
  <div class="grid2">
    ${o.status === 'dispatched' ? `<button class="btn lime block" data-act="delivered">تم التسليم والدفع</button><button class="btn danger block" data-act="returned">مرتجع</button>` : ''}
    ${o.status === 'returned' && (o.return_state || '') !== 'received' ? '<button class="btn lime block" data-act="received">وصلت المخزن</button>' : ''}
    <button class="btn block" data-act="edit">تعديل</button>
    <button class="btn danger block" data-act="delete">حذف</button>
  </div>
  `;
  el.querySelector('[data-act="back"]').onclick = () => go('#/orders');
  el.querySelector('[data-act="edit"]').onclick = () => go('#/orders/' + id + '/edit');
  el.querySelector('[data-act="delete"]').onclick = async () => {
    if (!confirm('حذف الأوردر نهائي؟')) return;
    busy(true);
    try {
      for (const l of lines) await delRow('order_lines', l.$id);
      await delRow('orders', id); await loadAll(); toast('تم الحذف'); go('#/orders');
    } catch (e) { toast('فشل الحذف', true); } finally { busy(false); }
  };
  const dBtn = el.querySelector('[data-act="delivered"]');
  if (dBtn) dBtn.onclick = () => markSheet(id, 'delivered');
  const rBtn = el.querySelector('[data-act="returned"]');
  if (rBtn) rBtn.onclick = () => markSheet(id, 'returned');
  const gBtn = el.querySelector('[data-act="received"]');
  if (gBtn) gBtn.onclick = async () => {
    busy(true);
    try { await saveRow('orders', id, { return_state: 'received' }); await loadAll(); toast('رجعت المخزن'); route(); }
    catch (e) { toast('فشل', true); } finally { busy(false); }
  };
}

/* ---------- تسجيل التسليم / المرتجع ---------- */
function markSheet(id, kind) {
  const o = S.orders.find(x => x.$id === id);
  const isDel = kind === 'delivered';
  openSheet(isDel ? 'تم التسليم والدفع' : 'مرتجع', `
    <p class="small muted">${isDel ? 'البيعة بتتسجل النهاردة على إجمالي ' + money(orderTotal(o)) : 'القطعة بترجع للمخزن، وشحن المرتجع بيتخصم منك انت.'}</p>
    <label class="field"><span>${isDel ? 'تاريخ التسليم' : 'تاريخ المرتجع'}</span><input id="f-date" type="date" value="${todayISO()}"></label>
    ${isDel ? '' : `<label class="field"><span>تكلفة شحن المرتجع (عليك)</span><input id="f-cost" type="number" inputmode="decimal" value="${n(o.ship_out_cost)}"></label>
    <label class="check-row"><input type="checkbox" id="f-received"><label for="f-received">القطعة وصلت المخزن خلاص</label></label>`}
    <div class="actions"><button class="btn primary grow" id="ok">${isDel ? 'تأكيد التسليم والدفع' : 'تأكيد المرتجع'}</button></div>
  `, (body) => {
    body.querySelector('#ok').onclick = async () => {
      const d = $('#f-date', body).value || todayISO();
      const data = isDel
        ? { status: 'delivered', delivered_date: d, returned_date: '', ship_return_cost: 0 }
        : { status: 'returned', returned_date: d, delivered_date: '', ship_return_cost: n($('#f-cost', body).value), return_state: $('#f-received', body).checked ? 'received' : 'transit' };
      busy(true);
      try {
        await saveRow('orders', id, data); await loadAll(); closeSheet();
        toast(isDel ? 'تم تسجيل البيعة' : 'تم تسجيل المرتجع'); route();
      } catch (e) { toast('فشل الحفظ', true); } finally { busy(false); }
    };
  });
}

