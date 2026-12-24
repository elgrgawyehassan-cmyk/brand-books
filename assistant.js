/* ===== المساعد: يفهم الكلام والصور، يقترح، والباب يكتب بعد التأكيد ===== */

const AS = { log: [], busy: false, pending: null };

/* السعر: كلامه هو الأول، والافتراضي بس لما ميقولش */
function asstDigits(t) {
  return String(t || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
}

/* يستخرج السعر من كلامه: بعد «بـ» أو «بسعر» أو «سعر» أو «جنيه» */
function asstPriceFromText(txt) {
  const t = asstDigits(txt).replace(/[,\u060C]/g, '،');
  const pats = [
    /(?:بـ|ب\s)\s*(\d{2,6}(?:\.\d+)?)/,
    /(?:بسعر|سعر|بس|القطعة\s*ب)\s*(\d{2,6}(?:\.\d+)?)/,
    /(\d{2,6}(?:\.\d+)?)\s*(?:جنيه|جنية|ج\.م|ج\.م\.)/
  ];
  for (const p of pats) {
    const m = t.match(p);
    if (m) { const v = Number(m[1]); if (v > 0) return v; }
  }
  return 0;
}

function asstPrice(a) {
  const stated = n(a.unit_price);
  const def = n((productById(a.product_id) || {}).default_price);
  return stated > 0 ? { price: stated, fromDefault: false } : { price: def, fromDefault: true };
}

function asstContext() {
  const sm = stockMap();
  const out = [];
  out.push('تاريخ النهاردة: ' + todayISO());
  out.push('العملة: ' + (S.settings?.currency || 'ج.م'));
  out.push('المنتجات (استخدم الـ id زي ما هو):');
  S.products.forEach(p => {
    const g = sm[p.$id] || {};
    out.push(`- id=${p.$id} | ${productLabel(p)} | سعر افتراضي ${n(p.default_price)} | مخزن ${g.warehouse || 0} | مع الشحن ${g.carrier || 0} | متباع ${g.sold || 0} | مرتجع ${g.returned || 0}`);
  });
  out.push('شركات الشحن:');
  S.carriers.forEach(c => out.push(`- id=${c.$id} | ${c.name}`));
  out.push('الإرساليات:');
  S.batches.forEach(b => {
    const st = batchStats(b);
    out.push(`- id=${b.$id} | ${productLabel(productById(b.product_id))} | ${b.qty} قطعة | باقي ${st.remaining} | ${carrierName(b.carrier_id)} | ${b.dispatch_date}`);
  });
  out.push('آخر الأوردرات:');
  [...S.orders].sort((a, b) => n(b.order_no) - n(a.order_no)).slice(0, 12).forEach(o => {
    out.push(`- #${o.order_no} | ${STATUS[o.status] || o.status} | ${o.customer_name || 'بدون اسم'} | ${orderTotal(o)} | خروج ${o.dispatch_date || '—'} | تسليم ${o.delivered_date || '—'} | مرتجع ${o.returned_date || '—'}`);
  });
  const t = Object.values(sm).reduce((a, g) => ({ w: a.w + (g.warehouse || 0), c: a.c + (g.carrier || 0), s: a.s + (g.sold || 0), r: a.r + (g.returned || 0) }), { w: 0, c: 0, s: 0, r: 0 });
  out.push(`الإجمالي: مخزن ${t.w} | مع الشحن ${t.c} | متباع ${t.s} | مرتجع ${t.r}`);
  return out.join('\n');
}

const AS_SYSTEM = `انت مساعد دفتر براند ملابس مصري. بترد بالعامية المصرية باختصار وبود.
شغلك: تفهم اللي المستخدم بيقوله (كلام أو صورة ورقة مخزن) وتحوّله لعملية واحدة واضحة، أو تجاوب على سؤاله من بياناته.
مهم جدًا: انت مش بتكتب في الداتابيز. انت بترجّع JSON بس، والتطبيق هو اللي بينفذ بعد ما صاحب البراند يأكد.
ارجّع JSON بالشكل ده بالظبط ومفيش أي كلام حواليه:
{"reply":"رد قصير بالعامية","action":null}
أو لو فيه عملية، الحقول بتكون مسطحة جوه action مش جوه fields:
{"reply":"قول ايه اللي فهمته في سطر","action":{"type":"dispatch_batch","product_id":"...","qty":16,"carrier_id":"...","unit_price":500,"date":"2026-12-25"}}

العمليات المسموحة وكل حقولها:
1) stock_in — بضاعة داخلة المخزن: {"product_id":"...","qty":عدد,"note":"..."}
2) stock_count — جرد: بتخلي رصيد المخزن يساوي العدد اللي عدّه: {"product_id":"...","counted_qty":عدد,"note":"..."}
3) dispatch_batch — إرسالية لشركة شحن: {"product_id":"...","qty":عدد,"carrier_id":"...","unit_price":سعر,"date":"YYYY-MM-DD","note":"..."}
4) sale — بيعة متسلّمة: {"product_id":"...","qty":عدد,"unit_price":سعر,"customer_name":"...","carrier_id":"...","date":"YYYY-MM-DD","from_batch_id":"..."}
5) return_piece — مرتجع وصل المخزن: {"product_id":"...","qty":عدد,"carrier_id":"...","date":"YYYY-MM-DD","ship_return_cost":عدد}
6) cancel_order — إلغاء أوردر: {"order_no":رقم}

قواعد:
- استخدم الـ id بالظبط زي ما هو في السياق. لو مش متأكد من منتج أو شركة شحن، سيب action = null واسأل.
- لو الكلام ناقص رقم أو منتج، اسأل في reply وسيب action = null.
- في الصور: اقرأ الأصناف والأعداد من ورقة المخزن، ولو فيه أصناف مش موجودة في المنتجات قول كده في reply واقترح stock_count بس للأصناف المعروفة.
- السعر: لو المستخدم قال سعر، حطه في unit_price زي ما هو بالظبط. لو مذكرش سعر خالص، حط unit_price = 0 وسيب التطبيق يحط السعر الافتراضي.
- متخترعش أرقام. متعملش أكتر من عملية واحدة في المرة.
- متقولش «تم» ولا «اتسجل» ولا «سجلت» — التنفيذ بيحصل بعد ما يأكد. استخدم صيغة زي «هسجل» أو «جاهز أسجل».
- التاريخ الافتراضي لو مش مذكور: النهاردة.`;

function asstParse(txt) {
  let t = String(txt || '').trim();
  t = t.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(t); } catch (e) {}
  const i = t.indexOf('{'), j = t.lastIndexOf('}');
  if (i >= 0 && j > i) { try { return JSON.parse(t.slice(i, j + 1)); } catch (e) {} }
  return { reply: t || 'مش فاهم قصدك، قولها بطريقة تانية', action: null };
}

