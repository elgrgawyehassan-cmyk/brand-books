/* ===== الواجهات: الشحن والتسويات والإعدادات ===== */

ROUTES.shipping = (el) => {
  el.innerHTML = `
  <div class="sec-title" style="margin-top:0">شركات الشحن</div>
  <div id="carriers"></div>
  <button class="btn block" data-act="add-carrier" style="margin-bottom:6px">+ إضافة شركة شحن</button>
  <div class="sec-title"><b>الإرساليات</b></div>
  <button class="btn primary block" data-act="new-batch" style="margin-bottom:10px">+ إرسالية جديدة للشحن</button>
  <div id="batches"></div>
  <div class="sec-title">تسويات شركة الشحن</div>
  <div id="settle-summary"></div>
  <button class="btn primary block" data-act="new-settle" style="margin-bottom:12px">+ تسوية جديدة</button>
  <div id="settle-list"></div>
  `;
  drawCarriers(el);
  drawSettlements(el);
  drawBatches(el);
  el.querySelector('[data-act="add-carrier"]').onclick = () => carrierSheet();
  el.querySelector('[data-act="new-batch"]').onclick = () => batchSheet();
  el.querySelector('[data-act="new-settle"]').onclick = () => settlementSheet();
};

function drawCarriers(el) {
  const box = $('#carriers', el);
  if (!S.carriers.length) { box.innerHTML = '<div class="empty">مفيش شركات شحن. ضيف واحدة عشان تقدر تعمل أوردرات.</div>'; return; }
  box.innerHTML = S.carriers.map(c => `
    <div class="item" data-carrier="${c.$id}" style="cursor:pointer">
      <div class="thumb">⛟</div>
      <div class="grow">
        <div class="t">${esc(c.name)} ${c.active === false ? '<span class="chip">موقوفة</span>' : ''}</div>
        <div class="s">${esc(c.phone || '')}${c.default_ship_cost ? ' · شحن افتراضي ' + money(c.default_ship_cost) : ''}</div>
      </div>
    </div>`).join('');
  $$('[data-carrier]', box).forEach(n2 => n2.onclick = () => carrierSheet(S.carriers.find(c => c.$id === n2.dataset.carrier)));
}

function carrierSheet(c) {
  const isNew = !c; c = c || {};
  openSheet(isNew ? 'شركة شحن جديدة' : 'تعديل شركة الشحن', `
    <label class="field"><span>الاسم</span><input id="f-name" value="${esc(c.name || '')}" placeholder="اسم الشركة"></label>
    <div class="grid2">
      <label class="field"><span>تليفون</span><input id="f-phone" type="tel" inputmode="tel" value="${esc(c.phone || '')}"></label>
      <label class="field"><span>تكلفة شحن افتراضية</span><input id="f-cost" type="number" inputmode="decimal" value="${c.default_ship_cost != null ? c.default_ship_cost : ''}"></label>
    </div>
    <label class="field"><span>ملاحظات</span><textarea id="f-notes">${esc(c.notes || '')}</textarea></label>
    <label class="check-row"><input type="checkbox" id="f-active" ${c.active === false ? '' : 'checked'}><label for="f-active">شغالة</label></label>
    <div class="actions">
      <button class="btn primary grow" id="save">حفظ</button>
      ${isNew ? '' : '<button class="btn danger" id="del">حذف</button>'}
    </div>
  `, (body) => {
    body.querySelector('#save').onclick = async () => {
      const data = {
        name: $('#f-name', body).value.trim(),
        phone: $('#f-phone', body).value.trim(),
        default_ship_cost: n($('#f-cost', body).value),
        notes: $('#f-notes', body).value.trim(),
        active: $('#f-active', body).checked
      };
      if (!data.name) return toast('اكتب اسم الشركة', true);
      busy(true);
      try { await saveRow('carriers', c.$id, data); await loadAll(); closeSheet(); route(); toast('تم الحفظ'); }
      catch (e) { toast('فشل الحفظ', true); } finally { busy(false); }
    };
    if (!isNew) body.querySelector('#del').onclick = async () => {
      if (!confirm('حذف شركة الشحن؟')) return;
      busy(true);
      try { await delRow('carriers', c.$id); await loadAll(); closeSheet(); route(); toast('تم الحذف'); }
      catch (e) { toast('فشل الحذف', true); } finally { busy(false); }
    };
  });
}

