/* ===== دفتر البراند — النواة ===== */
const CFG = {
  endpoint: 'https://fra.cloud.appwrite.io/v1',
  project: '6b2d45a1000af1afec23',
  db: 'books'
};
const client = new Appwrite.Client().setEndpoint(CFG.endpoint).setProject(CFG.project);
const account = new Appwrite.Account(client);
const tables = new Appwrite.TablesDB(client);
const functions = new Appwrite.Functions(client);
const Q = Appwrite.Query;

const S = {
  user: null,
  products: [], stock: [], adj: [], carriers: [], orders: [], lines: [], settlements: [], batches: [],
  settings: null, route: 'home', param: null, loaded: false
};

/* ---------- helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = (v) => Number(v || 0);
const money = (v) => {
  const x = Math.round(n(v) * 100) / 100;
  const s = (Number.isInteger(x) ? x : x.toFixed(2)).toString();
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' ' + (S.settings?.currency || 'ج.م');
};
const num = (v) => (Math.round(n(v) * 100) / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const isoOf = (d) => { const p = (x) => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
const todayISO = () => isoOf(new Date());
const dstr = (iso) => { if (!iso) return '—'; const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : '')); return isNaN(d) ? iso : d.toLocaleDateString('ar-EG', { day: '2-digit', month: '2-digit', year: 'numeric' }); };
const uid = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const orderTotal = (o) => S.lines.filter(l => l.order_id === o.$id).reduce((a, l) => a + n(l.qty) * n(l.unit_price), 0);
const orderLines = (id) => S.lines.filter(l => l.order_id === id);
const carrierName = (id) => (S.carriers.find(c => c.$id === id) || {}).name || '—';
const productById = (id) => S.products.find(p => p.$id === id);
const productLabel = (p) => p ? [p.code, p.name, p.color, p.size].filter(Boolean).join(' — ') : 'منتج محذوف';
const STATUS = { dispatched: 'مع الشحن', delivered: 'متباع', returned: 'مرتجع', cancelled: 'ملغي' };

function toast(msg, isErr) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast' + (isErr ? ' err' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), 2600);
}
function busy(on) { $('#loading').classList.toggle('hidden', !on); }

/* ---------- api ---------- */
async function listAll(table) {
  const out = [];
  let cursor = null;
  for (let i = 0; i < 30; i++) {
    const qs = [Q.limit(500), Q.orderAsc('$createdAt')];
    if (cursor) qs.push(Q.cursorAfter(cursor));
    const res = await tables.listRows(CFG.db, table, qs);
    out.push(...res.rows);
    if (res.rows.length < 500) break;
    cursor = res.rows[res.rows.length - 1].$id;
  }
  return out;
}

async function loadAll() {
  const [products, stock, adj, carriers, orders, lines, settlements, batches] = await Promise.all([
    listAll('products'), listAll('stock_ins'), listAll('adjustments'),
    listAll('carriers'), listAll('orders'), listAll('order_lines'), listAll('settlements'), listAll('batches')
  ]);
  Object.assign(S, { products, stock, adj, carriers, orders, lines, settlements, batches });
  let settings = null;
  try { settings = await tables.getRow(CFG.db, 'settings', 'main'); } catch (e) { settings = null; }
  S.settings = settings || { brand_name: 'Top Zero', currency: 'ج.م', report_title: 'تقرير البراند' };
  S.loaded = true;
}

async function saveRow(table, id, data) {
  const clean = { ...data };
  Object.keys(clean).forEach(k => { if (k.startsWith('$')) delete clean[k]; });
  if (id) return tables.updateRow(CFG.db, table, id, clean);
  return tables.createRow(CFG.db, table, uid(), clean);
}
async function delRow(table, id) { return tables.deleteRow(CFG.db, table, id); }

/* ---------- auth ---------- */
async function boot() {
  try {
    S.user = await account.get();
    await start();
  } catch (e) {
    showAuth();
  }
}
function showAuth() {
  $('#auth-screen').classList.remove('hidden');
  $('#app').classList.add('hidden');
  const em = localStorage.getItem('bb_email');
  if (em) $('#login-email').value = em;
}
async function doLogin(ev) {
  ev.preventDefault();
  const btn = $('#login-btn'), err = $('#login-error');
  err.classList.add('hidden');
  btn.disabled = true; btn.textContent = 'جاري الدخول…';
  try {
    await account.createEmailPasswordSession($('#login-email').value.trim(), $('#login-password').value);
    localStorage.setItem('bb_email', $('#login-email').value.trim());
    S.user = await account.get();
    await start();
  } catch (e) {
    err.textContent = 'البريد أو كلمة السر غير صحيحة';
    err.classList.remove('hidden');
  } finally {
    btn.disabled = false; btn.textContent = 'دخول';
  }
}
async function start() {
  $('#auth-screen').classList.add('hidden');
  $('#app').classList.remove('hidden');
  busy(true);
  try {
    await loadAll();
    route();
  } catch (e) {
    console.error(e);
    toast('مشكلة في تحميل البيانات', true);
  } finally { busy(false); }
}