async function asstAsk(text, imageDataUrl) {
  const payload = { text: text || '', context: asstContext(), system: AS_SYSTEM, image: null };
  if (imageDataUrl) {
    const m = /^data:([^;]+);base64,(.*)$/.exec(imageDataUrl);
    if (m) payload.image = { mimeType: m[1], data: m[2] };
  }
  let ex;
  try {
    ex = await functions.createExecution('assistant', JSON.stringify(payload), false);
  } catch (e) {
    throw new Error('FUNCTION: ' + (e.message || e));
  }
  let out = {};
  try { out = JSON.parse(ex.responseBody || '{}'); } catch (e) { out = {}; }
  if (out.error) throw new Error(out.error);
  if (!out.reply && !out.action) throw new Error('رد فاضي من المساعد');
  return { reply: out.reply || '', action: out.action || null };
}

/* ---------- تنفيذ العملية بعد التأكيد ---------- */
const AS_ACTIONS = {
  stock_in: {
    title: 'بضاعة داخلة المخزن',
    rows: a => [['المنتج', productLabel(productById(a.product_id))], ['العدد', n(a.qty) + ' قطعة'], ['ملاحظة', a.note || '—']],
    run: async a => {
      await saveRow('stock_ins', null, { product_id: a.product_id, qty: n(a.qty), note: a.note || 'من المساعد', date: a.date || todayISO() });
      return 'اتسجل ' + n(a.qty) + ' قطعة في المخزن';
    }
  },
  stock_count: {
    title: 'جرد المخزن',
    rows: a => {
      const g = stockMap()[a.product_id] || {};
      return [['المنتج', productLabel(productById(a.product_id))], ['العدد اللي عدّه', n(a.counted_qty) + ' قطعة'], ['رصيد الدفتر دلوقتي', (g.warehouse || 0) + ' قطعة'], ['الفرق', (n(a.counted_qty) - (g.warehouse || 0)) + ' قطعة']];
    },
    run: async a => {
      const g = stockMap()[a.product_id] || {};
      const diff = n(a.counted_qty) - (g.warehouse || 0);
      if (!diff) return 'الرصيد مطابق للدفتر، مفيش حاجة تتسجل';
      await saveRow('adjustments', null, { product_id: a.product_id, qty: diff, date: todayISO(), reason: 'جرد ' + todayISO() + (a.note ? ' — ' + a.note : '') });
      return 'اتسجل فرق جرد ' + (diff > 0 ? '+' : '') + diff + ' قطعة';
    }
  },
  dispatch_batch: {
    title: 'إرسالية لشركة الشحن',
    rows: a => { const pr = asstPrice(a); return [['المنتج', productLabel(productById(a.product_id))], ['العدد', n(a.qty) + ' قطعة'], ['شركة الشحن', carrierName(a.carrier_id)], ['سعر القطعة', money(pr.price) + (pr.fromDefault ? ' (افتراضي)' : ' (اللي قلته)')], ['الإجمالي', money(n(a.qty) * pr.price)], ['التاريخ', dstr(a.date || todayISO())]]; },
    run: async a => {
      const pr = asstPrice(a);
      await saveRow('batches', null, {
        product_id: a.product_id, carrier_id: a.carrier_id, qty: n(a.qty), unit_price: pr.price,
        dispatch_date: a.date || todayISO(), date_estimated: false, note: a.note || 'من المساعد', created_at: new Date().toISOString()
      });
      return 'اتسجلت إرسالية ' + n(a.qty) + ' قطعة';
    }
  },
  sale: {
    title: 'بيعة متسلّمة',
    rows: a => { const pr = asstPrice(a); return [['المنتج', productLabel(productById(a.product_id))], ['العدد', n(a.qty) + ' قطعة'], ['سعر القطعة', money(pr.price) + (pr.fromDefault ? ' (افتراضي)' : ' (اللي قلته)')], ['الإجمالي', money(n(a.qty) * pr.price)], ['العميل', a.customer_name || '—'], ['شركة الشحن', a.carrier_id ? carrierName(a.carrier_id) : '—'], ['التاريخ', dstr(a.date || todayISO())]]; },
    run: async a => {
      const pr = asstPrice(a);
      const no = S.orders.reduce((m, x) => Math.max(m, n(x.order_no)), 0) + 1;
      const o = await saveRow('orders', null, {
        order_no: no, carrier_id: a.carrier_id || '', batch_id: a.from_batch_id || '',
        customer_name: a.customer_name || '', customer_phone: '', customer_address: '', shipment_no: '',
        status: 'delivered', dispatch_date: a.date || todayISO(), date_estimated: false,
        delivered_date: a.date || todayISO(), returned_date: '', return_state: '',
        ship_out_cost: 0, ship_return_cost: 0, notes: 'من المساعد', total: n(a.qty) * pr.price,
        created_at: new Date().toISOString()
      });
      await saveRow('order_lines', null, { order_id: o.$id, product_id: a.product_id, product_label: productLabel(productById(a.product_id)), qty: n(a.qty), unit_price: pr.price });
      return 'اتسجلت بيعة #' + no;
    }
  },
  return_piece: {
    title: 'مرتجع وصل المخزن',
    rows: a => [['المنتج', productLabel(productById(a.product_id))], ['العدد', n(a.qty) + ' قطعة'], ['شركة الشحن', a.carrier_id ? carrierName(a.carrier_id) : '—'], ['شحن المرتجع', money(a.ship_return_cost || 0)], ['التاريخ', dstr(a.date || todayISO())]],
    run: async a => {
      const no = S.orders.reduce((m, x) => Math.max(m, n(x.order_no)), 0) + 1;
      const o = await saveRow('orders', null, {
        order_no: no, carrier_id: a.carrier_id || '', batch_id: '', customer_name: '', customer_phone: '', customer_address: '', shipment_no: '',
        status: 'returned', dispatch_date: a.date || todayISO(), date_estimated: false, delivered_date: '',
        returned_date: a.date || todayISO(), return_state: 'received',
        ship_out_cost: 0, ship_return_cost: n(a.ship_return_cost), notes: 'من المساعد',
        total: n(a.qty) * n((productById(a.product_id) || {}).default_price), created_at: new Date().toISOString()
      });
      await saveRow('order_lines', null, { order_id: o.$id, product_id: a.product_id, product_label: productLabel(productById(a.product_id)), qty: n(a.qty), unit_price: n((productById(a.product_id) || {}).default_price) });
      return 'اتسجل مرتجع #' + no;
    }
  },
  cancel_order: {
    title: 'إلغاء أوردر',
    rows: a => {
      const o = S.orders.find(x => n(x.order_no) === n(a.order_no)) || {};
      return [['الأوردر', '#' + n(a.order_no)], ['الحالة دلوقتي', STATUS[o.status] || '—'], ['الإجمالي', money(orderTotal(o))]];
    },
    run: async a => {
      const o = S.orders.find(x => n(x.order_no) === n(a.order_no));
      if (!o) throw new Error('مفيش أوردر بالرقم ده');
      await saveRow('orders', o.$id, { status: 'cancelled' });
      return 'اتلغى الأوردر #' + n(a.order_no);
    }
  }
};