/* ---------- الإرساليات ---------- */
function drawBatches(el) {
  const box = $('#batches', el);
  if (!box) return;
  if (!S.batches.length) { box.innerHTML = '<div class="empty">مفيش إرساليات. اعمل إرسالية لما تبعت قطع لشركة الشحن من غير عميل.</div>'; return; }
  const list = [...S.batches].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  box.innerHTML = list.map(b => {
    const st = batchStats(b);
    return `<div class="item" data-batch="${b.$id}" style="cursor:pointer">
      <div class="thumb">${st.remaining}</div>
      <div class="grow">
        <div class="t">${esc(productLabel(productById(b.product_id)))}</div>
        <div class="s">${b.qty} قطعة · ${money(b.unit_price)} للقطعة · ${esc(carrierName(b.carrier_id))}</div>
        <div class="row wrap" style="gap:5px;margin-top:5px">
          <span class="chip dispatched">مع الشحن ${st.remaining}</span>
          <span class="chip delivered">متباع ${st.sold}</span>
          ${st.returned ? `<span class="chip returned">رجع ${st.returned}${st.transit ? ` (${st.transit} في الطريق)` : ''}</span>` : ''}
          <span class="chip">${dstr(b.dispatch_date)}${b.date_estimated ? ' (تقديري)' : ''}</span>
        </div>
      </div>
    </div>`;
  }).join('');
  $$('[data-batch]', box).forEach(node => node.onclick = () => batchDetail(S.batches.find(b => b.$id === node.dataset.batch)));
}

function batchSheet() {
  const opts = S.products.map(p => `<option value="${p.$id}">${esc(productLabel(p))}</option>`).join('');
  const cops = S.carriers.filter(c => c.active !== false).map(c => `<option value="${c.$id}">${esc(c.name)}</option>`).join('');
  openSheet('إرسالية جديدة', `
    <p class="small muted">بتنقل قطع من المخزن لشركة الشحن من غير عميل. لما القطعة تتباع بتحط اسم العميل وتتسجل البيعة.</p>
    <label class="field"><span>المنتج</span><select id="b-prod">${opts || '<option value="">مفيش منتجات</option>'}</select></label>
    <div class="grid2">
      <label class="field"><span>عدد القطع</span><input id="b-qty" type="number" inputmode="numeric" min="1" value="1"></label>
      <label class="field"><span>سعر القطعة</span><input id="b-price" type="number" inputmode="decimal" value=""></label>
    </div>
    <div class="grid2">
      <label class="field"><span>شركة الشحن</span><select id="b-carrier"><option value="">بدون تحديد</option>${cops}</select></label>
      <label class="field"><span>تاريخ الخروج</span><input id="b-date" type="date" value="${todayISO()}"></label>
    </div>
    <label class="field"><span>ملاحظة</span><input id="b-note" placeholder="اختياري"></label>
    <div class="actions"><button class="btn primary block" id="save">حفظ الإرسالية</button></div>
  `, (body) => {
    const prod = $('#b-prod', body);
    const setPrice = () => { const p = productById(prod.value); if (p && n(p.default_price)) $('#b-price', body).value = n(p.default_price); };
    prod.addEventListener('change', setPrice); setPrice();
    body.querySelector('#save').onclick = async () => {
      const qty = n($('#b-qty', body).value);
      if (!prod.value) return toast('اختار منتج', true);
      if (qty <= 0) return toast('العدد لازم يكون أكبر من صفر', true);
      busy(true);
      try {
        await saveRow('batches', null, {
          product_id: prod.value, qty, unit_price: n($('#b-price', body).value),
          carrier_id: $('#b-carrier', body).value, dispatch_date: $('#b-date', body).value || todayISO(),
          note: $('#b-note', body).value.trim(), created_at: new Date().toISOString()
        });
        await loadAll(); closeSheet(); route(); toast('تم تسجيل الإرسالية');
      } catch (e) { toast('فشل الحفظ', true); } finally { busy(false); }
    };
  });
}

