'use strict';
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const money = n => `${Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ${esc(state.settings.currency || 'ج.م')}`;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const id = prefix => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const todayISO = () => new Date().toISOString().slice(0, 10);
  const fmtDate = value => value ? new Date(value).toLocaleString('ar-EG') : '—';
  const state = { page: 'dashboard', data: null, category: 'all', cart: [], cartType: 'takeaway', cartTable: '', discount: 0, search: '' };
  const titles = { dashboard: 'الرئيسية', pos: 'نقطة البيع', kitchen: 'شاشة المطبخ', orders: 'الطلبات والفواتير', tables: 'الطاولات', products: 'المنتجات والمنيو', inventory: 'المخزون', reservations: 'الحجوزات', customers: 'العملاء', reports: 'التقارير', expenses: 'المصروفات', staff: 'الموظفون', settings: 'الإعدادات والنسخ' };
  const page = $('#page');
  const modalRoot = $('#modalRoot');

  async function boot() {
    state.data = await window.sufra.load();
    $('#today').textContent = new Date().toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    $('#nav').addEventListener('click', e => { const btn = e.target.closest('[data-page]'); if (btn) go(btn.dataset.page); });
    $('#quickBackup').addEventListener('click', makeBackup);
    modalRoot.addEventListener('click', e => { if (e.target.matches('[data-close-modal]')) closeModal(); });
    await render();
  }
  async function persist(message = 'تم الحفظ') {
    try { await window.sufra.save(state.data); toast(message); }
    catch (error) { toast('تعذر الحفظ: ' + error.message, true); }
  }
  function go(name) {
    state.page = name; state.search = '';
    $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.page === name));
    $('#pageTitle').textContent = titles[name] || name;
    render();
  }
  function toast(message, error = false) {
    const el = document.createElement('div'); el.className = `toast ${error ? 'error' : ''}`; el.textContent = message;
    $('#toastRoot').appendChild(el); setTimeout(() => el.remove(), 3000);
  }
  function modal(title, body, actions = '') {
    modalRoot.innerHTML = `<div class="modal-backdrop"><div class="modal"><div class="modal-head"><h3>${esc(title)}</h3><button class="close-btn" data-close-modal>×</button></div><div class="modal-body">${body}</div>${actions ? `<div class="modal-actions">${actions}</div>` : ''}</div></div>`;
  }
  function closeModal() { modalRoot.innerHTML = ''; }
  function field(label, name, value = '', type = 'text', extra = '') {
    return `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  }
  function selectField(label, name, options, value = '') {
    return `<label class="field"><span>${label}</span><select name="${name}">${options.map(o => `<option value="${esc(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>`;
  }
  function empty(title, desc = 'لا توجد بيانات لعرضها حاليًا') { return `<div class="empty"><div class="empty-icon">◇</div><b>${title}</b><span>${desc}</span></div>`; }
  function stat(label, value, note, icon) { return `<div class="stat-card"><div class="stat-top"><span>${label}</span><i>${icon}</i></div><strong>${value}</strong><small>${note}</small></div>`; }
  const categoryName = catId => state.data.categories.find(c => c.id === catId)?.name || 'بدون تصنيف';
  const orderTotal = order => Number(order.total || 0);
  function orderStatus(status) { const map = { new: ['جديد', 'blue'], preparing: ['قيد التجهيز', 'orange'], ready: ['جاهز', 'green'], served: ['تم التسليم', 'gray'], canceled: ['ملغي', 'red'] }; const v = map[status] || map.new; return `<span class="status ${v[1]}">${v[0]}</span>`; }
  function paymentName(value) { return ({ cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة' })[value] || value || '—'; }
  function tableName(value) { return state.data.tables.find(t => t.id === value)?.name || 'سفري'; }
  function actionButton(text, action, idValue, cls = 'btn-light') { return `<button class="btn ${cls}" data-action="${action}" data-id="${esc(idValue)}">${text}</button>`; }

  async function render() {
    if (!state.data) return;
    $('#pageTitle').textContent = titles[state.page];
    const map = { dashboard: renderDashboard, pos: renderPOS, kitchen: renderKitchen, orders: renderOrders, tables: renderTables, products: renderProducts, inventory: renderInventory, reservations: renderReservations, customers: renderCustomers, reports: renderReports, expenses: renderExpenses, staff: renderStaff, settings: renderSettings };
    page.innerHTML = (map[state.page] || renderDashboard)();
    bindPage();
  }

  function renderDashboard() {
    const todayOrders = state.data.orders.filter(o => (o.createdAt || '').slice(0, 10) === todayISO() && o.status !== 'canceled');
    const sales = todayOrders.reduce((n, o) => n + orderTotal(o), 0);
    const pending = state.data.orders.filter(o => ['new', 'preparing'].includes(o.status)).length;
    const lowStock = state.data.products.filter(p => Number(p.stock) <= 5 && p.active !== false).length;
    const recent = [...state.data.orders].slice(-6).reverse();
    return `<div class="page-heading"><div><h1>أهلاً بك في سفرة</h1><p>نظرة سريعة على أداء المطعم اليوم</p></div><button class="btn btn-primary" data-action="go-pos">＋ طلب جديد</button></div>
      <div class="stats-grid">${stat('مبيعات اليوم', money(sales), `${todayOrders.length} فاتورة اليوم`, '↗')}${stat('عدد الطلبات', todayOrders.length, 'طلبات اليوم', '▤')}${stat('طلبات المطبخ', pending, 'تحتاج متابعة', '♨')}${stat('منتجات منخفضة', lowStock, 'راجع المخزون', '⚠')}</div>
      <div class="dashboard-grid"><section class="panel"><div class="panel-head"><div><h3>أحدث الطلبات</h3><p>آخر العمليات المسجلة</p></div>${actionButton('كل الطلبات', 'go-orders', '', 'btn-outline')}</div>
      ${recent.length ? `<div class="table-wrap"><table><thead><tr><th>رقم الطلب</th><th>الوقت</th><th>النوع</th><th>الإجمالي</th><th>الحالة</th></tr></thead><tbody>${recent.map(o => `<tr><td class="strong">${esc(o.number)}</td><td>${fmtDate(o.createdAt)}</td><td>${esc(o.type === 'dinein' ? tableName(o.tableId) : 'سفري')}</td><td>${money(orderTotal(o))}</td><td>${orderStatus(o.status)}</td></tr>`).join('')}</tbody></table></div>` : empty('لا توجد طلبات بعد', 'ابدأ أول عملية بيع من نقطة البيع')}</section>
      <section class="panel shortcuts"><div class="panel-head"><div><h3>اختصارات سريعة</h3><p>انتقل مباشرة إلى المهام اليومية</p></div></div><div class="shortcut-grid"><button data-action="go-pos"><b>＋</b><span>نقطة البيع</span></button><button data-action="go-kitchen"><b>♨</b><span>شاشة المطبخ</span></button><button data-action="go-products"><b>◈</b><span>إدارة المنيو</span></button><button data-action="go-inventory"><b>▥</b><span>المخزون</span></button></div></section></div>
      <div class="notice-strip"><span>●</span><div><b>بياناتك محفوظة على هذا الجهاز</b><small>أنشئ نسخة احتياطية بانتظام من صفحة الإعدادات لحماية بيانات المطعم.</small></div><button class="btn btn-outline" data-action="go-settings">النسخ الاحتياطي</button></div>`;
  }

  function renderPOS() {
    const cats = state.data.categories;
    const products = state.data.products.filter(p => p.active !== false && (state.category === 'all' || p.categoryId === state.category) && (!state.search || p.name.toLowerCase().includes(state.search.toLowerCase())));
    const subtotal = state.cart.reduce((n, x) => n + x.price * x.qty, 0);
    const discount = Math.min(subtotal, Math.max(0, Number(state.discount || 0)));
    const taxable = Math.max(0, subtotal - discount);
    const tax = taxable * Number(state.settings.taxRate || 0) / 100;
    const service = taxable * Number(state.settings.serviceRate || 0) / 100;
    const total = taxable + tax + service;
    const cart = state.cart.length ? state.cart.map(x => `<div class="cart-row"><div class="cart-item"><b>${esc(x.name)}</b><small>${money(x.price)} للقطعة</small></div><div class="qty-control"><button data-action="qty-minus" data-id="${x.productId}">−</button><b>${x.qty}</b><button data-action="qty-plus" data-id="${x.productId}">＋</button></div><strong>${money(x.price * x.qty)}</strong><button class="remove" data-action="remove-cart" data-id="${x.productId}">×</button></div>`).join('') : `<div class="cart-empty"><div>▣</div><b>السلة فارغة</b><span>اختر المنتجات لإضافتها للطلب</span></div>`;
    return `<div class="page-heading"><div><h1>نقطة البيع</h1><p>أنشئ الطلب وأرسله للمطبخ مباشرة</p></div><span class="info-pill">● حفظ تلقائي محلي</span></div>
      <div class="pos-layout"><section class="menu-area"><div class="pos-toolbar"><input id="productSearch" class="search-input" placeholder="⌕ ابحث عن منتج..." value="${esc(state.search)}"><div class="category-tabs"><button class="${state.category === 'all' ? 'selected' : ''}" data-category="all">الكل</button>${cats.map(c => `<button class="${state.category === c.id ? 'selected' : ''}" data-category="${c.id}">${esc(c.name)}</button>`).join('')}</div></div>
      <div class="product-grid">${products.length ? products.map(p => `<button class="product-tile" data-action="add-cart" data-id="${p.id}"><span class="product-symbol">${esc(p.name.slice(0, 1))}</span><b>${esc(p.name)}</b><small>${esc(categoryName(p.categoryId))}</small><strong>${money(p.price)}</strong><em>المتاح ${Number(p.stock || 0)}</em></button>`).join('') : empty('لا توجد منتجات مطابقة')}</div></section>
      <aside class="cart-panel"><div class="cart-head"><div><h3>الطلب الحالي</h3><small>${state.cart.length} أصناف</small></div><button class="text-btn" data-action="clear-cart">تفريغ</button></div>
      <div class="order-type"><button class="${state.cartType === 'takeaway' ? 'active' : ''}" data-type="takeaway">سفري</button><button class="${state.cartType === 'dinein' ? 'active' : ''}" data-type="dinein">داخل المطعم</button></div>
      ${state.cartType === 'dinein' ? `<label class="field compact"><span>اختر الطاولة</span><select id="cartTable"><option value="">اختر طاولة</option>${state.data.tables.map(t => `<option value="${t.id}" ${state.cartTable === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
      <div class="cart-lines">${cart}</div>
      <div class="cart-discount"><label>الخصم (${esc(state.data.settings.currency)})</label><input id="discountInput" type="number" min="0" value="${state.discount}"></div>
      <div class="totals"><div><span>الإجمالي قبل الخصم</span><b>${money(subtotal)}</b></div><div><span>الخصم</span><b>− ${money(discount)}</b></div><div><span>الضريبة والخدمة</span><b>${money(tax + service)}</b></div><div class="grand-total"><span>الإجمالي النهائي</span><strong>${money(total)}</strong></div></div>
      <button class="btn btn-primary checkout-btn" data-action="checkout" ${state.cart.length ? '' : 'disabled'}>تأكيد الطلب · ${money(total)}</button></aside></div>`;
  }

  function renderKitchen() {
    const list = state.data.orders.filter(o => ['new', 'preparing', 'ready'].includes(o.status)).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    return `<div class="page-heading"><div><h1>شاشة المطبخ</h1><p>متابعة الطلبات وتحريكها بين مراحل التجهيز</p></div><span class="info-pill">${list.length} طلب نشط</span></div><div class="kitchen-grid">${list.length ? list.map(o => `<article class="kitchen-card"><div class="kitchen-card-head"><div><b>${esc(o.number)}</b><small>${fmtDate(o.createdAt)}</small></div>${orderStatus(o.status)}</div><div class="kitchen-meta">${esc(o.type === 'dinein' ? tableName(o.tableId) : 'طلب سفري')} · ${paymentName(o.payment)}</div><div class="kitchen-items">${o.items.map(x => `<div><span>${esc(x.name)}</span><b>× ${x.qty}</b></div>`).join('')}</div>${o.notes ? `<p class="order-note">${esc(o.notes)}</p>` : ''}<div class="kitchen-actions">${o.status === 'new' ? actionButton('بدء التجهيز', 'order-status', o.id, 'btn-warning') : ''}${o.status === 'preparing' ? actionButton('جاهز للتسليم', 'order-status', o.id, 'btn-success') : ''}${o.status === 'ready' ? actionButton('تم التسليم', 'order-status', o.id, 'btn-primary') : ''}</div></article>`).join('') : empty('لا توجد طلبات بالمطبخ', 'ستظهر الطلبات الجديدة هنا فور تأكيدها')}</div>`;
  }

  function renderOrders() {
    const list = [...state.data.orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return `<div class="page-heading"><div><h1>الطلبات والفواتير</h1><p>كل عمليات البيع المسجلة في النظام</p></div><button class="btn btn-primary" data-action="go-pos">＋ طلب جديد</button></div><div class="panel"><div class="panel-head"><div><h3>سجل الطلبات</h3><p>${list.length} عملية مسجلة</p></div><input class="search-input small-search" id="tableSearch" placeholder="ابحث برقم الفاتورة..."> </div><div class="table-wrap"><table><thead><tr><th>رقم الطلب</th><th>التاريخ</th><th>النوع</th><th>الأصناف</th><th>الدفع</th><th>الإجمالي</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>${list.length ? list.map(o => `<tr data-search-row="${esc(o.number)}"><td class="strong">${esc(o.number)}</td><td>${fmtDate(o.createdAt)}</td><td>${esc(o.type === 'dinein' ? tableName(o.tableId) : 'سفري')}</td><td>${o.items.reduce((n, x) => n + x.qty, 0)}</td><td>${paymentName(o.payment)}</td><td class="strong">${money(o.total)}</td><td>${orderStatus(o.status)}</td><td class="actions">${actionButton('عرض', 'view-order', o.id)}${o.status !== 'canceled' ? actionButton('إلغاء', 'cancel-order', o.id, 'btn-danger-light') : ''}</td></tr>`).join('') : `<tr><td colspan="8">${empty('لا توجد فواتير')}</td></tr>`}</tbody></table></div></div>`;
  }

  function renderTables() {
    return `<div class="page-heading"><div><h1>الطاولات</h1><p>إدارة أماكن الجلوس وحالة كل طاولة</p></div><button class="btn btn-primary" data-action="add-table">＋ إضافة طاولة</button></div><div class="table-cards">${state.data.tables.map(t => `<article class="table-card ${t.status}"><div class="table-icon">▦</div><div><b>${esc(t.name)}</b><small>${t.seats} مقاعد</small></div><span class="status ${t.status === 'occupied' ? 'orange' : 'green'}">${t.status === 'occupied' ? 'مشغولة' : 'متاحة'}</span><div class="table-card-actions">${actionButton(t.status === 'occupied' ? 'تحديد متاحة' : 'تحديد مشغولة', 'toggle-table', t.id)}${actionButton('تعديل', 'edit-table', t.id)}</div></article>`).join('')}</div>`;
  }

  function renderProducts() {
    const list = state.data.products;
    return `<div class="page-heading"><div><h1>المنتجات والمنيو</h1><p>إضافة الأصناف وتعديل الأسعار والتصنيفات</p></div><div class="heading-actions"><button class="btn btn-outline" data-action="manage-categories">إدارة التصنيفات</button><button class="btn btn-primary" data-action="add-product">＋ منتج جديد</button></div></div><div class="panel"><div class="panel-head"><div><h3>كل المنتجات</h3><p>${list.length} منتج</p></div><input class="search-input small-search" id="tableSearch" placeholder="ابحث عن منتج..."></div><div class="table-wrap"><table><thead><tr><th>اسم المنتج</th><th>التصنيف</th><th>سعر البيع</th><th>التكلفة</th><th>المخزون</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>${list.length ? list.map(p => `<tr data-search-row="${esc(p.name)}"><td class="strong">${esc(p.name)}</td><td>${esc(categoryName(p.categoryId))}</td><td>${money(p.price)}</td><td>${money(p.cost)}</td><td>${Number(p.stock || 0)}</td><td><span class="status ${p.active === false ? 'red' : 'green'}">${p.active === false ? 'متوقف' : 'نشط'}</span></td><td class="actions">${actionButton('تعديل', 'edit-product', p.id)}${actionButton('حذف', 'delete-product', p.id, 'btn-danger-light')}</td></tr>`).join('') : `<tr><td colspan="7">${empty('لا توجد منتجات')}</td></tr>`}</tbody></table></div></div>`;
  }

  function renderInventory() {
    const products = state.data.products;
    const low = products.filter(p => Number(p.stock) <= 5);
    return `<div class="page-heading"><div><h1>المخزون</h1><p>متابعة الكميات وتسجيل حركات الإضافة والصرف</p></div><button class="btn btn-primary" data-action="stock-adjust">＋ حركة مخزون</button></div><div class="stats-grid three">${stat('إجمالي الأصناف', products.length, 'منتجات مسجلة', '◈')}${stat('منخفض المخزون', low.length, '5 وحدات أو أقل', '⚠')}${stat('قيمة المخزون', money(products.reduce((n,p)=>n + Number(p.stock||0)*Number(p.cost||0),0)), 'حسب تكلفة الشراء', '▥')}</div><div class="panel"><div class="panel-head"><div><h3>أرصدة المنتجات</h3><p>تحديث الكمية يتم بعد كل عملية بيع أو حركة مخزون</p></div></div><div class="table-wrap"><table><thead><tr><th>المنتج</th><th>التصنيف</th><th>الكمية الحالية</th><th>تكلفة الوحدة</th><th>قيمة الرصيد</th><th>الحالة</th><th></th></tr></thead><tbody>${products.map(p => `<tr><td class="strong">${esc(p.name)}</td><td>${esc(categoryName(p.categoryId))}</td><td>${Number(p.stock||0)}</td><td>${money(p.cost)}</td><td>${money(Number(p.stock||0)*Number(p.cost||0))}</td><td><span class="status ${Number(p.stock)<=5?'red':'green'}">${Number(p.stock)<=5?'منخفض':'متوفر'}</span></td><td>${actionButton('تعديل كمية', 'stock-one', p.id)}</td></tr>`).join('')}</tbody></table></div></div>`;
  }

  function renderReservations() {
    const list = [...state.data.reservations].sort((a,b)=>(a.date||'').localeCompare(b.date||''));
    return `<div class="page-heading"><div><h1>الحجوزات</h1><p>تنظيم حجوزات العملاء ومواعيد الزيارة</p></div><button class="btn btn-primary" data-action="add-reservation">＋ حجز جديد</button></div><div class="panel"><div class="table-wrap"><table><thead><tr><th>العميل</th><th>الهاتف</th><th>التاريخ</th><th>الوقت</th><th>الأشخاص</th><th>ملاحظات</th><th></th></tr></thead><tbody>${list.length?list.map(r=>`<tr><td class="strong">${esc(r.name)}</td><td>${esc(r.phone||'—')}</td><td>${esc(r.date)}</td><td>${esc(r.time)}</td><td>${r.guests}</td><td>${esc(r.notes||'—')}</td><td class="actions">${actionButton('تعديل','edit-reservation',r.id)}${actionButton('حذف','delete-reservation',r.id,'btn-danger-light')}</td></tr>`).join(''):`<tr><td colspan="7">${empty('لا توجد حجوزات')}</td></tr>`}</tbody></table></div></div>`;
  }

  function renderCustomers() {
    const list = state.data.customers;
    return `<div class="page-heading"><div><h1>العملاء</h1><p>قاعدة بيانات العملاء وسجل مشترياتهم</p></div><button class="btn btn-primary" data-action="add-customer">＋ عميل جديد</button></div><div class="panel"><div class="table-wrap"><table><thead><tr><th>اسم العميل</th><th>رقم الهاتف</th><th>عدد الطلبات</th><th>إجمالي المشتريات</th><th>ملاحظات</th><th></th></tr></thead><tbody>${list.length?list.map(c=>{const orders=state.data.orders.filter(o=>o.customerId===c.id);return `<tr><td class="strong">${esc(c.name)}</td><td>${esc(c.phone||'—')}</td><td>${orders.length}</td><td>${money(orders.reduce((n,o)=>n+Number(o.total||0),0))}</td><td>${esc(c.notes||'—')}</td><td class="actions">${actionButton('تعديل','edit-customer',c.id)}${actionButton('حذف','delete-customer',c.id,'btn-danger-light')}</td></tr>`}).join(''):`<tr><td colspan="6">${empty('لا يوجد عملاء مسجلون')}</td></tr>`}</tbody></table></div></div>`;
  }

  function renderReports() {
    const orders=state.data.orders.filter(o=>o.status!=='canceled');
    const today=orders.filter(o=>(o.createdAt||'').slice(0,10)===todayISO());
    const month=orders.filter(o=>(o.createdAt||'').slice(0,7)===todayISO().slice(0,7));
    const best={}; orders.forEach(o=>o.items.forEach(i=>best[i.name]=(best[i.name]||0)+i.qty));
    const top=Object.entries(best).sort((a,b)=>b[1]-a[1]).slice(0,8);
    const byPay=['cash','card','wallet'].map(p=>({p,n:orders.filter(o=>o.payment===p).reduce((n,o)=>n+Number(o.total||0),0)}));
    return `<div class="page-heading"><div><h1>التقارير</h1><p>ملخص الأداء والمبيعات والأصناف الأكثر طلبًا</p></div><button class="btn btn-outline" data-action="export-report">تصدير CSV</button></div><div class="stats-grid three">${stat('مبيعات اليوم',money(today.reduce((n,o)=>n+o.total,0)),`${today.length} فاتورة`,'↗')}${stat('مبيعات الشهر',money(month.reduce((n,o)=>n+o.total,0)),`${month.length} فاتورة`,'▤')}${stat('متوسط الفاتورة',money(orders.length?orders.reduce((n,o)=>n+o.total,0)/orders.length:0),'لكل الفترات','◌')}</div><div class="dashboard-grid"><section class="panel"><div class="panel-head"><div><h3>الأصناف الأكثر مبيعًا</h3><p>حسب الكمية المباعة</p></div></div>${top.length?`<div class="rank-list">${top.map((x,i)=>`<div class="rank-row"><span class="rank-number">${i+1}</span><b>${esc(x[0])}</b><div class="rank-bar"><i style="width:${Math.max(8,x[1]/top[0][1]*100)}%"></i></div><strong>${x[1]}</strong></div>`).join('')}</div>`:empty('لا توجد مبيعات بعد')}</section><section class="panel"><div class="panel-head"><div><h3>المبيعات حسب طريقة الدفع</h3><p>إجمالي المبالغ المسجلة</p></div></div><div class="payment-report">${byPay.map(x=>`<div><span>${paymentName(x.p)}</span><b>${money(x.n)}</b></div>`).join('')}</div></section></div><div class="panel"><div class="panel-head"><div><h3>صافي الربح التقديري</h3><p>الإيراد ناقص تكلفة المنتجات والمصروفات المسجلة</p></div></div><div class="profit-box"><span>صافي الربح</span><strong>${money(orders.reduce((n,o)=>n+o.items.reduce((s,i)=>s+(Number(i.price)-Number(i.cost||0))*i.qty,0),0)-state.data.expenses.reduce((n,e)=>n+Number(e.amount||0),0))}</strong></div></div>`;
  }

  function renderExpenses() {
    const total=state.data.expenses.reduce((n,e)=>n+Number(e.amount||0),0);
    return `<div class="page-heading"><div><h1>المصروفات</h1><p>تسجيل ومراجعة المصروفات اليومية والتشغيلية</p></div><button class="btn btn-primary" data-action="add-expense">＋ مصروف جديد</button></div><div class="stats-grid three">${stat('إجمالي المصروفات',money(total),'كل الفترات','↘')}${stat('عدد العمليات',state.data.expenses.length,'مصروف مسجل','▤')}${stat('مصروفات اليوم',money(state.data.expenses.filter(e=>e.date===todayISO()).reduce((n,e)=>n+Number(e.amount||0),0)),'اليوم','◷')}</div><div class="panel"><div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>البند</th><th>التصنيف</th><th>المبلغ</th><th>ملاحظات</th><th></th></tr></thead><tbody>${state.data.expenses.length?[...state.data.expenses].reverse().map(e=>`<tr><td>${esc(e.date)}</td><td class="strong">${esc(e.title)}</td><td>${esc(e.category)}</td><td>${money(e.amount)}</td><td>${esc(e.notes||'—')}</td><td>${actionButton('حذف','delete-expense',e.id,'btn-danger-light')}</td></tr>`).join(''):`<tr><td colspan="6">${empty('لا توجد مصروفات')}</td></tr>`}</tbody></table></div></div>`;
  }

  function renderStaff() {
    return `<div class="page-heading"><div><h1>الموظفون</h1><p>إدارة بيانات العاملين وأدوارهم وأكواد الدخول</p></div><button class="btn btn-primary" data-action="add-staff">＋ موظف جديد</button></div><div class="notice-strip"><span>i</span><div><b>الدخول المحلي</b><small>يفتح البرنامج مباشرة على لوحة المدير. يمكن استخدام أكواد الموظفين للتبديل بين حسابات التشغيل مستقبلًا.</small></div></div><div class="panel"><div class="table-wrap"><table><thead><tr><th>الاسم</th><th>الدور</th><th>كود الدخول</th><th>الحالة</th><th></th></tr></thead><tbody>${state.data.employees.map(e=>`<tr><td class="strong">${esc(e.name)}</td><td>${esc(e.role)}</td><td>••••</td><td><span class="status ${e.active?'green':'red'}">${e.active?'نشط':'موقوف'}</span></td><td class="actions">${actionButton('تعديل','edit-staff',e.id)}${e.id!=='e-admin'?actionButton('حذف','delete-staff',e.id,'btn-danger-light'):''}</td></tr>`).join('')}</tbody></table></div></div>`;
  }

  function renderSettings() {
    const backups = state.data._backups || [];
    return `<div class="page-heading"><div><h1>الإعدادات والنسخ</h1><p>بيانات المطعم وإعدادات الفاتورة وحماية البيانات</p></div></div><div class="settings-grid"><section class="panel"><div class="panel-head"><div><h3>إعدادات المطعم</h3><p>تظهر هذه البيانات في الفواتير</p></div></div><form id="settingsForm" class="form-grid">${field('اسم المطعم','restaurantName',state.data.settings.restaurantName)}${field('العملة','currency',state.data.settings.currency)}${field('الضريبة %','taxRate',state.data.settings.taxRate,'number','min="0" max="100" step="0.1"')}${field('الخدمة %','serviceRate',state.data.settings.serviceRate,'number','min="0" max="100" step="0.1"')}<label class="field full"><span>عبارة أسفل الفاتورة</span><input name="receiptFooter" value="${esc(state.data.settings.receiptFooter||'')}"></label><label class="check-field full"><input type="checkbox" name="allowNegativeStock" ${state.data.settings.allowNegativeStock?'checked':''}> السماح بإتمام البيع عند نفاد المخزون</label><div class="form-actions full"><button class="btn btn-primary">حفظ الإعدادات</button></div></form></section><section class="panel"><div class="panel-head"><div><h3>النسخ الاحتياطي</h3><p>احفظ نسخة من بياناتك أو استعد نسخة سابقة</p></div></div><div class="backup-actions"><button class="btn btn-primary" data-action="make-backup">إنشاء نسخة احتياطية الآن</button><button class="btn btn-outline" data-action="restore-backup">استعادة نسخة من ملف</button><button class="btn btn-outline" data-action="show-folder">فتح مجلد البيانات</button></div><div class="backup-note">تُحفظ قاعدة بيانات المطعم في ملف محلي بجانب البرنامج عند تشغيل النسخة المحمولة.</div></section></div><section class="panel info-panel"><div class="panel-head"><div><h3>حول النظام</h3><p>نسخة مستقلة تعمل محليًا</p></div><span class="status green">مستقل</span></div><div class="about-grid"><div><span>التفعيل</span><b>غير مطلوب</b></div><div><span>واتساب</span><b>غير مستخدم</b></div><div><span>الاتصال بالإنترنت</span><b>غير مطلوب</b></div><div><span>تخزين البيانات</span><b>على الجهاز</b></div></div></section>`;
  }

  function bindPage() {
    page.onclick = handleClick;
    page.oninput = e => {
      if (e.target.id === 'productSearch') { state.search = e.target.value; const start = e.target.selectionStart; const pos = e.target.selectionEnd; const container = $('.product-grid'); const cats = state.data.categories; const products = state.data.products.filter(p=>p.active!==false&&(state.category==='all'||p.categoryId===state.category)&&p.name.toLowerCase().includes(state.search.toLowerCase())); container.innerHTML=products.length?products.map(p=>`<button class="product-tile" data-action="add-cart" data-id="${p.id}"><span class="product-symbol">${esc(p.name.slice(0,1))}</span><b>${esc(p.name)}</b><small>${esc(categoryName(p.categoryId))}</small><strong>${money(p.price)}</strong><em>المتاح ${Number(p.stock||0)}</em></button>`).join(''):empty('لا توجد منتجات مطابقة'); e.target.focus(); e.target.setSelectionRange(start,pos); }
      if (e.target.id === 'tableSearch') { const q=e.target.value.toLowerCase(); $$('[data-search-row]').forEach(r=>r.hidden=!r.dataset.searchRow.toLowerCase().includes(q)); }
    };
    page.onchange = e => {
      if (e.target.id === 'cartTable') state.cartTable = e.target.value;
      if (e.target.id === 'discountInput') { state.discount=Math.max(0,Number(e.target.value)||0); render(); }
    };
    page.onsubmit = async e => {
      e.preventDefault(); const form=e.target; const values=Object.fromEntries(new FormData(form).entries());
      if(form.id==='settingsForm'){Object.assign(state.data.settings,values,{taxRate:Number(values.taxRate||0),serviceRate:Number(values.serviceRate||0),allowNegativeStock:form.elements.allowNegativeStock.checked});await persist('تم حفظ إعدادات المطعم');render();}
    };
  }

  async function handleClick(e) {
    const cat=e.target.closest('[data-category]'); if(cat){state.category=cat.dataset.category;render();return;}
    const type=e.target.closest('[data-type]'); if(type){state.cartType=type.dataset.type;render();return;}
    const btn=e.target.closest('[data-action]'); if(!btn)return;
    const action=btn.dataset.action, key=btn.dataset.id;
    if(action==='go-pos')return go('pos'); if(action==='go-orders')return go('orders'); if(action==='go-kitchen')return go('kitchen'); if(action==='go-products')return go('products'); if(action==='go-inventory')return go('inventory'); if(action==='go-settings')return go('settings');
    if(action==='add-cart') { const p=state.data.products.find(x=>x.id===key); if(!p)return; const line=state.cart.find(x=>x.productId===key); if(line)line.qty++;else state.cart.push({productId:p.id,name:p.name,price:Number(p.price),cost:Number(p.cost||0),qty:1});render();return; }
    if(action==='qty-plus'||action==='qty-minus'){const line=state.cart.find(x=>x.productId===key);if(line){line.qty+=action==='qty-plus'?1:-1;if(line.qty<1)state.cart=state.cart.filter(x=>x!==line);}return render();}
    if(action==='remove-cart'){state.cart=state.cart.filter(x=>x.productId!==key);return render();}
    if(action==='clear-cart'){state.cart=[];state.discount=0;return render();}
    if(action==='checkout')return checkout();
    if(action==='order-status') {const o=state.data.orders.find(x=>x.id===key);if(!o)return;o.status=({new:'preparing',preparing:'ready',ready:'served'})[o.status]||o.status;if(o.status==='served'&&o.tableId){const t=state.data.tables.find(x=>x.id===o.tableId);if(t)t.status='available';}await persist('تم تحديث حالة الطلب');return render();}
    if(action==='cancel-order'){const o=state.data.orders.find(x=>x.id===key);if(o&&confirm('إلغاء الطلب وإرجاع الكميات إلى المخزون؟')){o.status='canceled';o.items.forEach(i=>{const p=state.data.products.find(x=>x.id===i.productId);if(p)p.stock=Number(p.stock||0)+i.qty;});if(o.tableId){const t=state.data.tables.find(x=>x.id===o.tableId);if(t)t.status='available';}await persist('تم إلغاء الطلب');render();}return;}
    if(action==='view-order')return viewOrder(key);
    if(action==='add-product')return productForm(); if(action==='edit-product')return productForm(key); if(action==='delete-product'){const p=state.data.products.find(x=>x.id===key);if(p&&confirm(`حذف المنتج ${p.name}؟`)){state.data.products=state.data.products.filter(x=>x.id!==key);await persist('تم حذف المنتج');render();}return;}
    if(action==='manage-categories')return categoriesForm();
    if(action==='add-table')return tableForm();if(action==='edit-table')return tableForm(key);if(action==='toggle-table'){const t=state.data.tables.find(x=>x.id===key);if(t){t.status=t.status==='occupied'?'available':'occupied';await persist('تم تحديث حالة الطاولة');render();}return;}
    if(action==='stock-adjust')return stockForm();if(action==='stock-one')return stockForm(key);
    if(action==='add-reservation')return reservationForm();if(action==='edit-reservation')return reservationForm(key);if(action==='delete-reservation'){state.data.reservations=state.data.reservations.filter(x=>x.id!==key);await persist('تم حذف الحجز');render();return;}
    if(action==='add-customer')return customerForm();if(action==='edit-customer')return customerForm(key);if(action==='delete-customer'){state.data.customers=state.data.customers.filter(x=>x.id!==key);await persist('تم حذف العميل');render();return;}
    if(action==='add-expense')return expenseForm();if(action==='delete-expense'){state.data.expenses=state.data.expenses.filter(x=>x.id!==key);await persist('تم حذف المصروف');render();return;}
    if(action==='add-staff')return staffForm();if(action==='edit-staff')return staffForm(key);if(action==='delete-staff'){state.data.employees=state.data.employees.filter(x=>x.id!==key);await persist('تم حذف الموظف');render();return;}
    if(action==='make-backup')return makeBackup();if(action==='restore-backup')return restoreBackup();if(action==='show-folder'){await window.sufra.showDataFolder();return;}
    if(action==='export-report')return exportReport();
  }

  async function checkout() {
    if(!state.cart.length)return toast('أضف منتجات للطلب أولاً',true);
    if(state.cartType==='dinein'&&!state.cartTable)return toast('اختر الطاولة أولاً',true);
    const subtotal=state.cart.reduce((n,x)=>n+x.price*x.qty,0), discount=Math.min(subtotal,state.discount), taxable=subtotal-discount;
    const tax=taxable*Number(state.data.settings.taxRate||0)/100,service=taxable*Number(state.data.settings.serviceRate||0)/100,total=taxable+tax+service;
    const options=[{value:'cash',label:'نقدي'},{value:'card',label:'بطاقة'},{value:'wallet',label:'محفظة'}];
    modal('تأكيد الدفع',`<form id="checkoutForm" class="form-grid">${selectField('طريقة الدفع','payment',options,'cash')}${selectField('العميل (اختياري)','customerId',[{value:'',label:'عميل نقدي'},...state.data.customers.map(c=>({value:c.id,label:c.name}))],'') }<label class="field full"><span>ملاحظات للمطبخ</span><textarea name="notes" rows="2"></textarea></label><div class="checkout-total full"><span>الإجمالي المستحق</span><strong>${money(total)}</strong></div></form>`,`<button class="btn btn-outline" data-close-modal>رجوع</button><button class="btn btn-primary" id="confirmCheckout">تأكيد وحفظ الطلب</button>`);
    $('#confirmCheckout').onclick=async()=>{
      const form=$('#checkoutForm'),v=Object.fromEntries(new FormData(form).entries());
      if(!state.data.settings.allowNegativeStock){for(const line of state.cart){const p=state.data.products.find(x=>x.id===line.productId);if(Number(p.stock||0)<line.qty)return toast(`الكمية غير كافية للمنتج: ${p.name}`,true);}}
      const number='SF-'+String(state.data.orders.length+1).padStart(5,'0');
      const order={id:id('order'),number,createdAt:new Date().toISOString(),type:state.cartType,tableId:state.cartType==='dinein'?state.cartTable:'',items:state.cart.map(x=>({...x})),subtotal,discount,tax,service,total,payment:v.payment,customerId:v.customerId||'',notes:v.notes||'',status:'new'};
      state.data.orders.push(order);order.items.forEach(i=>{const p=state.data.products.find(x=>x.id===i.productId);if(p)p.stock=Math.max(0,Number(p.stock||0)-i.qty);});
      if(order.tableId){const t=state.data.tables.find(x=>x.id===order.tableId);if(t)t.status='occupied';}
      state.cart=[];state.discount=0;state.cartTable='';state.cartType='takeaway';closeModal();await persist(`تم حفظ الطلب ${number}`);go('kitchen');
    };
  }

  function productForm(productId) {
    const p=state.data.products.find(x=>x.id===productId)||{name:'',categoryId:state.data.categories[0]?.id||'',price:0,cost:0,stock:0,active:true};
    modal(productId?'تعديل المنتج':'إضافة منتج',`<form id="entityForm" class="form-grid">${field('اسم المنتج','name',p.name)}${selectField('التصنيف','categoryId',state.data.categories.map(c=>({value:c.id,label:c.name})),p.categoryId)}${field('سعر البيع','price',p.price,'number','min="0" step="0.01"')}${field('تكلفة الشراء','cost',p.cost,'number','min="0" step="0.01"')}${field('الكمية الحالية','stock',p.stock,'number','min="0" step="1"')}<label class="check-field full"><input type="checkbox" name="active" ${p.active!==false?'checked':''}> المنتج نشط ويظهر في نقطة البيع</label></form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ المنتج</button>`);
    $('#saveEntity').onclick=async()=>{const f=$('#entityForm'),v=Object.fromEntries(new FormData(f).entries());if(!v.name?.trim())return toast('اكتب اسم المنتج',true);const obj={...p,name:v.name.trim(),categoryId:v.categoryId,price:Number(v.price||0),cost:Number(v.cost||0),stock:Number(v.stock||0),active:f.elements.active.checked};if(productId)Object.assign(p,obj);else state.data.products.push({...obj,id:id('product')});closeModal();await persist('تم حفظ المنتج');render();};
  }
  function categoriesForm(){modal('إدارة التصنيفات',`<div class="category-manage">${state.data.categories.map(c=>`<div><b>${esc(c.name)}</b><button class="btn btn-danger-light" data-remove-category="${c.id}">حذف</button></div>`).join('')}<form id="categoryForm" class="inline-add"><input name="name" placeholder="اسم التصنيف الجديد"><button class="btn btn-primary">إضافة</button></form></div>`,'<button class="btn btn-outline" data-close-modal>إغلاق</button>');$('#categoryForm').onsubmit=async e=>{e.preventDefault();const name=new FormData(e.target).get('name').trim();if(!name)return;state.data.categories.push({id:id('cat'),name});await persist('تم إضافة التصنيف');categoriesForm();};$$('[data-remove-category]').forEach(b=>b.onclick=async()=>{const cat=state.data.categories.find(c=>c.id===b.dataset.removeCategory);if(state.data.products.some(p=>p.categoryId===cat.id))return toast('لا يمكن حذف تصنيف مرتبط بمنتجات',true);state.data.categories=state.data.categories.filter(c=>c.id!==cat.id);await persist('تم حذف التصنيف');categoriesForm();});}
  function tableForm(tableId){const t=state.data.tables.find(x=>x.id===tableId)||{name:'',seats:4,status:'available'};modal(tableId?'تعديل الطاولة':'إضافة طاولة',`<form id="entityForm" class="form-grid">${field('اسم الطاولة','name',t.name)}${field('عدد المقاعد','seats',t.seats,'number','min="1" step="1"')}</form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ</button>`);$('#saveEntity').onclick=async()=>{const v=Object.fromEntries(new FormData($('#entityForm')).entries());if(!v.name.trim())return toast('اكتب اسم الطاولة',true);if(tableId)Object.assign(t,{name:v.name.trim(),seats:Number(v.seats||1)});else state.data.tables.push({id:id('table'),name:v.name.trim(),seats:Number(v.seats||1),status:'available'});closeModal();await persist('تم حفظ الطاولة');render();};}
  function stockForm(productId){const products=state.data.products;modal('تسجيل حركة مخزون',`<form id="entityForm" class="form-grid">${selectField('المنتج','productId',products.map(p=>({value:p.id,label:p.name})),productId||products[0]?.id)}${selectField('نوع الحركة','type',[{value:'in',label:'إضافة للمخزون'},{value:'out',label:'صرف من المخزون'}],'in')}${field('الكمية','qty',1,'number','min="1" step="1"')}${field('ملاحظات','notes','','text')}</form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">تسجيل الحركة</button>`);$('#saveEntity').onclick=async()=>{const v=Object.fromEntries(new FormData($('#entityForm')).entries());const p=products.find(x=>x.id===v.productId),qty=Number(v.qty);if(!p||qty<=0)return toast('راجع بيانات الحركة',true);if(v.type==='out'&&qty>Number(p.stock||0)&&!state.data.settings.allowNegativeStock)return toast('الكمية أكبر من المخزون المتاح',true);p.stock=Math.max(0,Number(p.stock||0)+(v.type==='in'?qty:-qty));state.data.movements.push({id:id('movement'),productId:p.id,type:v.type,qty,notes:v.notes,date:new Date().toISOString()});closeModal();await persist('تم تسجيل حركة المخزون');render();};}
  function reservationForm(reservationId){const r=state.data.reservations.find(x=>x.id===reservationId)||{name:'',phone:'',date:todayISO(),time:'19:00',guests:2,notes:''};modal(reservationId?'تعديل الحجز':'حجز جديد',`<form id="entityForm" class="form-grid">${field('اسم العميل','name',r.name)}${field('رقم الهاتف','phone',r.phone)}${field('تاريخ الحجز','date',r.date,'date')}${field('الوقت','time',r.time,'time')}${field('عدد الأشخاص','guests',r.guests,'number','min="1"')}${field('ملاحظات','notes',r.notes)}</form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ الحجز</button>`);$('#saveEntity').onclick=async()=>{const v=Object.fromEntries(new FormData($('#entityForm')).entries());if(!v.name.trim()||!v.date||!v.time)return toast('أكمل بيانات الحجز',true);Object.assign(r,{...v,guests:Number(v.guests||1)});if(!reservationId)state.data.reservations.push({...r,id:id('reservation')});closeModal();await persist('تم حفظ الحجز');render();};}
  function customerForm(customerId){const c=state.data.customers.find(x=>x.id===customerId)||{name:'',phone:'',notes:''};modal(customerId?'تعديل العميل':'إضافة عميل',`<form id="entityForm" class="form-grid">${field('اسم العميل','name',c.name)}${field('رقم الهاتف','phone',c.phone)}<label class="field full"><span>ملاحظات</span><textarea name="notes" rows="3">${esc(c.notes||'')}</textarea></label></form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ العميل</button>`);$('#saveEntity').onclick=async()=>{const v=Object.fromEntries(new FormData($('#entityForm')).entries());if(!v.name.trim())return toast('اكتب اسم العميل',true);Object.assign(c,v);if(!customerId)state.data.customers.push({...c,id:id('customer')});closeModal();await persist('تم حفظ العميل');render();};}
  function expenseForm(){modal('تسجيل مصروف',`<form id="entityForm" class="form-grid">${field('بند المصروف','title','','text')}${field('التصنيف','category','تشغيل')}${field('التاريخ','date',todayISO(),'date')}${field('المبلغ','amount','','number','min="0" step="0.01"')}<label class="field full"><span>ملاحظات</span><textarea name="notes" rows="2"></textarea></label></form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ المصروف</button>`);$('#saveEntity').onclick=async()=>{const v=Object.fromEntries(new FormData($('#entityForm')).entries());if(!v.title.trim()||Number(v.amount)<=0)return toast('أكمل بيانات المصروف',true);state.data.expenses.push({...v,id:id('expense'),amount:Number(v.amount)});closeModal();await persist('تم تسجيل المصروف');render();};}
  function staffForm(staffId){const e=state.data.employees.find(x=>x.id===staffId)||{name:'',role:'كاشير',pin:'',active:true};modal(staffId?'تعديل الموظف':'إضافة موظف',`<form id="entityForm" class="form-grid">${field('اسم الموظف','name',e.name)}${selectField('الدور','role',[{value:'مدير',label:'مدير'},{value:'مشرف',label:'مشرف'},{value:'كاشير',label:'كاشير'},{value:'مطبخ',label:'مطبخ'}],e.role)}${field('كود الموظف','pin',e.pin,'password')}<label class="check-field full"><input type="checkbox" name="active" ${e.active?'checked':''}> حساب نشط</label></form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ الموظف</button>`);$('#saveEntity').onclick=async()=>{const f=$('#entityForm'),v=Object.fromEntries(new FormData(f).entries());if(!v.name.trim()||!v.pin.trim())return toast('أدخل الاسم وكود الموظف',true);Object.assign(e,{name:v.name.trim(),role:v.role,pin:v.pin,active:f.elements.active.checked});if(!staffId)state.data.employees.push({...e,id:id('employee')});closeModal();await persist('تم حفظ الموظف');render();};}
  function viewOrder(orderId){const o=state.data.orders.find(x=>x.id===orderId);if(!o)return;modal(`فاتورة ${o.number}`,`<div class="receipt" id="receipt"><h2>${esc(state.data.settings.restaurantName)}</h2><p>${esc(o.number)} · ${fmtDate(o.createdAt)}</p><hr>${o.items.map(x=>`<div class="receipt-line"><span>${esc(x.name)} × ${x.qty}</span><b>${money(x.price*x.qty)}</b></div>`).join('')}<hr><div class="receipt-line"><span>الإجمالي</span><b>${money(o.total)}</b></div><p>${esc(state.data.settings.receiptFooter||'')}</p></div>`,'<button class="btn btn-outline" data-close-modal>إغلاق</button><button class="btn btn-primary" id="printReceipt">طباعة الفاتورة</button>');$('#printReceipt').onclick=()=>window.sufra.print();}
  async function makeBackup(){const r=await window.sufra.createBackup();toast('تم إنشاء النسخة: '+r.name);}
  async function restoreBackup(){if(!confirm('سيتم استبدال بيانات البرنامج بالنسخة المختارة. هل تريد المتابعة؟'))return;try{const r=await window.sufra.restoreBackup();if(r.canceled)return;state.data=await window.sufra.load();toast('تمت استعادة النسخة بنجاح');render();}catch(e){toast('فشلت الاستعادة: '+e.message,true);}}
  function exportReport(){const rows=[['رقم الطلب','التاريخ','الإجمالي','الدفع','الحالة'],...state.data.orders.map(o=>[o.number,o.createdAt,o.total,paymentName(o.payment),o.status])];const csv='\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='sufra-sales-report.csv';a.click();URL.revokeObjectURL(url);}

  boot().catch(error => { page.innerHTML = `<div class="error-screen"><h2>تعذر فتح بيانات البرنامج</h2><p>${esc(error.message)}</p><button class="btn btn-primary" onclick="location.reload()">إعادة المحاولة</button></div>`; });
})();