function asstValidate(a) {
  if (!a || !a.type) return 'مفيش عملية';
  const def = AS_ACTIONS[a.type];
  if (!def) return 'عملية مش معروفة: ' + a.type;
  if (['stock_in', 'stock_count', 'dispatch_batch', 'sale', 'return_piece'].includes(a.type)) {
    if (!productById(a.product_id)) return 'المنتج مش موجود في القايمة';
  }
  if (['dispatch_batch', 'sale', 'return_piece'].includes(a.type) && a.carrier_id && !S.carriers.find(c => c.$id === a.carrier_id)) return 'شركة الشحن مش موجودة';
  if (['stock_in', 'dispatch_batch', 'sale', 'return_piece'].includes(a.type) && !(n(a.qty) > 0)) return 'العدد لازم يكون أكبر من صفر';
  if (a.type === 'stock_count' && !(n(a.counted_qty) >= 0)) return 'عدد الجرد ناقص';
  if (a.type === 'cancel_order' && !S.orders.find(x => n(x.order_no) === n(a.order_no))) return 'مفيش أوردر بالرقم ده';
  return '';
}

async function asstApply(msg) {
  const a = msg.action;
  const def = AS_ACTIONS[a.type];
  AS.busy = true; asstRender();
  try {
    const note = await def.run(a);
    msg.status = 'applied'; msg.result = note;
    await loadAll();
    toast(note);
  } catch (e) {
    console.error(e);
    msg.status = 'failed'; msg.result = 'فشل: ' + (e.message || 'خطأ');
    toast('فشل التنفيذ', true);
  } finally { AS.busy = false; asstRender(); }
}