function batchDetail(b) {
  if (!b) return;
  const st = batchStats(b);
  const rows = st.orders.sort((a, c) => n(c.order_no) - n(a.order_no));
  openSheet('إرسالية · ' + productLabel(productById(b.product_id)), `
    <div class="card tight" style="margin-bottom:10px">
      <div class="row between"><span class="muted small">العدد</span><span class="bold num">${b.qty} قطعة</span></div>
      <div class="row between"><span class="muted small">سعر القطعة</span><span class="bold num">${money(b.unit_price)}</span></div>
      <div class="row between"><span class="muted small">شركة الشحن</span><span class="bold">${esc(carrierName(b.carrier_id))}</span></div>
      <div class="row between"><span class="muted small">التاريخ</span><span class="small">${dstr(b.dispatch_date)}${b.date_estimated ? ' · تقديري (تقدر تعدله من الأوردر)' : ''}</span></div>
      <div class="divider"></div>
      <div class="row between"><span class="chip dispatched">مع الشحن ${st.remaining}</span><span class="chip delivered">متباع ${st.sold}</span>${st.returned ? `<span class="chip returned">رجع ${st.returned}</span>` : ''}</div>
    </div>
    ${st.remaining > 0 ? `<div class="grid2"><button class="btn lime block" id="deliver">تسليم قطعة لعميل</button><button class="btn danger block" id="return">رجوع للمخزن</button></div>` : '<p class="small muted">الإرسالية خلصت.</p>'}
    ${rows.length ? `<div class="sec-title">الحركات</div>` + rows.map(o => `<div class="item" data-order="${o.$id}" style="cursor:pointer"><div class="thumb">#${o.order_no}</div><div class="grow"><div class="t">${esc(o.customer_name || 'بدون اسم')} <span class="chip ${o.status}">${STATUS[o.status]}</span></div><div class="s">${money(orderTotal(o))} · ${dstr(o.delivered_date || o.returned_date)}</div></div></div>`).join('') : ''}
    <div class="actions"><button class="btn danger" id="delbatch">حذف الإرسالية</button></div>
  `, (body) => {
    const d = body.querySelector('#deliver');
    if (d) d.onclick = () => deliverFromBatch(b);
    const r = body.querySelector('#return');
    if (r) r.onclick = () => returnFromBatch(b);
    body.querySelector('#delbatch').onclick = async () => {
      if (st.orders.length) return toast('فيها حركات — امسح الحركات الأول', true);
      if (!confirm('حذف الإرسالية؟ القطع هترجع للمخزن.')) return;
      busy(true);
      try { await delRow('batches', b.$id); await loadAll(); closeSheet(); route(); toast('تم الحذف'); }
      catch (e) { toast('فشل الحذف', true); } finally { busy(false); }
    };
    $$('[data-order]', body).forEach(node => node.onclick = () => { closeSheet(); go('#/orders/' + node.dataset.order); });
  });
}

function deliverFromBatch(b) {
  openSheet('تسليم قطعة · ' + productLabel(productById(b.product_id)), `
    <label class="field"><span>اسم العميل</span><input id="d-name" placeholder="اسم العميل"></label>
    <div class="grid2">
      <label class="field"><span>التليفون</span><input id="d-phone" type="tel" inputmode="tel"></label>
      <label class="field"><span>رقم الشحنة</span><input id="d-ship" inputmode="numeric" placeholder="من الشركة"></label>
    </div>
    <label class="field"><span>العنوان</span><input id="d-addr"></label>
    <div class="grid2">
      <label class="field"><span>السعر المتفق</span><input id="d-price" type="number" inputmode="decimal" value="${n(b.unit_price)}"></label>
      <label class="field"><span>تاريخ التسليم</span><input id="d-date" type="date" value="${todayISO()}"></label>
    </div>
    <div class="actions"><button class="btn primary block" id="ok">تسجيل البيعة</button></div>
  `, (body) => {
    body.querySelector('#ok').onclick = async () => {
      const price = n($('#d-price', body).value);
      busy(true);
      try {
        const o = await saveRow('orders', null, {
          order_no: S.orders.reduce((m, x) => Math.max(m, n(x.order_no)), 0) + 1,
          carrier_id: b.carrier_id || '', batch_id: b.$id,
          customer_name: $('#d-name', body).value.trim(), customer_phone: $('#d-phone', body).value.trim(),
          customer_address: $('#d-addr', body).value.trim(), shipment_no: $('#d-ship', body).value.trim(),
          status: 'delivered', dispatch_date: b.dispatch_date || todayISO(),
          delivered_date: $('#d-date', body).value || todayISO(), returned_date: '',
          ship_out_cost: 0, ship_return_cost: 0, notes: '', total: price, created_at: new Date().toISOString()
        });
        await saveRow('order_lines', null, { order_id: o.$id, product_id: b.product_id, product_label: productLabel(productById(b.product_id)), qty: 1, unit_price: price });
        await loadAll(); closeSheet(); route(); toast('تم تسجيل البيعة #' + o.order_no);
      } catch (e) { toast('فشل الحفظ', true); } finally { busy(false); }
    };
  });
}

function returnFromBatch(b) {
  openSheet('رجوع قطعة للمخزن', `
    <p class="small muted">القطعة بترجع للمخزن من الإرسالية.</p>
    <div class="grid2">
      <label class="field"><span>تاريخ الرجوع</span><input id="r-date" type="date" value="${todayISO()}"></label>
      <label class="field"><span>اسم العميل (اختياري)</span><input id="r-name"></label>
    </div>
    <label class="check-row"><input type="checkbox" id="r-recv" checked><label for="r-recv">وصلت المخزن خلاص</label></label>
    <div class="actions"><button class="btn primary block" id="ok">تأكيد الرجوع</button></div>
  `, (body) => {
    body.querySelector('#ok').onclick = async () => {
      busy(true);
      try {
        const o = await saveRow('orders', null, {
          order_no: S.orders.reduce((m, x) => Math.max(m, n(x.order_no)), 0) + 1,
          carrier_id: b.carrier_id || '', batch_id: b.$id,
          customer_name: $('#r-name', body).value.trim(), customer_phone: '', customer_address: '', shipment_no: '',
          status: 'returned', dispatch_date: b.dispatch_date || todayISO(),
          delivered_date: '', returned_date: $('#r-date', body).value || todayISO(),
          ship_out_cost: 0, ship_return_cost: 0, notes: 'رجوع من إرسالية', total: n(b.unit_price),
          return_state: $('#r-recv', body).checked ? 'received' : 'transit', created_at: new Date().toISOString()
        });
        await saveRow('order_lines', null, { order_id: o.$id, product_id: b.product_id, product_label: productLabel(productById(b.product_id)), qty: 1, unit_price: n(b.unit_price) });
        await loadAll(); closeSheet(); route(); toast('رجعت للمخزن');
      } catch (e) { toast('فشل الحفظ', true); } finally { busy(false); }
    };
  });
}

/* ---------- حساب التسوية ---------- */
function settleCalc(s) {
  if (!s) return { orders: [], gross: 0, fees: 0, expected: 0 };
  const orders = S.orders.filter(o => o.settlement_id === s.$id);
  const gross = orders.reduce((a, o) => a + n(o.total || orderTotal(o)), 0);
  const fees = n(s.fees);
  return { orders, gross, fees, expected: gross - fees };
}

function carrierMoney(carrierId) {
  const all = S.orders.filter(o => o.carrier_id === carrierId && !!o.delivered_date);
  const settled = all.filter(o => !!o.settlement_id);
  const open = all.filter(o => !o.settlement_id);
  return {
    deliveredCount: all.length,
    gross: all.reduce((a, o) => a + n(o.total || orderTotal(o)), 0),
    settledCount: settled.length,
    settledValue: settled.reduce((a, o) => a + n(o.total || orderTotal(o)), 0),
    openCount: open.length,
    openValue: open.reduce((a, o) => a + n(o.total || orderTotal(o)), 0)
  };
}

function drawSettlements(el) {
  const sum = $('#settle-summary', el);
  const list = $('#settle-list', el);
  const monthStart = todayISO().slice(0, 8) + '01';
  if (!S.carriers.length) { sum.innerHTML = ''; list.innerHTML = '<div class="empty">مفيش شركات شحن</div>'; return; }
  sum.innerHTML = S.carriers.map(c => {
    const m = carrierMoney(c.$id);
    const withCarrier = S.batches.filter(b => b.carrier_id === c.$id).reduce((a, b) => a + batchStats(b).remaining, 0);
    return `<div class="card tight">
      <div class="row between"><span class="bold">${esc(c.name)}</span><span class="tiny muted">الإجمالي</span></div>
      <div class="row between small" style="margin-top:4px"><span class="muted">مع الشحن (لسه مش متباع)</span><span class="num bold">${withCarrier}</span></div>
      <div class="row between small"><span class="muted">أوردرات متسلّمة</span><span class="num">${m.deliveredCount} · ${money(m.gross)}</span></div>
      <div class="row between small"><span class="muted">اتسوّى واستلمت</span><span class="num">${m.settledCount} · ${money(m.settledValue)}</span></div>
      <div class="divider"></div>
      <div class="row between"><span class="bold">مستحق ليك</span><span class="bold num">${money(m.openValue)}</span></div>
    </div>`;
  }).join('');

  if (!S.settlements.length) { list.innerHTML = '<div class="empty">مفيش تسويات مسجلة</div>'; return; }
  list.innerHTML = [...S.settlements].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')).map(s2 => {
    const r = settleCalc(s2);
    const diff = n(s2.amount_received) - r.expected;
    return `<div class="item" data-settle="${s2.$id}" style="cursor:pointer">
      <div class="thumb">${Math.abs(diff) < 0.01 ? '✓' : (diff > 0 ? '↑' : '↓')}</div>
      <div class="grow">
        <div class="t">${esc(carrierName(s2.carrier_id))} · ${r.orders.length} قطعة</div>
        <div class="s">${dstr(s2.period_from)} ← ${dstr(s2.period_to)}</div>
        <div class="tiny" style="color:${Math.abs(diff) < 0.01 ? 'var(--ok)' : (diff > 0 ? 'var(--ok)' : 'var(--danger)')}">
          المفروض ${money(r.expected)} · وصل ${money(s2.amount_received)} · فرق ${money(diff)}
        </div>
      </div>
    </div>`;
  }).join('');
  $$('[data-settle]', list).forEach(node => node.onclick = () => settlementSheet(S.settlements.find(s => s.$id === node.dataset.settle)));
}

function settlementSheet(s) {
  const isNew = !s; s = s || {};
  const monthStart = todayISO().slice(0, 8) + '01';
  const from = s.period_from || monthStart, to = s.period_to || todayISO();
  openSheet(isNew ? 'تسوية جديدة' : 'تعديل التسوية', `
    <label class="field"><span>شركة الشحن</span><select id="f-carrier">
      ${S.carriers.map(c => `<option value="${c.$id}" ${c.$id === s.carrier_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
    </select></label>
    <div class="grid2">
      <label class="field"><span>من تاريخ</span><input id="f-from" type="date" value="${from}"></label>
      <label class="field"><span>إلى تاريخ</span><input id="f-to" type="date" value="${to}"></label>
    </div>
    <div class="card tight" id="calc"></div>
    <div class="grid2">
      <label class="field"><span>خصم شحن مرتجعات</span><input id="f-fees" type="number" inputmode="decimal" value="${s.fees != null ? s.fees : 0}"></label>
      <label class="field"><span>المبلغ اللي وصل فعلاً</span><input id="f-amount" type="number" inputmode="decimal" value="${s.amount_received != null ? s.amount_received : ''}"></label>
    </div>
    <label class="field"><span>ملاحظة</span><input id="f-note" value="${esc(s.note || '')}"></label>
    <div class="actions">
      <button class="btn primary grow" id="save">${isNew ? 'تسجيل التسوية' : 'حفظ'}</button>
      ${isNew ? '' : '<button class="btn danger" id="del">حذف</button>'}
    </div>
  `, (body) => {
    let picked = [];
    const calc = () => {
      const carrier = $('#f-carrier', body).value;
      const f = $('#f-from', body).value, t2 = $('#f-to', body).value;
      if (isNew) {
        picked = S.orders.filter(o => o.carrier_id === carrier && !!o.delivered_date && !o.settlement_id && o.delivered_date >= f && o.delivered_date <= t2);
      } else {
        picked = S.orders.filter(o => o.settlement_id === s.$id);
      }
      const gross = picked.reduce((a, o) => a + n(o.total || orderTotal(o)), 0);
      const fees = n($('#f-fees', body).value);
      const expected = gross - fees;
      const rec = $('#f-amount', body).value;
      const diff = rec === '' ? null : n(rec) - expected;
      $('#calc', body).innerHTML = `
        <div class="row between small"><span class="muted">قطع متسلّمة في الفترة (${picked.length})</span><span class="num">${money(gross)}</span></div>
        <div class="row between small"><span class="muted">خصم شحن مرتجعات</span><span class="num">− ${money(fees)}</span></div>
        <div class="divider"></div>
        <div class="row between"><span class="bold">المفروض يوصلك</span><span class="bold num">${money(expected)}</span></div>
        ${diff !== null ? `<div class="row between"><span class="bold">الفرق</span><span class="bold num" style="color:${Math.abs(diff) < 0.01 ? 'var(--ok)' : (diff > 0 ? 'var(--ok)' : 'var(--danger)')}">${money(diff)}</span></div>` : ''}`;
    };
    ['#f-carrier', '#f-from', '#f-to', '#f-fees', '#f-amount'].forEach(sel => $(sel, body).addEventListener('change', calc));
    $('#f-amount', body).addEventListener('input', calc);
    $('#f-fees', body).addEventListener('input', calc);
    calc();
    body.querySelector('#save').onclick = async () => {
      const data = {
        carrier_id: $('#f-carrier', body).value,
        period_from: $('#f-from', body).value, period_to: $('#f-to', body).value,
        amount_received: n($('#f-amount', body).value),
        fees: n($('#f-fees', body).value),
        note: $('#f-note', body).value.trim(),
        created_at: s.created_at || new Date().toISOString()
      };
      if (!data.carrier_id) return toast('اختار شركة', true);
      busy(true);
      try {
        const row = await saveRow('settlements', s.$id, data);
        const sid = s.$id || row.$id;
        for (const o of picked) { if (o.settlement_id !== sid) await saveRow('orders', o.$id, { settlement_id: sid }); }
        await loadAll(); closeSheet(); route(); toast('تم حفظ التسوية');
      } catch (e) { console.error(e); toast('فشل الحفظ', true); } finally { busy(false); }
    };
    if (!isNew) body.querySelector('#del').onclick = async () => {
      if (!confirm('حذف التسوية؟ القطع هترجع مستحقة تاني.')) return;
      busy(true);
      try {
        for (const o of S.orders.filter(o => o.settlement_id === s.$id)) await saveRow('orders', o.$id, { settlement_id: '' });
        await delRow('settlements', s.$id); await loadAll(); closeSheet(); route(); toast('تم الحذف');
      } catch (e) { toast('فشل الحذف', true); } finally { busy(false); }
    };
  });
}

/* ---------- الإعدادات ---------- */
ROUTES.settings = (el) => {
  const st = S.settings || {};
  el.innerHTML = `
  <div class="card">
    <label class="field"><span>اسم البراند</span><input id="s-brand" value="${esc(st.brand_name || '')}"></label>
    <div class="grid2">
      <label class="field"><span>العملة</span><input id="s-cur" value="${esc(st.currency || 'ج.م')}"></label>
      <label class="field"><span>اسم صاحب البراند</span><input id="s-owner" value="${esc(st.owner_name || '')}"></label>
    </div>
    <label class="field"><span>عنوان التقرير</span><input id="s-title" value="${esc(st.report_title || '')}"></label>
    <button class="btn primary block" id="save">حفظ الإعدادات</button>
  </div>
  <div class="card">
    <div class="bold" style="margin-bottom:6px">المساعد</div>
    <p class="small muted">المساعد بيقرا الكلام وصور ورقة المخزن، ويقترح العملية، ومش بيسجل حاجة غير لما تأكد. بيشتغل من خلال دالة على السيرفر، فمفيش مفتاح جوه التطبيق. الصور بتتبعت لجوجل عشان تتقرأ.</p>
  </div>
  <div class="card">
    <div class="bold" style="margin-bottom:6px">بيانات العرض</div>
    <p class="small muted">في بيانات تجريبية (شركة شحن ومنتج وأوردر) عشان تشوف النظام شغال. لما تبدأ ببياناتك الحقيقية امسحها من هنا — بتمسح بيانات العرض بس ومش بتلمس أي حاجة انت دخلتها.</p>
    <button class="btn danger block" id="clear-demo">مسح بيانات العرض</button>
  </div>
  <div class="card">
    <div class="bold" style="margin-bottom:6px">نسخة احتياطية</div>
    <p class="small muted">نزّل كل بياناتك في ملف، واحتفظ بيه عندك.</p>
    <button class="btn block" id="backup">تنزيل نسخة (JSON)</button>
  </div>
  <div class="card">
    <div class="bold" style="margin-bottom:6px">الحساب</div>
    <div class="small muted">${esc(S.user?.email || '')}</div>
    <div class="actions"><button class="btn danger block" id="logout">تسجيل خروج</button></div>
  </div>
  `;
  el.querySelector('#save').onclick = async () => {
    busy(true);
    try {
      const data = {
        brand_name: $('#s-brand', el).value.trim(), currency: $('#s-cur', el).value.trim(),
        owner_name: $('#s-owner', el).value.trim(), report_title: $('#s-title', el).value.trim(),
        demo_json: (S.settings && S.settings.demo_json) || ''
      };
      await tables.upsertRow(CFG.db, 'settings', 'main', data).catch(async () => {
        await tables.createRow(CFG.db, 'settings', 'main', data);
      });
      await loadAll(); toast('تم الحفظ'); route();
    } catch (e) { console.error(e); toast('فشل الحفظ', true); } finally { busy(false); }
  };
  el.querySelector('#clear-demo').onclick = async () => {
    let ids = {};
    try { ids = JSON.parse((S.settings && S.settings.demo_json) || '{}'); } catch (e) { ids = {}; }
    const order = [['order_lines', ids.order_lines], ['orders', ids.orders], ['batches', ids.batches], ['stock_ins', ids.stock_ins], ['adjustments', ids.adjustments], ['settlements', ids.settlements], ['products', ids.products], ['carriers', ids.carriers]];
    const total = order.reduce((a, [, list]) => a + ((list || []).length), 0);
    if (!total) return toast('مفيش بيانات عرض', true);
    if (!confirm('مسح بيانات العرض؟ (' + total + ' سجل)')) return;
    busy(true);
    try {
      for (const [table, list] of order) for (const id of (list || [])) { try { await delRow(table, id); } catch (e) {} }
      await tables.upsertRow(CFG.db, 'settings', 'main', { demo_json: '' }).catch(async () => {});
      await loadAll(); toast('تم مسح بيانات العرض'); route();
    } catch (e) { toast('فشل المسح', true); } finally { busy(false); }
  };

  el.querySelector('#backup').onclick = () => {
    const dump = { exported_at: new Date().toISOString(), products: S.products, stock_ins: S.stock, adjustments: S.adj, carriers: S.carriers, orders: S.orders, order_lines: S.lines, settlements: S.settlements, settings: S.settings };
    const blob = new Blob([JSON.stringify(dump, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'brand-books-' + todayISO() + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    toast('تم تنزيل النسخة');
  };
  el.querySelector('#logout').onclick = async () => {
    busy(true);
    try { await account.deleteSession('current'); S.loaded = false; showAuth(); }
    catch (e) { toast('فشل', true); } finally { busy(false); }
  };
};