/* ---------- router ---------- */
const ROUTES = {};
function go(hash) { location.hash = hash; }
function route() {
  const h = (location.hash || '#/home').replace(/^#\/?/, '');
  const parts = h.split('/');
  const name = parts[0];
  S.route = name || 'home'; S.param = parts.slice(1).join('/') || null;
  $$('#tabbar a').forEach(a => a.classList.toggle('active',
    a.dataset.tab === S.route || (a.dataset.tab === 'shipping' && ['carriers', 'settlements'].includes(S.route))));
  const fn = ROUTES[S.route] || ROUTES.home;
  $('#view').innerHTML = '';
  fn($('#view'), S.param);
  window.scrollTo({ top: 0 });
}
window.addEventListener('hashchange', () => { if (S.loaded) route(); });

/* ---------- sheet ---------- */
function openSheet(title, bodyHTML, onMount) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="sheet-backdrop" data-close="1"><div class="sheet">
    <div class="sheet-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close="1">✕</button></div>
    <div id="sheet-body">${bodyHTML}</div></div></div>`;
  root.querySelector('.sheet-backdrop').addEventListener('click', (e) => {
    if (e.target.dataset.close) closeSheet();
  });
  if (onMount) onMount($('#sheet-body'));
}
function closeSheet() { $('#sheet-root').innerHTML = ''; }


/* ---------- حساب الفلوس ---------- */
function moneyStats(list) {
  const delivered = list.filter(o => !!o.delivered_date);
  const returned = list.filter(o => o.status === 'returned');
  const gross = delivered.reduce((a, o) => a + n(o.total || orderTotal(o)), 0);
  const returnsValue = returned.reduce((a, o) => a + n(o.total || orderTotal(o)), 0);
  const retShip = returned.reduce((a, o) => a + n(o.ship_return_cost), 0);
  const net = gross - returnsValue;
  return { delivered, returned, gross, returnsValue, retShip, net, expected: net - retShip };
}

/* ---------- computed stock ---------- */
function stockMap() {
  const m = {};
  const get = (id) => (m[id] = m[id] || { in: 0, adj: 0, dispatched: 0, sold: 0, returned: 0, transit: 0, batchQty: 0, warehouse: 0, carrier: 0, bSold: 0, bReturned: 0 });
  S.stock.forEach(r => { get(r.product_id).in += n(r.qty); });
  S.adj.forEach(r => { get(r.product_id).adj += n(r.qty); });
  S.batches.forEach(b => { get(b.product_id).batchQty += n(b.qty); });
  Object.values(m).forEach(g => { g.warehouse = g.in + g.adj - g.batchQty; });
  S.lines.forEach(l => {
    const o = S.orders.find(x => x.$id === l.order_id);
    if (!o) return;
    const g = get(l.product_id), q = n(l.qty);
    if (o.status === 'dispatched') {
      // القطعة اللي جوه إرسالية محسوبة أصلاً في عدد الإرسالية
      if (!o.batch_id) { g.dispatched += q; g.warehouse -= q; }
    } else if (o.status === 'delivered') {
      g.sold += q;
      if (o.batch_id) g.bSold += q; else g.warehouse -= q;
    } else if (o.status === 'returned') {
      g.returned += q;
      if (o.batch_id) g.bReturned += q;
      if ((o.return_state || '') === 'received') g.warehouse += q;
      else g.transit += q;
    }
  });
  Object.values(m).forEach(g => {
    g.carrier = g.dispatched + Math.max(0, g.batchQty - g.bSold - g.bReturned);
  });
  return m;
}

/* ---------- إرساليات ---------- */
function batchStats(b) {
  const rows = S.orders.filter(o => o.batch_id === b.$id);
  const sold = rows.filter(o => o.status === 'delivered').reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  const returned = rows.filter(o => o.status === 'returned').reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  const transit = rows.filter(o => o.status === 'returned' && (o.return_state || '') !== 'received').reduce((a, o) => a + orderLines(o.$id).reduce((x, l) => x + n(l.qty), 0), 0);
  return { sold, returned, transit, remaining: Math.max(0, n(b.qty) - sold - returned), orders: rows };
}

/* ---------- boot ---------- */
document.addEventListener('DOMContentLoaded', () => {
  $('#login-form').addEventListener('submit', doLogin);
  $('#refresh-btn').addEventListener('click', async () => {
    busy(true);
    try { await loadAll(); route(); toast('تم التحديث'); } catch (e) { toast('فشل التحديث', true); } finally { busy(false); }
  });
  boot();
});