/* ---------- الواجهة ---------- */
function assistantOpen() {
  openSheet('المساعد', `
    <div id="as-log" class="as-log"></div>
    <div class="as-bar">
      <button class="as-icon" id="as-photo" title="صورة">📷</button>
      <input id="as-text" placeholder="اكتب أو ابعت صورة ورقة المخزن…">
      <button class="btn primary sm" id="as-send">إرسال</button>
    </div>
    <input type="file" id="as-file" accept="image/*" capture="environment" hidden>
  `, (body) => {
    const log = body.querySelector('#as-log');
    const input = body.querySelector('#as-text');
    const send = body.querySelector('#as-send');
    const file = body.querySelector('#as-file');
    AS.el = { log, input, send };
    asstRender();
    body.querySelector('#as-photo').onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files && file.files[0];
      file.value = '';
      if (!f) return;
      const img = await asstShrink(f);
      asstPush({ role: 'user', text: '', image: img });
      asstRun('', img);
    };
    send.onclick = () => {
      const t = input.value.trim();
      if (!t) return;
      input.value = '';
      asstPush({ role: 'user', text: t });
      asstRun(t, null);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send.click(); });
  });
}

function asstPush(m) { AS.log.push(m); asstRender(); }

function asstShrink(file) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 1400;
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
    img.src = url;
  });
}

async function asstRun(text, image) {
  if (AS.busy) return;
  AS.busy = true; asstRender();
  try {
    const out = await asstAsk(text, image);
    let a = out.action || null;
    if (a && a.fields && typeof a.fields === 'object') a = Object.assign({}, a, a.fields);
    if (a && ['dispatch_batch', 'sale'].includes(a.type)) {
      const said = asstPriceFromText(text);
      if (said > 0) a.unit_price = said;
    }
    const bad = a ? asstValidate(a) : '';
    asstPush({ role: 'assistant', text: out.reply || '', action: a && !bad ? a : null, warn: bad || '', status: a && !bad ? 'pending' : 'info' });
  } catch (e) {
    const m = String(e.message || e);
    asstPush({ role: 'assistant', text: m === 'NO_KEY' ? 'محتاج مفتاح Gemini من الإعدادات.' : 'حصلت مشكلة في الاتصال: ' + m, status: 'info' });
  } finally { AS.busy = false; asstRender(); }
}

function asstRender() {
  const el = AS.el; if (!el || !el.log) return;
  const esc2 = (s) => esc(String(s == null ? '' : s));
  el.log.innerHTML = AS.log.map((m, i) => {
    if (m.role === 'user') {
      return `<div class="as-msg me">${m.image ? `<img src="${m.image}" class="as-img" alt="">` : ''}${m.text ? `<div>${esc2(m.text)}</div>` : ''}</div>`;
    }
    let card = '';
    if (m.action) {
      const def = AS_ACTIONS[m.action.type];
      const rows = def ? def.rows(m.action) : [];
      card = `<div class="as-card">
        <div class="as-card-h">${esc2(def ? def.title : m.action.type)}</div>
        ${rows.map(([k, v]) => `<div class="row between"><span class="tiny muted">${esc2(k)}</span><span class="small bold">${esc2(v)}</span></div>`).join('')}
        ${m.status === 'pending' ? `<div class="as-card-a"><button class="btn primary sm grow" data-ok="${i}">أيوه سجّلها</button><button class="btn sm grow" data-no="${i}">لأ</button></div>` : ''}
        ${m.status === 'applied' ? `<div class="chip delivered" style="margin-top:8px">اتسجلت ✓ ${esc2(m.result || '')}</div>` : ''}
        ${m.status === 'failed' ? `<div class="chip returned" style="margin-top:8px">${esc2(m.result || 'فشل')}</div>` : ''}
        ${m.status === 'cancelled' ? `<div class="chip" style="margin-top:8px">اتلغت</div>` : ''}
      </div>`;
    }
    return `<div class="as-msg bot">${m.text ? `<div>${esc2(m.text)}</div>` : ''}${m.warn ? `<div class="tiny muted" style="margin-top:4px">${esc2(m.warn)}</div>` : ''}${card}</div>`;
  }).join('') + (AS.busy ? '<div class="as-msg bot muted small">بيفكر…</div>' : '');
  el.log.scrollTop = el.log.scrollHeight;
  el.log.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => asstApply(AS.log[+b.dataset.ok]));
  el.log.querySelectorAll('[data-no]').forEach(b => b.onclick = () => { AS.log[+b.dataset.no].status = 'cancelled'; asstRender(); });
}
