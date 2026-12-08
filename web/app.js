'use strict';
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const money = n => `${Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ${esc(state.settings.currency || 'ج.م')}`;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const id = prefix => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const todayISO = () => new Date().toISOString().slice(0, 10);
  const fmtDate = value => value ? new Date(value).toLocaleString('ar-EG') : '—';
  const state = { page: 'dashboard', data: null, currentUser: null, category: 'all', cart: [], cartType: 'takeaway', cartTable: '', cartCaptain: '', captainTab: 'account', captainFrom: '', captainTo: '', captainShift: '', discount: 0, discountCode:'', search: '' };
  const titles = { captains: 'الكباتن وحساباتهم', dashboard: 'الرئيسية', pos: 'نقطة البيع', kitchen: 'شاشة المطبخ', orders: 'الطلبات والفواتير', tables: 'الطاولات', products: 'المنتجات والمنيو', inventory: 'المخزون', reservations: 'الحجوزات', customers: 'العملاء', reports: 'التقارير', expenses: 'المصروفات', staff: 'الموظفون', settings: 'الإعدادات والنسخ', shifts:'الورديات والخزينة', purchases:'المشتريات والموردون', materials:'المواد الخام والوصفات', couriers:'الدليفري والطيارون', returns:'المرتجعات', payments:'طرق الدفع والمحافظ', payroll:'الحضور والمرتبات', discounts:'الخصومات والعروض', roles:'الأدوار والصلاحيات', accounts:'حسابات العملاء والموردين', combos:'الكومبو والعروض المجمعة', costing:'تكلفة الوصفات', deleted:'المحذوفات والاستعادة', sales:'تقرير المبيعات بالفواتير', paymentsReport:'تقرير المدفوعات', refundsReport:'تقرير المرتجعات' };
  const page = $('#page');
  const modalRoot = $('#modalRoot');

  async function boot() {
    $('#today').textContent = new Date().toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    $('#nav').addEventListener('click', e => { const btn = e.target.closest('[data-page]'); if (btn) go(btn.dataset.page); });
    $('#quickBackup').addEventListener('click', makeBackup);
    modalRoot.addEventListener('click', e => { if (e.target.matches('[data-close-modal]')) closeModal(); });
    if (window.sufra.onMobileOrderUpdated) window.sufra.onMobileOrderUpdated(updateOrderFromMobile);
    if (window.sufra.onRemoteManagerUpdated) window.sufra.onRemoteManagerUpdated(async payload => {
      state.currentUser = await window.sufra.currentUser();
      if (!state.currentUser) {
        state.data = null;
        state.cart = [];
        page.innerHTML = '<div class="empty"><b>تم إيقاف حساب المدير أو تحديثه. سجّل الدخول ببيانات المدير الجديدة.</b></div>';
        showLogin('تم تحديث حساب المدير؛ استخدم بيانات الدخول الجديدة.');
        return;
      }
      state.data = await window.sufra.load();
      ensureAdvancedData();
      state.settings = state.data.settings;
      updateUserHeader();
      applyAccess();
      if (!canAccessPage(state.page)) state.page = 'dashboard';
      await render();
      toast('تم استلام تحديث حساب المدير من لوحة التحكم');
    });
    state.currentUser = await window.sufra.currentUser();
    if (!state.currentUser) { page.innerHTML = '<div class="empty"><b>تسجيل الدخول مطلوب</b></div>'; showLogin(); return; }
    await loadAuthenticatedApp();
  }
  async function loadAuthenticatedApp() {
    state.data = await window.sufra.load();
    ensureAdvancedData();
    state.settings = state.data.settings;
    updateUserHeader();
    applyAccess();
    if (!canAccessPage(state.page)) {
      const first = Array.from(document.querySelectorAll('.nav-item')).find(button => !button.hidden);
      state.page = first ? first.dataset.page : 'pos';
    }
    await render();
  }

  const PAGE_PERMISSION = {
    dashboard:'dashboard', pos:'pos', kitchen:'kitchen', orders:'orders',
    tables:'tables', products:'products', combos:'products', inventory:'inventory',
    reservations:'reservations', customers:'customers', reports:'reports', expenses:'expenses',
    staff:'manager-only', roles:'manager-only', settings:'settings', shifts:'shifts', purchases:'purchases',
    materials:'materials', couriers:'couriers', returns:'returns', payments:'payments',
    payroll:'payroll', discounts:'discounts', accounts:'accounts', costing:'products',
    sales:'reports', deleted:'roles', paymentsReport:'reports', refundsReport:'reports', captains:'captains'
  };
  function canAccessPage(name) {
    if (!state.currentUser) return false;
    const permissions = state.currentUser.permissions || [];
    return state.currentUser.isManager || permissions.includes('all') || permissions.includes(PAGE_PERMISSION[name] || name);
  }
  function applyAccess() {
    Array.from(document.querySelectorAll('.nav-item')).forEach(button => { button.hidden = !canAccessPage(button.dataset.page); });
    const quickBackup=$('#quickBackup');if(quickBackup)quickBackup.hidden=!(state.currentUser&&(state.currentUser.isManager||(state.currentUser.permissions||[]).includes('settings')));
    if (!canAccessPage(state.page)) {
      const next = Array.from(document.querySelectorAll('.nav-item')).find(button => !button.hidden);
      if (next) state.page = next.dataset.page;
    }
  }
  function updateUserHeader() {
    const chip = $('.user-chip');
    if (chip && state.currentUser) chip.innerHTML = '<div class="avatar">'+esc((state.currentUser.name || 'م').slice(0,1))+'</div><div><b>'+esc(state.currentUser.name)+'</b><small>'+esc(state.currentUser.role || 'موظف')+'</small></div>';
    const actions = $('.top-actions');
    if (actions && state.currentUser && !$('#logoutButton')) {
      const button = document.createElement('button');
      button.id = 'logoutButton'; button.className = 'btn btn-outline logout-button'; button.textContent = 'تسجيل الخروج';
      button.addEventListener('click', async () => {
        await window.sufra.logout(); state.currentUser = null; modalRoot.innerHTML = ''; showLogin();
      });
      actions.appendChild(button);
    }
  }
  function showLogin(errorText = '') {
    let selectedRole = 'manager';
    let activeField = 'code';
    modalRoot.innerHTML =
      '<div class="modal-backdrop auth-backdrop">' +
        '<form id="loginForm" class="modal auth-modal">' +
          '<div class="mc-login">' +
            '<div class="mc-role-row">' +
              '<button type="button" class="mc-role-button" data-login-role="waiter">الويتر</button>' +
              '<button type="button" class="mc-role-button" data-login-role="cashier">الكاشير</button>' +
              '<button type="button" class="mc-role-button selected" data-login-role="manager">المدير</button>' +
            '</div>' +
            '<div class="mc-brand"><div><span class="mc-brand-master">MASTER</span> <span class="mc-brand-cash">CASH</span></div><p>نظام كاشير وإدارة مطاعم</p></div>' +
            '<label class="mc-field"><span>اسم المستخدم</span><div class="mc-input-wrap"><span class="mc-input-icon">♙</span><input name="code" autocomplete="username" required placeholder="أدخل اسم المستخدم"><button type="button" class="mc-input-tool" data-focus-field="code" title="لوحة المفاتيح">⌨</button></div></label>' +
            '<label class="mc-field"><span>كلمة السر</span><div class="mc-input-wrap"><span class="mc-input-icon">▣</span><input name="password" type="password" autocomplete="current-password" required placeholder="••••••"><button type="button" class="mc-input-tool" data-focus-field="password" title="لوحة المفاتيح">⌨</button></div></label>' +
            '<p class="auth-error mc-login-error" id="loginError">' + esc(errorText) + '</p>' +
            '<div class="mc-login-actions"><button class="mc-login-submit" type="submit">دخول　↪</button><button class="mc-login-exit" type="button" id="exitLogin">خروج　⇥</button></div>' +
            '<div class="mc-keypad">' +
              '<button type="button" data-key="4">4</button><button type="button" data-key="3">3</button><button type="button" data-key="2">2</button><button type="button" data-key="1">1</button>' +
              '<button type="button" data-key="8">8</button><button type="button" data-key="7">7</button><button type="button" data-key="6">6</button><button type="button" data-key="5">5</button>' +
              '<button type="button" data-key="clear">C</button><button type="button" data-key="0">0</button><button type="button" data-key="focus-code">الكود</button><button type="button" data-key="9">9</button>' +
            '</div>' +
          '</div>' +
        '</form>' +
      '</div>';
    const form = $('#loginForm', modalRoot);
    const codeInput = form.elements.code;
    const passwordInput = form.elements.password;
    const focusField = field => {
      activeField = field;
      const target = field === 'code' ? codeInput : passwordInput;
      target.focus();
      target.dataset.active = 'true';
      (field === 'code' ? passwordInput : codeInput).dataset.active = 'false';
    };
    modalRoot.querySelectorAll('[data-login-role]').forEach(button => {
      button.addEventListener('click', () => {
        selectedRole = button.dataset.loginRole;
        modalRoot.querySelectorAll('[data-login-role]').forEach(item => item.classList.toggle('selected', item === button));
      });
    });
    codeInput.addEventListener('focus', () => { activeField = 'code'; });
    passwordInput.addEventListener('focus', () => { activeField = 'password'; });
    modalRoot.querySelectorAll('[data-focus-field]').forEach(button => button.addEventListener('click', () => focusField(button.dataset.focusField)));
    modalRoot.querySelectorAll('[data-key]').forEach(button => {
      button.addEventListener('click', () => {
        const key = button.dataset.key;
        if (key === 'focus-code') return focusField('code');
        const target = activeField === 'code' ? codeInput : passwordInput;
        if (key === 'clear') target.value = '';
        else target.value += key;
        target.dispatchEvent(new Event('input', { bubbles: true }));
        target.focus();
      });
    });
    $('#exitLogin', modalRoot).addEventListener('click', () => window.sufra.quit());
    form.onsubmit = async event => {
      event.preventDefault();
      const button = form.querySelector('.mc-login-submit');
      button.disabled = true;
      button.textContent = 'جارٍ التحقق…';
      try {
        const user = await window.sufra.login({ code: codeInput.value, password: passwordInput.value, role: selectedRole });
        state.currentUser = user;
        modalRoot.innerHTML = '';
        state.page = 'dashboard';
        await loadAuthenticatedApp();
      } catch (error) {
        $('#loginError', modalRoot).textContent = error.message || 'تعذر تسجيل الدخول';
        button.disabled = false;
        button.textContent = 'دخول　↪';
      }
    };
    focusField('code');
  }

  async function persist(message = 'تم الحفظ') {
    try { await window.sufra.save(state.data); state.currentUser = await window.sufra.currentUser(); updateUserHeader(); applyAccess(); toast(message); }
    catch (error) { toast('تعذر الحفظ: ' + error.message, true); }
  }
  function go(name) {
    if (!canAccessPage(name)) return toast('لا تملك صلاحية الدخول إلى هذه الشاشة', true);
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
  function paymentName(value) { return ({ cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة', credit: 'آجل', mixed: 'دفع مقسّم' })[value] || value || '—'; }
  function tableName(value) { return state.data.tables.find(t => t.id === value)?.name || 'سفري'; }
  function actionButton(text, action, idValue, cls = 'btn-light') { return `<button class="btn ${cls}" data-action="${action}" data-id="${esc(idValue)}">${text}</button>`; }

  async function render() {
    if (!state.data || !state.currentUser) return;
    $('#pageTitle').textContent = titles[state.page];
    const map = { captains: renderCaptains, dashboard: renderDashboard, pos: renderPOS, kitchen: renderKitchen, orders: renderOrders, tables: renderTables, products: renderProducts, inventory: renderInventory, reservations: renderReservations, customers: renderCustomers, reports: renderReports, expenses: renderExpenses, staff: renderStaff, settings: renderSettings, shifts:renderShifts, purchases:renderPurchases, materials:renderMaterials, couriers:renderCouriers, returns:renderReturns, payments:renderPayments, payroll:renderPayroll, discounts:renderDiscounts, roles:renderRoles, accounts:renderAccounts, combos:renderCombos, costing:renderCosting, deleted:renderDeleted, sales:renderSales, paymentsReport:renderPaymentsReport, refundsReport:renderRefundsReport };
    page.innerHTML = (map[state.page] || renderDashboard)();
    bindPage();
    if (state.page === 'settings') { loadPrinterOptions(); loadMobileStatus(); }
  }

  async function loadPrinterOptions() {
    const select = $('#printerName'); if (!select) return;
    const config = state.data.settings.printConfig || {};
    try {
      const printers = await window.sufra.listPrinters();
      select.innerHTML = '<option value="">الطابعة الافتراضية في ويندوز</option>' + printers.map(p => '<option value="'+esc(p.name)+'">'+esc(p.displayName)+(p.isDefault?' (افتراضية)':'')+'</option>').join('');
      if (config.printerName && !printers.some(p => p.name === config.printerName)) select.insertAdjacentHTML('beforeend','<option value="'+esc(config.printerName)+'">'+esc(config.printerName)+' (محفوظة سابقًا)</option>');
      select.value = config.printerName || '';
    } catch (error) { toast('تعذر قراءة الطابعات: '+error.message,true); }
  }



  function updateOrderFromMobile(payload) {
    if (!payload || !state.data) return;
    const order=state.data.orders.find(item=>item.id===payload.orderId);
    if(order) order.status=payload.status;
    if(payload.status==='served'&&payload.tableId) {
      const table=state.data.tables.find(item=>item.id===payload.tableId);
      if(table)table.status='available';
    }
    if(state.page==='orders'||state.page==='kitchen'||state.page==='tables'||state.page==='dashboard') render();
  }

  async function loadMobileStatus() {
    const info=$('#mobileAccessInfo'),badge=$('#mobileStatusBadge');
    if(!info||!badge)return;
    try {
      const status=await window.sufra.mobileStatus();
      badge.className='status '+(status.running?'green':'gray');
      badge.textContent=status.running?'يعمل':'متوقف';
      info.innerHTML=status.running&&status.urls.length
        ? '<b>افتح هذا العنوان من الهاتف المتصل بنفس شبكة المطعم:</b>'+status.urls.map(url=>'<div dir="ltr" style="margin:8px 0"><a href="'+esc(url)+'" target="_blank" rel="noreferrer">'+esc(url)+'</a></div>').join('')+'<small>الدخول يحتاج كود الموظف وكلمة المرور. اسمح للخدمة على الشبكات الخاصة في جدار حماية ويندوز، ولا تشارك الرابط خارج شبكة المطعم.</small>'
        : (status.running?'الخدمة تعمل، لكن الجهاز غير متصل بشبكة محلية بها عنوان IPv4. اتصل براوتر المطعم ثم حدّث الصفحة.':'الخدمة متوقفة حاليًا. فعّل الخيار ثم اضغط حفظ وتشغيل.');
    } catch(error) {
      badge.className='status red';badge.textContent='تعذر التحقق';
      info.textContent=error.message||'تعذر قراءة حالة خدمة الموبايل';
    }
  }
  async function stopMobileAccess() {
    try {
      await window.sufra.stopMobile();
      state.data.settings.mobileEnabled=false;
      await persist('تم إيقاف خدمة الموبايل');
      render();
    } catch(error){toast('تعذر إيقاف خدمة الموبايل: '+error.message,true);}
  }

  function renderDashboard() {
    const modules = [
      { page: 'purchases', label: 'المشتريات', icon: '▣', tone: 'blue' },
      { page: 'inventory', label: 'المخزون', icon: '⬡', tone: 'teal' },
      { page: 'shifts', label: 'الورديات', icon: '◷', tone: 'purple' },
      { page: 'couriers', label: 'الدليفري', icon: '♧', tone: 'violet' },
      { page: 'tables', label: 'الطاولات', icon: '▦', tone: 'green' },
      { page: 'products', label: 'التكويد', icon: '⬡', tone: 'red' },
      { page: 'orders', label: 'طلبات اليوم', icon: '▤', tone: 'orange' },
      { page: 'pos', label: 'المبيعات / الكاشير', icon: '🛒', tone: 'blue' },
      { action: 'quit-app', label: 'إغلاق البرنامج', icon: '⏻', tone: 'pink' },
      { page: 'settings', label: 'الإعدادات', icon: '⚙', tone: 'slate' },
      { page: 'reports', label: 'التقارير', icon: '▥', tone: 'orange' },
      { page: 'returns', label: 'المرتجعات', icon: '↶', tone: 'rose' },
      { page: 'expenses', label: 'المصروفات', icon: '▣', tone: 'slate' }
    ].filter(item => item.action || canAccessPage(item.page));
    const tiles = modules.map(item =>
      '<button class="mc-module-card" data-action="' + (item.action || ('go-' + item.page)) + '">' +
        '<span class="mc-module-icon ' + item.tone + '">' + item.icon + '</span>' +
        '<b>' + esc(item.label) + '</b>' +
      '</button>'
    ).join('');
    const todayOrders = state.data.orders.filter(o => (o.createdAt || '').slice(0, 10) === todayISO() && o.status !== 'canceled');
    const sales = todayOrders.reduce((n, o) => n + orderTotal(o), 0);
    const pending = state.data.orders.filter(o => ['new', 'preparing'].includes(o.status)).length;
    return '<div class="mc-dashboard-head"><div><h1>Master Cash</h1><p>نظام إدارة المطاعم</p></div><button class="btn btn-primary" data-action="go-pos">＋ طلب جديد</button></div>' +
      '<div class="mc-module-grid">' + tiles + '</div>' +
      '<div class="mc-bottom-stats">' +
        '<div><span>مبيعات اليوم</span><b>' + money(sales) + '</b></div>' +
        '<div><span>طلبات اليوم</span><b>' + todayOrders.length + '</b></div>' +
        '<div><span>طلبات تحتاج متابعة</span><b>' + pending + '</b></div>' +
      '</div>';
  }


  function itemAddonsForm(productId){
    const product=state.data.products.find(x=>x.id===productId);if(!product)return;
    const list=(product.addOns||[]).filter(x=>x.active!==false);
    const body=list.map((x,i)=>'<label class="check-field full"><input type="checkbox" name="addon" value="'+i+'"><span>'+esc(x.name)+' — '+money(x.price)+'</span></label>').join('')||'<p>لا توجد إضافات لهذا المنتج</p>';
    modal('إضافات '+esc(product.name),'<form id="itemAddonsForm" class="form-grid"><div class="notice-strip full"><span>i</span><div><b>'+esc(product.name)+'</b><small>السعر الأساسي '+money(product.price)+'</small></div></div>'+body+'</form>','<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="confirmAddons">إضافة للسلة</button>');
    $('#confirmAddons').onclick=()=>{const selected=Array.from($('#itemAddonsForm').querySelectorAll('input[name="addon"]:checked')).map(x=>list[Number(x.value)]).filter(Boolean);const extra=selected.reduce((n,x)=>n+Number(x.price||0),0);state.cart.push({cartId:id('line'),productId:product.id,name:product.name+(selected.length?' ('+selected.map(x=>x.name).join('، ')+')':''),price:Number(product.price||0)+extra,cost:Number(product.cost||0),qty:1,addOns:selected.map(x=>({id:x.id,name:x.name,price:Number(x.price||0)}))});closeModal();render();};
  }

  function renderPOS() {
    const cats = state.data.categories;
    const products = state.data.products.filter(p => p.active !== false && (state.category === 'all' || p.categoryId === state.category) && (!state.search || p.name.toLowerCase().includes(state.search.toLowerCase())));
    const subtotal = state.cart.reduce((n, x) => n + x.price * x.qty, 0);
    const discount = Math.min(subtotal, Math.max(0, Number(state.discount || 0)));
    const taxable = Math.max(0, subtotal - discount);
    const tax = taxable * Number(state.settings.taxRate || 0) / 100;
    const service = taxable * Number(state.settings.serviceRate || 0) / 100;
    const deliveryFee = state.cartType === 'delivery' ? Number(state.data.settings.deliveryFee || 0) : 0;
    const total = taxable + tax + service + deliveryFee;
    const fixedCaptain = state.data.captains.find(c => c.active !== false && (c.tableIds || []).includes(state.cartTable));
    const selectedCaptain = state.cartCaptain || fixedCaptain?.id || '';
    const cart = state.cart.length ? state.cart.map(x => `<div class="cart-row"><div class="cart-item"><b>${esc(x.name)}</b><small>${money(x.price)} للقطعة${x.addOns?.length?' · '+esc(x.addOns.map(a=>a.name).join('، ')):''}</small></div><div class="qty-control"><button data-action="qty-minus" data-id="${x.cartId||x.productId||x.comboId}">−</button><b>${x.qty}</b><button data-action="qty-plus" data-id="${x.cartId||x.productId||x.comboId}">＋</button></div><strong>${money(x.price * x.qty)}</strong><button class="remove" data-action="remove-cart" data-id="${x.cartId||x.productId||x.comboId}">×</button></div>`).join('') : `<div class="cart-empty"><div>▣</div><b>السلة فارغة</b><span>اختر المنتجات لإضافتها للطلب</span></div>`;
    return `<div class="page-heading"><div><h1>نقطة البيع</h1><p>أنشئ الطلب وأرسله للمطبخ مباشرة</p></div><span class="info-pill">● حفظ تلقائي محلي</span></div>
      <div class="pos-layout"><section class="menu-area"><div class="pos-toolbar"><input id="productSearch" class="search-input" placeholder="⌕ ابحث عن منتج..." value="${esc(state.search)}"><div class="category-tabs"><button class="${state.category === 'all' ? 'selected' : ''}" data-category="all">الكل</button>${cats.map(c => `<button class="${state.category === c.id ? 'selected' : ''}" data-category="${c.id}">${esc(c.name)}</button>`).join('')}</div></div>
      <div class="product-grid">${products.length ? products.map(p => `<button class="product-tile" data-action="add-cart" data-id="${p.id}"><span class="product-symbol">${esc(p.name.slice(0, 1))}</span><b>${esc(p.name)}</b><small>${esc(categoryName(p.categoryId))}</small><strong>${money(p.price)}</strong><em>المتاح ${Number(p.stock || 0)}</em></button>`).join('') : empty('لا توجد منتجات مطابقة')}</div><div class="product-grid">${state.data.combos.filter(x=>x.active!==false&&(!state.search||x.name.toLowerCase().includes(state.search.toLowerCase()))).map(x=>'<button class="product-tile" data-action="add-combo" data-id="'+x.id+'"><span class="product-symbol">★</span><b>'+esc(x.name)+'</b><small>عرض مجمع · '+x.items.length+' مكونات</small><strong>'+money(x.price)+'</strong></button>').join('')}</div></section>
      <aside class="cart-panel"><div class="cart-head"><div><h3>الطلب الحالي</h3><small>${state.cart.length} أصناف</small></div><button class="text-btn" data-action="clear-cart">تفريغ</button></div>
      <div class="order-type"><button class="${state.cartType === 'takeaway' ? 'active' : ''}" data-type="takeaway">سفري</button><button class="${state.cartType === 'dinein' ? 'active' : ''}" data-type="dinein">داخل المطعم</button><button class="${state.cartType === 'delivery' ? 'active' : ''}" data-type="delivery">دليفري</button></div>
      ${state.cartType === 'dinein' ? `<label class="field compact"><span>اختر الطاولة</span><select id="cartTable"><option value="">اختر طاولة</option>${state.data.tables.map(t => `<option value="${t.id}" ${state.cartTable === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label><label class="field compact"><span>الكابتن المسؤول</span><select id="cartCaptain"><option value="">بدون كابتن ثابت</option>${state.data.captains.filter(c=>c.active!==false).map(c=>`<option value="${c.id}" ${selectedCaptain===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}
      <div class="cart-lines">${cart}</div>
      <div class="cart-discount"><label>كود الخصم</label><div class="inline-add"><input id="discountCodeInput" placeholder="اكتب كود الخصم"><button class="btn btn-outline" data-action="apply-discount-code">تطبيق</button></div><small>${state.discountCode?'تم تطبيق: '+esc(state.discountCode):'أو أدخل قيمة خصم يدوية'}</small><input id="discountInput" type="number" min="0" value="${state.discount}"></div>
      <div class="totals"><div><span>الإجمالي قبل الخصم</span><b>${money(subtotal)}</b></div><div><span>الخصم</span><b>− ${money(discount)}</b></div><div><span>الضريبة والخدمة</span><b>${money(tax + service)}</b></div>${deliveryFee>0?`<div><span>رسوم التوصيل</span><b>${money(deliveryFee)}</b></div>`:'' }<div class="grand-total"><span>الإجمالي النهائي</span><strong>${money(total)}</strong></div></div>
      <button class="btn btn-primary checkout-btn" data-action="checkout" ${state.cart.length ? '' : 'disabled'}>تأكيد الطلب · ${money(total)}</button></aside></div>`;
  }

  function renderKitchen() {
    const list = state.data.orders.filter(o => ['new', 'preparing', 'ready'].includes(o.status)).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    return `<div class="page-heading"><div><h1>شاشة المطبخ</h1><p>متابعة الطلبات وتحريكها بين مراحل التجهيز</p></div><span class="info-pill">${list.length} طلب نشط</span></div><div class="kitchen-grid">${list.length ? list.map(o => `<article class="kitchen-card"><div class="kitchen-card-head"><div><b>${esc(o.number)}</b><small>${fmtDate(o.createdAt)}</small></div>${orderStatus(o.status)}</div><div class="kitchen-meta">${esc(o.type === 'dinein' ? tableName(o.tableId) : o.type === 'delivery' ? 'دليفري' : 'سفري')} · ${paymentName(o.payment)}</div><div class="kitchen-items">${o.items.map(x => `<div><span>${esc(x.name)}</span><b>× ${x.qty}</b></div>`).join('')}</div>${o.notes ? `<p class="order-note">${esc(o.notes)}</p>` : ''}<div class="kitchen-actions">${o.status === 'new' ? actionButton('بدء التجهيز', 'order-status', o.id, 'btn-warning') : ''}${o.status === 'preparing' ? actionButton('جاهز للتسليم', 'order-status', o.id, 'btn-success') : ''}${o.status === 'ready' ? actionButton('تم التسليم', 'order-status', o.id, 'btn-primary') : ''}</div></article>`).join('') : empty('لا توجد طلبات بالمطبخ', 'ستظهر الطلبات الجديدة هنا فور تأكيدها')}</div>`;
  }

  function renderOrders() {
    const list = [...state.data.orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return `<div class="page-heading"><div><h1>الطلبات والفواتير</h1><p>كل عمليات البيع المسجلة في النظام</p></div><button class="btn btn-primary" data-action="go-pos">＋ طلب جديد</button></div><div class="panel"><div class="panel-head"><div><h3>سجل الطلبات</h3><p>${list.length} عملية مسجلة</p></div><input class="search-input small-search" id="tableSearch" placeholder="ابحث برقم الفاتورة..."> </div><div class="table-wrap"><table><thead><tr><th>رقم الطلب</th><th>التاريخ</th><th>النوع</th><th>الأصناف</th><th>الدفع</th><th>الإجمالي</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>${list.length ? list.map(o => `<tr data-search-row="${esc(o.number)}"><td class="strong">${esc(o.number)}</td><td>${fmtDate(o.createdAt)}</td><td>${esc(o.type === 'dinein' ? tableName(o.tableId) : o.type === 'delivery' ? 'دليفري' : 'سفري')}</td><td>${o.items.reduce((n, x) => n + x.qty, 0)}</td><td>${paymentName(o.payment)}</td><td class="strong">${money(o.total)}</td><td>${orderStatus(o.status)}</td><td class="actions">${o.status !== 'canceled' ? actionButton('تعديل', 'edit-order', o.id) : ''}${actionButton('عرض', 'view-order', o.id)}${o.status !== 'canceled' ? actionButton('إلغاء', 'cancel-order', o.id, 'btn-danger-light') : ''}</td></tr>`).join('') : `<tr><td colspan="8">${empty('لا توجد فواتير')}</td></tr>`}</tbody></table></div></div>`;
  }

  function renderTables() {
    const groups=state.data.halls.map(h=>({hall:h,tables:state.data.tables.filter(t=>t.hallId===h.id)}));
    const unassigned=state.data.tables.filter(t=>!state.data.halls.some(h=>h.id===t.hallId));
    if(unassigned.length)groups.push({hall:{name:'بدون صالة'},tables:unassigned});
    const body=groups.map(g=>'<section class="panel"><div class="panel-head"><div><h3>'+esc(g.hall.name)+'</h3><p>'+g.tables.length+' طاولة</p></div></div><div class="table-cards">'+g.tables.map(t=>'<article class="table-card '+t.status+'"><div class="table-icon">▦</div><div><b>'+esc(t.name)+'</b><small>'+t.seats+' مقاعد</small></div><span class="status '+(t.status==='occupied'?'orange':'green')+'">'+(t.status==='occupied'?'مشغولة':'متاحة')+'</span><div class="table-card-actions">'+actionButton(t.status==='occupied'?'تحديد متاحة':'تحديد مشغولة','toggle-table',t.id)+actionButton('تعديل','edit-table',t.id)+'</div></article>').join('')+'</div></section>').join('');
    return '<div class="page-heading"><div><h1>الصالات والطاولات</h1><p>تقسيم الطاولات حسب الصالة ومتابعة الإشغال</p></div><div class="heading-actions"><button class="btn btn-outline" data-action="add-hall">＋ صالة</button><button class="btn btn-primary" data-action="add-table">＋ طاولة</button></div></div>'+body;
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
    return `<div class="page-heading"><div><h1>الإعدادات والنسخ</h1><p>بيانات المطعم وإعدادات الفاتورة وحماية البيانات</p></div></div><div class="settings-grid"><section class="panel"><div class="panel-head"><div><h3>إعدادات المطعم</h3><p>تظهر هذه البيانات في الفواتير</p></div></div><form id="settingsForm" class="form-grid">${field('اسم المطعم','restaurantName',state.data.settings.restaurantName)}${field('العملة','currency',state.data.settings.currency)}${field('الضريبة %','taxRate',state.data.settings.taxRate,'number','min="0" max="100" step="0.1"')}${field('الخدمة %','serviceRate',state.data.settings.serviceRate,'number','min="0" max="100" step="0.1"')}${field('رسوم التوصيل','deliveryFee',state.data.settings.deliveryFee||0,'number','min="0" step="0.01"')}<label class="field full"><span>عبارة أسفل الفاتورة</span><input name="receiptFooter" value="${esc(state.data.settings.receiptFooter||'')}"></label><label class="check-field full"><input type="checkbox" name="allowNegativeStock" ${state.data.settings.allowNegativeStock?'checked':''}> السماح بإتمام البيع عند نفاد المخزون</label><div class="form-actions full"><button class="btn btn-primary">حفظ الإعدادات</button></div></form></section><section class="panel"><div class="panel-head"><div><h3>النسخ الاحتياطي</h3><p>احفظ نسخة من بياناتك أو استعد نسخة سابقة</p></div></div><div class="backup-actions"><button class="btn btn-primary" data-action="make-backup">إنشاء نسخة احتياطية الآن</button><button class="btn btn-outline" data-action="restore-backup">استعادة نسخة من ملف</button><button class="btn btn-outline" data-action="show-folder">فتح مجلد البيانات</button></div><div class="backup-note">تُحفظ قاعدة بيانات المطعم في ملف محلي بجانب البرنامج عند تشغيل النسخة المحمولة.</div></section></div><section class="panel info-panel"><div class="panel-head"><div><h3>حول النظام</h3><p>نسخة مستقلة تعمل محليًا</p></div><span class="status green">مستقل</span></div><div class="about-grid"><div><span>التفعيل</span><b>غير مطلوب</b></div><div><span>واتساب</span><b>غير مستخدم</b></div><div><span>الاتصال بالإنترنت</span><b>غير مطلوب</b></div><div><span>تخزين البيانات</span><b>على الجهاز</b></div></div></section><section class="panel printer-panel"><div class="panel-head"><div><h3>إعدادات الطباعة</h3><p>اختيار طابعة الفواتير وطريقة الإخراج</p></div></div><form id="printerSettingsForm" class="form-grid"><label class="field full"><span>الطابعة</span><select name="printerName" id="printerName"><option value="">الطابعة الافتراضية في ويندوز</option></select></label><label class="field"><span>عدد النسخ</span><input name="copies" type="number" min="1" max="10" value="${(state.data.settings.printConfig||{}).copies||1}"></label><label class="field"><span>حجم الورق</span><select name="paperSize"><option value="A4" ${(state.data.settings.printConfig||{}).paperSize==='A4'?'selected':''}>A4</option><option value="A5" ${(state.data.settings.printConfig||{}).paperSize==='A5'?'selected':''}>A5</option><option value="58mm" ${(state.data.settings.printConfig||{}).paperSize==='58mm'?'selected':''}>حراري 58 مم</option><option value="80mm" ${((state.data.settings.printConfig||{}).paperSize==='80mm'||!(state.data.settings.printConfig||{}).paperSize)?'selected':''}>حراري 80 مم</option><option value="Letter" ${(state.data.settings.printConfig||{}).paperSize==='Letter'?'selected':''}>Letter</option></select></label><label class="check-field full"><input type="checkbox" name="silentPrint" ${(state.data.settings.printConfig||{}).silentPrint?'checked':''}> الطباعة المباشرة دون نافذة اختيار الطابعة</label><div class="form-actions full"><button class="btn btn-primary">حفظ إعدادات الطباعة</button></div></form><div class="backup-note">الطباعة المباشرة تحتاج اختيار طابعة مثبتة على ويندوز. عند إلغاء الخيار ستظهر نافذة الطباعة المعتادة.</div></section><section class="panel mobile-access-panel"><div class="panel-head"><div><h3>الدخول من الموبايل على شبكة المطعم</h3><p>متابعة الطلبات والمطبخ من أي هاتف على نفس شبكة Wi-Fi</p></div><span id="mobileStatusBadge" class="status gray">متوقف</span></div><form id="mobileSettingsForm" class="form-grid"><label class="check-field full"><input type="checkbox" name="mobileEnabled" ${state.data.settings.mobileEnabled?'checked':''}> تفعيل شاشة الموبايل عند تشغيل البرنامج</label><label class="field"><span>رقم المنفذ</span><input name="mobilePort" type="number" min="1024" max="65535" value="${state.data.settings.mobilePort||17777}"></label><div class="form-actions full"><button class="btn btn-primary">حفظ وتشغيل الإعدادات</button><button class="btn btn-outline" type="button" data-action="mobile-stop">إيقاف خدمة الموبايل</button></div></form><div id="mobileAccessInfo" class="backup-note">جارٍ التحقق من حالة الخدمة…</div></section>`;
  }

  function bindPage() {
    page.onclick = handleClick;
    page.oninput = e => {
      if (e.target.id === 'productSearch') { state.search = e.target.value; const start = e.target.selectionStart; const pos = e.target.selectionEnd; const containers = $$('.product-grid'); const products = state.data.products.filter(p=>p.active!==false&&(state.category==='all'||p.categoryId===state.category)&&p.name.toLowerCase().includes(state.search.toLowerCase())); if(containers[0])containers[0].innerHTML=products.length?products.map(p=>`<button class="product-tile" data-action="add-cart" data-id="${p.id}"><span class="product-symbol">${esc(p.name.slice(0,1))}</span><b>${esc(p.name)}</b><small>${esc(categoryName(p.categoryId))}</small><strong>${money(p.price)}</strong><em>المتاح ${Number(p.stock||0)}</em></button>`).join(''):empty('لا توجد منتجات مطابقة'); const combos=state.data.combos.filter(x=>x.active!==false&&x.name.toLowerCase().includes(state.search.toLowerCase())); if(containers[1])containers[1].innerHTML=combos.map(x=>'<button class="product-tile" data-action="add-combo" data-id="'+x.id+'"><span class="product-symbol">★</span><b>'+esc(x.name)+'</b><small>عرض مجمع · '+x.items.length+' مكونات</small><strong>'+money(x.price)+'</strong></button>').join(''); e.target.focus(); e.target.setSelectionRange(start,pos); }
      if (e.target.id === 'tableSearch') { const q=e.target.value.toLowerCase(); $$('[data-search-row]').forEach(r=>r.hidden=!r.dataset.searchRow.toLowerCase().includes(q)); }
    };
    page.onchange = e => {
      if (e.target.id === 'cartTable') { state.cartTable = e.target.value; state.cartCaptain = state.data.captains.find(c=>c.active!==false&&(c.tableIds||[]).includes(state.cartTable))?.id || ''; render(); }
      if (e.target.id === 'cartCaptain') state.cartCaptain = e.target.value;
      if (e.target.dataset.captainFilter === 'from') { state.captainFrom=e.target.value; render(); }
      if (e.target.dataset.captainFilter === 'to') { state.captainTo=e.target.value; render(); }
      if (e.target.name === 'captainShift') { state.captainShift=e.target.value; render(); }
      if (e.target.id === 'discountInput') { state.discount=Math.max(0,Number(e.target.value)||0); state.discountCode=''; render(); }
    };
    page.onsubmit = async e => {
      e.preventDefault(); const form=e.target; const values=Object.fromEntries(new FormData(form).entries());
      if(form.id==='settingsForm'){Object.assign(state.data.settings,values,{taxRate:Number(values.taxRate||0),serviceRate:Number(values.serviceRate||0),allowNegativeStock:form.elements.allowNegativeStock.checked});await persist('تم حفظ إعدادات المطعم');render();}else if(form.id==='printerSettingsForm'){state.data.settings.printConfig={printerName:values.printerName||'',copies:Math.max(1,Math.min(10,Number(values.copies)||1)),paperSize:values.paperSize||'80mm',silentPrint:form.elements.silentPrint.checked};await persist('تم حفظ إعدادات الطباعة');render();}else if(form.id==='mobileSettingsForm'){const port=Math.trunc(Number(values.mobilePort)||17777);if(port<1024||port>65535)return toast('رقم المنفذ يجب أن يكون بين 1024 و65535',true);state.data.settings.mobilePort=port;state.data.settings.mobileEnabled=form.elements.mobileEnabled.checked;await persist('تم حفظ إعدادات الموبايل');try{if(state.data.settings.mobileEnabled){const result=await window.sufra.startMobile(port);toast('تم تشغيل خدمة الموبايل');if(result.urls.length)toast('عنوان الهاتف: '+result.urls[0]+'/mobile');}else await window.sufra.stopMobile();render();}catch(error){state.data.settings.mobileEnabled=false;await persist('تم حفظ الإعدادات مع إيقاف خدمة الموبايل');toast('تعذر تشغيل الخدمة: '+error.message,true);render();}}
    };
  }

  async function handleClick(e) {
    const captainTab=e.target.closest('[data-captain-tab]');if(captainTab){state.captainTab=captainTab.dataset.captainTab;render();return;}
    const cat=e.target.closest('[data-category]'); if(cat){state.category=cat.dataset.category;render();return;}
    const type=e.target.closest('[data-type]'); if(type){state.cartType=type.dataset.type;render();return;}
    const btn=e.target.closest('[data-action]'); if(!btn)return;
    const action=btn.dataset.action, key=btn.dataset.id;
    if(action==='mobile-stop')return stopMobileAccess();
    if(action==='quit-app')return window.sufra.quit();
    if(action.startsWith('go-')){const target=action.slice(3);if(PAGE_PERMISSION[target]!==undefined)return go(target);}
    if(action==='go-pos')return go('pos'); if(action==='go-materials')return go('materials'); if(action==='go-orders')return go('orders'); if(action==='go-kitchen')return go('kitchen'); if(action==='go-products')return go('products'); if(action==='go-inventory')return go('inventory'); if(action==='go-settings')return go('settings');
    if(action==='add-cart') { const p=state.data.products.find(x=>x.id===key); if(!p)return; if((p.addOns||[]).length)return itemAddonsForm(p.id); const line=state.cart.find(x=>x.productId===key&&!x.addOns?.length); if(line)line.qty++;else state.cart.push({cartId:id('line'),productId:p.id,name:p.name,price:Number(p.price),cost:Number(p.cost||0),qty:1,addOns:[]});render();return; }
    if(action==='add-combo'){const combo=state.data.combos.find(x=>x.id===key&&x.active!==false);if(!combo)return;const line=state.cart.find(x=>x.comboId===key);if(line)line.qty++;else state.cart.push({cartId:id('line'),comboId:combo.id,name:combo.name,price:Number(combo.price||0),cost:combo.items.reduce((n,it)=>n+Number(state.data.products.find(p=>p.id===it.productId)?.cost||0)*Number(it.quantity||0),0),qty:1,comboItems:combo.items.map(it=>({...it}))});render();return;}
    if(action==='qty-plus'||action==='qty-minus'){const line=state.cart.find(x=>x.cartId===key||x.productId===key||x.comboId===key);if(line){line.qty+=action==='qty-plus'?1:-1;if(line.qty<1)state.cart=state.cart.filter(x=>x!==line);}return render();}
    if(action==='remove-cart'){state.cart=state.cart.filter(x=>x.cartId!==key&&x.productId!==key&&x.comboId!==key);return render();}
    if(action==='clear-cart'){state.cart=[];state.discount=0;state.discountCode='';return render();}
    if(action==='checkout')return checkout();
    if(action==='order-status') {const o=state.data.orders.find(x=>x.id===key);if(!o)return;o.status=({new:'preparing',preparing:'ready',ready:'served'})[o.status]||o.status;if(o.status==='served'&&o.tableId){const t=state.data.tables.find(x=>x.id===o.tableId);if(t)t.status='available';}await persist('تم تحديث حالة الطلب');return render();}
    if(action==='cancel-order'){const o=state.data.orders.find(x=>x.id===key);if(o&&confirm('إلغاء الطلب وإرجاع الكميات إلى المخزون؟')){logManagerAction('order-cancel','إلغاء طلب/فاتورة: '+o.number,o.id);o.status='canceled';o.items.forEach(i=>{const remaining=Math.max(0,Number(i.qty||0)-Number(i.returnedQuantity||0));if(remaining>0)applyStockChange({...i,qty:remaining},1);});if(o.tableId){const t=state.data.tables.find(x=>x.id===o.tableId);if(t)t.status='available';}await persist('تم إلغاء الطلب');render();}return;}
    if(action==='view-order')return viewOrder(key);
    if(action==='edit-order')return editOrderForm(key);
    if(action==='apply-discount-code')return applyDiscountCode();
    if(action==='restore-record')return restoreDeletedRecord(key);
    if(action==='add-recipe')return recipeForm();
    if(action==='add-product')return productForm(); if(action==='edit-product')return productForm(key); if(action==='delete-product'){const p=state.data.products.find(x=>x.id===key);if(p&&confirm(`نقل المنتج ${p.name} إلى المحذوفات؟`)){logManagerAction('product-delete','حذف منتج: '+p.name,p.id);archiveDeletedRecord('products',p);state.data.products=state.data.products.filter(x=>x.id!==key);await persist('تم نقل المنتج إلى المحذوفات');render();}return;}
    if(action==='manage-categories')return categoriesForm();
    if(action==='add-table')return tableForm();if(action==='edit-table')return tableForm(key);if(action==='add-hall')return hallForm();if(action==='toggle-table'){const t=state.data.tables.find(x=>x.id===key);if(t){t.status=t.status==='occupied'?'available':'occupied';await persist('تم تحديث حالة الطاولة');render();}return;}
    if(action==='stock-adjust')return stockForm();if(action==='stock-one')return stockForm(key);
    if(action==='add-reservation')return reservationForm();if(action==='edit-reservation')return reservationForm(key);if(action==='delete-reservation'){const r=state.data.reservations.find(x=>x.id===key);if(r)archiveDeletedRecord('reservations',r);state.data.reservations=state.data.reservations.filter(x=>x.id!==key);await persist('تم نقل الحجز إلى المحذوفات');render();return;}
    if(action==='add-customer')return customerForm();if(action==='edit-customer')return customerForm(key);if(action==='delete-customer'){const r=state.data.customers.find(x=>x.id===key);if(r)archiveDeletedRecord('customers',r);state.data.customers=state.data.customers.filter(x=>x.id!==key);await persist('تم نقل العميل إلى المحذوفات');render();return;}
    if(action==='add-expense')return expenseForm();if(action==='delete-expense'){const r=state.data.expenses.find(x=>x.id===key);if(r)archiveDeletedRecord('expenses',r);state.data.expenses=state.data.expenses.filter(x=>x.id!==key);await persist('تم نقل المصروف إلى المحذوفات');render();return;}
    if(action==='add-staff')return staffForm();if(action==='edit-staff')return staffForm(key);if(action==='delete-staff'){const r=state.data.employees.find(x=>x.id===key);if(r&&r.id!=='e-admin')archiveDeletedRecord('employees',r);state.data.employees=state.data.employees.filter(x=>x.id!==key);await persist('تم نقل الموظف إلى المحذوفات');render();return;}
    if(action==='make-backup')return makeBackup();if(action==='restore-backup')return restoreBackup();if(action==='show-folder'){await window.sufra.showDataFolder();return;}
    if(action==='export-report'||action==='export-sales')return exportReport();
    if(action==='export-refunds')return exportRefundReport();
    if(action==='open-shift')return openShiftForm();
    if(action==='close-shift')return closeShiftForm();
    if(action==='add-supplier')return supplierForm();
    if(action==='edit-supplier')return supplierForm(key);
    if(action==='add-purchase')return purchaseForm();
    if(action==='add-material')return materialForm();
    if(action==='adjust-material')return materialAdjustmentForm(key);
    if(action==='captain-account')return showCaptainAccount(key);
    if(action==='captains-print')return window.sufra.print({...state.data.settings.printConfig||{},paperSize:'A4',html:printDocument('حساب الكباتن',$('#page').innerHTML)});
    if(action==='add-captain')return captainForm();if(action==='edit-captain')return captainForm(key);if(action==='toggle-captain'){const c=state.data.captains.find(x=>x.id===key);if(c){c.active=c.active===false;await persist('تم تحديث حالة الكابتن');render();}return;}
    if(action==='add-courier')return courierForm();
    if(action==='assign-delivery')return assignDeliveryForm(key);
    if(action==='add-return')return returnForm();
    if(action==='add-payment-method')return paymentMethodForm();
    if(action==='wallet-movement')return walletMovementForm();
    if(action==='record-attendance')return attendanceForm();
    if(action==='record-payroll')return payrollForm();
    if(action==='add-discount')return discountForm();
    if(action==='add-role')return roleForm();
    if(action==='edit-role')return roleForm(key);
    if(action==='delete-role'){const role=state.data.roles.find(x=>x.id===key);if(!role)return;if(state.data.employees.some(e=>e.role===role.name))return toast('لا يمكن حذف دور مرتبط بموظفين',true),false;if(role.id==='role-manager'||role.id==='r-manager')return toast('لا يمكن حذف دور المدير الأساسي',true);if(confirm('حذف الدور؟')){state.data.roles=state.data.roles.filter(x=>x.id!==key);await persist('تم حذف الدور');render();}return;}
    if(action==='add-combo')return comboForm();if(action==='edit-combo')return comboForm(key);if(action==='delete-combo'){if(confirm('حذف الكومبو؟')){state.data.combos=state.data.combos.filter(x=>x.id!==key);await persist('تم حذف الكومبو');render();}return;}
    if(action==='receive-customer')return customerReceiptForm();
    if(action==='pay-supplier')return supplierPaymentForm();
  }


  function stockRequirementsForItem(line){
    const parts=line.comboItems||[{productId:line.productId,quantity:1}],requirements=[];
    for(const part of parts){
      const product=state.data.products.find(p=>p.id===part.productId);if(!product)continue;
      const qty=Number(part.quantity||1)*Number(line.qty||1);
      if(product.inventoryType==='none')continue;
      const recipeRows=product.inventoryType==='recipe'?state.data.recipes.filter(r=>r.productId===product.id):[];
      if(recipeRows.length){
        for(const recipe of recipeRows){
          const material=state.data.rawMaterials.find(m=>m.id===recipe.materialId);
          if(material)requirements.push({kind:'material',item:material,amount:Number(recipe.quantity||0)*qty});
        }
      }else requirements.push({kind:'product',item:product,amount:qty});
    }
    return requirements;
  }
  function applyStockChange(line,direction){
    for(const requirement of stockRequirementsForItem(line)){
      const item=requirement.item;
      item.stock=Math.max(0,Number(item.stock||0)+(direction*requirement.amount));
    }
  }


  function createInstallmentSchedule(order, count, firstDate){
    const n=Math.max(1,Math.min(36,Math.floor(Number(count)||1)));
    const due=Number(order.due||0);if(due<=0)return;
    const start=new Date((firstDate||todayISO())+'T12:00:00');
    let allocated=0;
    for(let i=0;i<n;i++){
      const amount=i===n-1?Math.round((due-allocated)*100)/100:Math.round((due/n)*100)/100;
      allocated+=amount;
      const date=new Date(start);date.setMonth(date.getMonth()+i);
      state.data.installments.push({id:id('installment'),orderId:order.id,customerId:order.customerId,number:i+1,count:n,amount,paidAmount:0,paid:false,dueDate:date.toISOString().slice(0,10),createdAt:new Date().toISOString()});
    }
  }

  async function checkout() {
    if(!state.cart.length)return toast('أضف منتجات للطلب أولاً',true);
    if(state.cartType==='dinein'&&!state.cartTable)return toast('اختر الطاولة أولاً',true);
    const subtotal=state.cart.reduce((n,x)=>n+x.price*x.qty,0), discount=Math.min(subtotal,state.discount), taxable=subtotal-discount;
    const tax=taxable*Number(state.data.settings.taxRate||0)/100,service=taxable*Number(state.data.settings.serviceRate||0)/100,deliveryFee=state.cartType==='delivery'?Number(state.data.settings.deliveryFee||0):0,total=taxable+tax+service+deliveryFee;
    const methodOptions=state.data.paymentMethods.filter(x=>x.active!==false).map(x=>({value:x.kind,label:x.name})).filter((x,i,a)=>a.findIndex(y=>y.value===x.value)===i);
    const options=methodOptions.concat([{value:'credit',label:'آجل / على الحساب'},{value:'mixed',label:'دفع مقسّم على أكثر من وسيلة'}]);
    modal('تأكيد الدفع',`<form id="checkoutForm" class="form-grid">${selectField('طريقة الدفع','payment',options,'cash')}${selectField('العميل','customerId',[{value:'',label:'عميل نقدي'},...state.data.customers.map(c=>({value:c.id,label:c.name}))],'') }${field('المبلغ المدفوع الآن','paidAmount',total,'number','min="0" step="0.01"')}${field('عدد الأقساط عند البيع الآجل','installmentCount','1','number','min="1" max="36" step="1')}${field('تاريخ أول استحقاق','firstDueDate',todayISO(),'date')}${state.cartType==='delivery'?field('اسم مستلم الطلب','deliveryCustomer','')+field('رقم هاتف المستلم','deliveryPhone','')+field('عنوان التوصيل','deliveryAddress',''):''}<div class="form-section-title full" id="mixedPaymentHeading" hidden>تفصيل وسائل الدفع</div><div class="mixed-payment-grid full" id="mixedPaymentFields" hidden>${[1,2,3].map(n=>'<div class="mixed-payment-row">'+selectField('وسيلة '+n,'method'+n,methodOptions,methodOptions[0]?.value||'cash')+field('المبلغ '+n,'amount'+n,'0','number','min="0" step="0.01"')+'</div>').join('')}</div><label class="field full"><span>ملاحظات للمطبخ</span><textarea name="notes" rows="2"></textarea></label><div class="checkout-total full"><span>الإجمالي المستحق</span><strong>${money(total)}</strong></div></form>`,`<button class="btn btn-outline" data-close-modal>رجوع</button><button class="btn btn-primary" id="confirmCheckout">تأكيد وحفظ الطلب</button>`);
    $('#checkoutForm').elements.payment.addEventListener('change',event=>{const split=event.target.value==='mixed',credit=event.target.value==='credit';$('#mixedPaymentFields').hidden=!split;$('#mixedPaymentHeading').hidden=!split;const paidField=$('#checkoutForm').elements.paidAmount;if(credit)paidField.value='0';else if(split){paidField.value='0';$('#checkoutForm').elements.amount1.value=String(total);}else paidField.value=String(total);});
    $('#confirmCheckout').onclick=async()=>{
      const form=$('#checkoutForm'),v=Object.fromEntries(new FormData(form).entries());
      if(!state.data.settings.allowNegativeStock){for(const line of state.cart){for(const requirement of stockRequirementsForItem(line)){if(Number(requirement.item.stock||0)<requirement.amount)return toast('الكمية غير كافية: '+requirement.item.name,true);}}}
      const number='SF-'+String(state.data.orders.length+1).padStart(5,'0');
      const paymentBreakdown=v.payment==='mixed'?[1,2,3].map(n=>({method:v['method'+n],amount:Math.max(0,Number(v['amount'+n]||0))})).filter(x=>x.amount>0):[];
      const paid=v.payment==='credit'?Math.min(total,Math.max(0,Number(v.paidAmount||0))):v.payment==='mixed'?paymentBreakdown.reduce((n,x)=>n+x.amount,0):total;
      if(v.payment==='mixed'&&(paid<=0||paid>total+0.001))return toast('تحقق من مجموع الدفعات؛ يجب ألا يتجاوز إجمالي الفاتورة',true);
      if(paid<total&&!v.customerId)return toast('اختر العميل لتسجيل المبلغ المتبقي على الحساب',true);
      if(v.payment==='credit'&&paid<total&&!v.customerId)return toast('اختر العميل لتسجيل المبلغ المتبقي على الحساب',true);
      const activeShift=state.data.shifts.find(x=>!x.closedAt);const assignedCaptain=state.data.captains.find(c=>c.active!==false&&(c.tableIds||[]).includes(state.cartTable));const selectedCaptain=state.data.captains.find(c=>c.id===(state.cartCaptain||assignedCaptain?.id));const order={id:id('order'),number,createdAt:new Date().toISOString(),shiftId:activeShift?.id||'',type:state.cartType,tableId:state.cartType==='dinein'?state.cartTable:'',captainId:state.cartType==='dinein'?(selectedCaptain?.id||''):'',captainName:state.cartType==='dinein'?(selectedCaptain?.name||''):'',deliveryFee:deliveryFee||0,items:state.cart.map(x=>({...x})),subtotal,discount,tax,service,total,paid,due:Math.max(0,total-paid),payment:v.payment,paymentBreakdown,customerId:v.customerId||'',deliveryCustomer:v.deliveryCustomer||'',deliveryPhone:v.deliveryPhone||'',deliveryAddress:v.deliveryAddress||'',notes:v.notes||'',discountCode:state.discountCode||'',status:'new'};
      state.data.orders.push(order);if(order.due>0)createInstallmentSchedule(order,v.installmentCount,v.firstDueDate);order.items.forEach(i=>applyStockChange(i,-1));
      if(paid>0){const parts=v.payment==='mixed'?paymentBreakdown:[{method:v.payment,amount:paid}];for(const part of parts){const walletKind=part.method==='card'||part.method==='online'?'bank':part.method==='wallet'||part.method==='electronic'?'electronic':'cash';const wallet=state.data.wallets.find(x=>x.kind===walletKind)||state.data.wallets[0];if(wallet){wallet.balance=Number(wallet.balance||0)+part.amount;state.data.walletTransactions.push({id:id('wallet-tx'),walletId:wallet.id,kind:'deposit',amount:part.amount,reason:'تحصيل الفاتورة '+number+' — '+paymentName(part.method),createdAt:new Date().toISOString()});}}}
      if(order.tableId){const t=state.data.tables.find(x=>x.id===order.tableId);if(t)t.status='occupied';}
      state.cart=[];state.discount=0;state.discountCode='';state.cartTable='';state.cartCaptain='';state.cartType='takeaway';closeModal();await persist(`تم حفظ الطلب ${number}`);go('kitchen');
    };
  }

  function productForm(productId) {
    const p=state.data.products.find(x=>x.id===productId)||{name:'',categoryId:state.data.categories[0]?.id||'',price:0,cost:0,stock:0,inventoryType:'stock',active:true};
    modal(productId?'تعديل المنتج':'إضافة منتج',`<form id="entityForm" class="form-grid">${field('اسم المنتج','name',p.name)}${selectField('التصنيف','categoryId',state.data.categories.map(c=>({value:c.id,label:c.name})),p.categoryId)}${field('سعر البيع','price',p.price,'number','min="0" step="0.01"')}${field('تكلفة الشراء','cost',p.cost,'number','min="0" step="0.01"')}${selectField('إدارة المخزون','inventoryType',[{value:'stock',label:'حسب مخزون المنتج'},{value:'recipe',label:'حسب الوصفة والمواد الخام'},{value:'none',label:'بدون متابعة مخزون'}],p.inventoryType||'stock')}${field('الكمية الحالية','stock',p.stock,'number','min="0" step="1"')}<label class="field full"><span>الإضافات الاختيارية (اسم|السعر في كل سطر)</span><textarea name="addOnsText" rows="3">${esc((p.addOns||[]).map(a=>a.name+'|'+Number(a.price||0)).join('\n'))}</textarea></label><label class="check-field full"><input type="checkbox" name="active" ${p.active!==false?'checked':''}> المنتج نشط ويظهر في نقطة البيع</label></form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ المنتج</button>`);
    $('#saveEntity').onclick=async()=>{const f=$('#entityForm'),v=Object.fromEntries(new FormData(f).entries());if(!v.name?.trim())return toast('اكتب اسم المنتج',true);const obj={...p,name:v.name.trim(),categoryId:v.categoryId,price:Number(v.price||0),cost:Number(v.cost||0),stock:Number(v.stock||0),inventoryType:v.inventoryType||'stock',addOns:String(v.addOnsText||'').split(/\r?\n/).map(line=>{const x=line.trim().split('|');return {id:id('addon'),name:(x[0]||'').trim(),price:Math.max(0,Number(x[1]||0))};}).filter(x=>x.name),active:f.elements.active.checked};if(productId){logManagerAction('product-edit','تعديل منتج: '+obj.name,productId);Object.assign(p,obj);}else{const newProduct={...obj,id:id('product')};state.data.products.push(newProduct);logManagerAction('product-add','إضافة منتج: '+obj.name,newProduct.id);}closeModal();await persist('تم حفظ المنتج');render();};
  }
  function categoriesForm(){modal('إدارة التصنيفات',`<div class="category-manage">${state.data.categories.map(c=>`<div><b>${esc(c.name)}</b><button class="btn btn-danger-light" data-remove-category="${c.id}">حذف</button></div>`).join('')}<form id="categoryForm" class="inline-add"><input name="name" placeholder="اسم التصنيف الجديد"><button class="btn btn-primary">إضافة</button></form></div>`,'<button class="btn btn-outline" data-close-modal>إغلاق</button>');$('#categoryForm').onsubmit=async e=>{e.preventDefault();const name=new FormData(e.target).get('name').trim();if(!name)return;state.data.categories.push({id:id('cat'),name});await persist('تم إضافة التصنيف');categoriesForm();};$$('[data-remove-category]').forEach(b=>b.onclick=async()=>{const cat=state.data.categories.find(c=>c.id===b.dataset.removeCategory);if(state.data.products.some(p=>p.categoryId===cat.id))return toast('لا يمكن حذف تصنيف مرتبط بمنتجات',true);state.data.categories=state.data.categories.filter(c=>c.id!==cat.id);await persist('تم حذف التصنيف');categoriesForm();});}
  function tableForm(tableId){
    if(!state.data.halls.length)return toast('أضف صالة أولاً',true);
    const t=state.data.tables.find(x=>x.id===tableId)||{name:'',seats:4,status:'available',hallId:state.data.halls[0].id};
    modal(tableId?'تعديل الطاولة':'إضافة طاولة',`<form id="entityForm" class="form-grid">${field('اسم الطاولة','name',t.name)}${selectField('الصالة','hallId',state.data.halls.map(h=>({value:h.id,label:h.name})),t.hallId||state.data.halls[0].id)}${field('عدد المقاعد','seats',t.seats,'number','min="1" step="1"')}</form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ</button>`);
    $('#saveEntity').onclick=async()=>{const v=Object.fromEntries(new FormData($('#entityForm')).entries());if(!v.name.trim())return toast('اكتب اسم الطاولة',true);if(tableId)Object.assign(t,{name:v.name.trim(),seats:Number(v.seats||1),hallId:v.hallId});else state.data.tables.push({id:id('table'),name:v.name.trim(),seats:Number(v.seats||1),hallId:v.hallId,status:'available'});closeModal();await persist('تم حفظ الطاولة');render();};
  }
  function hallForm(){
    modal('إضافة صالة',`<form id="hallForm" class="form-grid">${field('اسم الصالة','name')}</form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveHall">حفظ الصالة</button>`);
    $('#saveHall').onclick=async()=>{const v=Object.fromEntries(new FormData($('#hallForm')).entries());if(!v.name?.trim())return toast('اكتب اسم الصالة',true);state.data.halls.push({id:id('hall'),name:v.name.trim()});await persist('تم إضافة الصالة');render();};
  }
  function stockForm(productId){const products=state.data.products;modal('تسجيل حركة مخزون',`<form id="entityForm" class="form-grid">${selectField('المنتج','productId',products.map(p=>({value:p.id,label:p.name})),productId||products[0]?.id)}${selectField('نوع الحركة','type',[{value:'in',label:'إضافة للمخزون'},{value:'out',label:'صرف من المخزون'}],'in')}${field('الكمية','qty',1,'number','min="1" step="1"')}${field('ملاحظات','notes','','text')}</form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">تسجيل الحركة</button>`);$('#saveEntity').onclick=async()=>{const v=Object.fromEntries(new FormData($('#entityForm')).entries());const p=products.find(x=>x.id===v.productId),qty=Number(v.qty);if(!p||qty<=0)return toast('راجع بيانات الحركة',true);if(v.type==='out'&&qty>Number(p.stock||0)&&!state.data.settings.allowNegativeStock)return toast('الكمية أكبر من المخزون المتاح',true);p.stock=Math.max(0,Number(p.stock||0)+(v.type==='in'?qty:-qty));state.data.movements.push({id:id('movement'),productId:p.id,type:v.type,qty,notes:v.notes,date:new Date().toISOString()});closeModal();await persist('تم تسجيل حركة المخزون');render();};}
  function reservationForm(reservationId){const r=state.data.reservations.find(x=>x.id===reservationId)||{name:'',phone:'',date:todayISO(),time:'19:00',guests:2,notes:''};modal(reservationId?'تعديل الحجز':'حجز جديد',`<form id="entityForm" class="form-grid">${field('اسم العميل','name',r.name)}${field('رقم الهاتف','phone',r.phone)}${field('تاريخ الحجز','date',r.date,'date')}${field('الوقت','time',r.time,'time')}${field('عدد الأشخاص','guests',r.guests,'number','min="1"')}${field('ملاحظات','notes',r.notes)}</form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ الحجز</button>`);$('#saveEntity').onclick=async()=>{const v=Object.fromEntries(new FormData($('#entityForm')).entries());if(!v.name.trim()||!v.date||!v.time)return toast('أكمل بيانات الحجز',true);Object.assign(r,{...v,guests:Number(v.guests||1)});if(!reservationId)state.data.reservations.push({...r,id:id('reservation')});closeModal();await persist('تم حفظ الحجز');render();};}
  function customerForm(customerId){const c=state.data.customers.find(x=>x.id===customerId)||{name:'',phone:'',notes:''};modal(customerId?'تعديل العميل':'إضافة عميل',`<form id="entityForm" class="form-grid">${field('اسم العميل','name',c.name)}${field('رقم الهاتف','phone',c.phone)}<label class="field full"><span>ملاحظات</span><textarea name="notes" rows="3">${esc(c.notes||'')}</textarea></label></form>`,`<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ العميل</button>`);$('#saveEntity').onclick=async()=>{const v=Object.fromEntries(new FormData($('#entityForm')).entries());if(!v.name.trim())return toast('اكتب اسم العميل',true);Object.assign(c,v);if(!customerId)state.data.customers.push({...c,id:id('customer')});closeModal();await persist('تم حفظ العميل');render();};}
  function expenseForm(){
    modal('تسجيل مصروف',
      '<form id="entityForm" class="form-grid">'+
      field('بند المصروف','title','','text')+
      field('التصنيف','category','تشغيل')+
      field('التاريخ','date',todayISO(),'date')+
      field('المبلغ','amount','','number','min="0.01" step="0.01"')+
      selectField('الخزينة','walletId',advOptions(state.data.wallets),state.data.wallets[0]?.id||'')+
      '<label class="field full"><span>ملاحظات</span><textarea name="notes" rows="2"></textarea></label></form>',
      '<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ المصروف</button>');
    $('#saveEntity').onclick=async()=>{
      const v=Object.fromEntries(new FormData($('#entityForm')).entries());
      const amount=Number(v.amount),wallet=state.data.wallets.find(x=>x.id===v.walletId);
      if(!v.title?.trim()||amount<=0||!wallet)return toast('أكمل بيانات المصروف واختر الخزينة',true);
      if(amount>Number(wallet.balance||0))return toast('رصيد الخزينة لا يكفي لتسجيل المصروف',true);
      wallet.balance=Number(wallet.balance||0)-amount;
      const createdAt=new Date().toISOString();
      state.data.expenses.push({...v,id:id('expense'),amount,createdAt});
      state.data.walletTransactions.push({id:id('wallet-tx'),walletId:wallet.id,kind:'withdraw',amount,reason:'مصروف: '+v.title,createdAt});
      closeModal();await persist('تم تسجيل المصروف وخصمه من الخزينة');render();
    };
  }
  function staffForm(staffId){
    const e=state.data.employees.find(x=>x.id===staffId)||{name:'',code:'',role:'كاشير',pin:'',active:true};
    const body=field('اسم الموظف','name',e.name)+selectField('الدور','role',state.data.roles.map(r=>({value:r.name,label:r.name})),e.role||state.data.roles[0]?.name)+field('كود الدخول','code',e.code||'')+field('كلمة المرور الجديدة (اتركها فارغة للإبقاء)','pin','','password','placeholder="اتركها فارغة للإبقاء"')+'<label class="check-field full"><input type="checkbox" name="active" '+(e.active!==false?'checked':'')+'> حساب نشط</label>';
    modal(staffId?'تعديل الموظف':'إضافة موظف', '<form id="entityForm" class="form-grid">'+body+'</form>','<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveEntity">حفظ الموظف</button>');
    $('#saveEntity').onclick=async()=>{
      const f=$('#entityForm'),v=Object.fromEntries(new FormData(f).entries());
      if(!v.name.trim()||!v.code.trim()||(!staffId&&!v.pin.trim()))return toast('أدخل الاسم وكود الدخول وكلمة المرور للموظف الجديد',true);
      if(state.data.employees.some(x=>x.id!==staffId&&String(x.code||'').toLowerCase()===v.code.trim().toLowerCase()))return toast('كود الدخول مستخدم لموظف آخر',true);
      Object.assign(e,{name:v.name.trim(),code:v.code.trim(),role:v.role,active:f.elements.active.checked});
      if(v.pin.trim())e.pin=v.pin.trim();
      if(!staffId){const newEmployee={...e,id:id('employee')};state.data.employees.push(newEmployee);if(e.role==='مدير')logManagerAction('manager-add','إضافة مدير: '+e.name,newEmployee.id);}else if(e.role==='مدير'&&v.pin.trim())logManagerAction('manager-password','تغيير كلمة مرور المدير: '+e.name,e.id);
      closeModal();await persist('تم حفظ الموظف');render();
    };
  }

  function applyDiscountCode(){
    const value=$('#discountCodeInput')?.value?.trim().toUpperCase();if(!value)return toast('اكتب كود الخصم أولاً',true);
    const discount=state.data.discounts.find(x=>String(x.code||'').trim().toUpperCase()===value&&x.active!==false);
    if(!discount)return toast('كود الخصم غير موجود أو متوقف',true);
    const today=todayISO();if(discount.startDate&&today<discount.startDate)return toast('لم يبدأ سريان هذا الخصم بعد',true);if(discount.endDate&&today>discount.endDate)return toast('انتهى تاريخ صلاحية الخصم',true);
    const subtotal=state.cart.reduce((n,x)=>n+Number(x.price||0)*Number(x.qty||0),0);
    const amount=discount.kind==='percent'?subtotal*Number(discount.value||0)/100:Number(discount.value||0);
    if(subtotal<=0)return toast('أضف أصنافًا للسلة أولاً',true);
    state.discount=Math.min(subtotal,Math.max(0,amount));state.discountCode=discount.code;render();
  }
  function editOrderForm(orderId){
    const order=state.data.orders.find(x=>x.id===orderId);if(!order||order.status==='canceled')return toast('لا يمكن تعديل فاتورة ملغاة',true);
    const currentPaid=order.paid===undefined?Number(order.total||0):Number(order.paid||0);
    advancedModal('تعديل بيانات الفاتورة '+order.number,field('قيمة الخصم','discount',order.discount||0,'number','min="0" step="0.01"')+field('رسوم التوصيل','deliveryFee',order.deliveryFee||0,'number','min="0" step="0.01"')+field('ملاحظات','notes',order.notes||'')+(order.type==='delivery'?field('اسم المستلم','deliveryCustomer',order.deliveryCustomer||'')+field('هاتف المستلم','deliveryPhone',order.deliveryPhone||'')+field('عنوان التوصيل','deliveryAddress',order.deliveryAddress||''):''),
    'حفظ تعديل الفاتورة',v=>{
      const discount=Math.min(Number(order.subtotal||0),Math.max(0,Number(v.discount||0)));
      const taxable=Math.max(0,Number(order.subtotal||0)-discount);
      const tax=taxable*Number(state.data.settings.taxRate||0)/100;
      const service=taxable*Number(state.data.settings.serviceRate||0)/100;
      const fee=order.type==='delivery'?Math.max(0,Number(v.deliveryFee||0)):0;
      const total=taxable+tax+service+fee;
      if(total<currentPaid)return toast('الإجمالي الجديد أقل من المبلغ المدفوع؛ استخدم المرتجعات لرد الفرق',true),false;
      Object.assign(order,{discount,tax,service,deliveryFee:fee,total,due:Math.max(0,total-currentPaid),paid:currentPaid,notes:v.notes||'',deliveryCustomer:v.deliveryCustomer||order.deliveryCustomer||'',deliveryPhone:v.deliveryPhone||order.deliveryPhone||'',deliveryAddress:v.deliveryAddress||order.deliveryAddress||'',editedAt:new Date().toISOString()});
      logManagerAction('order-edit','تعديل طلب/فاتورة: '+order.number,order.id);
    });
  }
  function printDocument(title,body) {
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>'+esc(title)+'</title><style>'+
      'body{font-family:Tahoma,Arial,sans-serif;direction:rtl;color:#172033;padding:14px;margin:0;font-size:12px}h1,h2{margin:0 0 10px;text-align:center}p{line-height:1.7}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #d6dde8;padding:7px;text-align:right}th{background:#f1f4f8}button{display:none}@page{margin:4mm}'+
      '</style></head><body><h2>'+esc(title)+'</h2>'+body+'</body></html>';
  }
  function receiptDocument(o) {
    const config=state.data.settings.printConfig||{};
    const paper=config.paperSize||'80mm';
    const customer=(state.data.customers.find(x=>x.id===o.customerId)||{}).name||o.deliveryCustomer||'عميل نقدي';
    const rows=o.items.map(x=>'<div class="line"><span>'+esc(x.name)+' × '+Number(x.qty||0)+'</span><b>'+money(Number(x.price||0)*Number(x.qty||0))+'</b></div>').join('');
    const totalLine=(label,value)=>'<div class="line"><span>'+label+'</span><b>'+money(value)+'</b></div>';
    const body='<header><h2>'+esc(state.data.settings.restaurantName||'سفرة')+'</h2><p>'+esc(state.data.settings.restaurantPhone||'')+'</p></header>'+
      '<div class="meta"><b>'+esc(o.number)+'</b><br>'+esc(fmtDate(o.createdAt))+'<br>'+esc(o.type==='delivery'?'دليفري':o.type==='dinein'?tableName(o.tableId):'سفري')+' — '+esc(customer)+
      (o.captainName?'<br>الكابتن: '+esc(o.captainName):'')+
      (o.type==='delivery'?'<br>'+esc(o.deliveryPhone||'')+'<br>'+esc(o.deliveryAddress||''):'')+'</div><hr>'+rows+'<hr>'+
      totalLine('قبل الخصم',o.subtotal||0)+totalLine('الخصم',o.discount||0)+totalLine('الضريبة',o.tax||0)+totalLine('الخدمة',o.service||0)+
      (Number(o.deliveryFee||0)>0?totalLine('رسوم التوصيل',o.deliveryFee):'')+
      '<div class="grand"><span>الإجمالي</span><b>'+money(o.total)+'</b></div>'+
      totalLine('المدفوع',o.paid===undefined?o.total:o.paid)+totalLine('المتبقي',o.due||0)+
      '<p class="foot">'+esc(state.data.settings.receiptFooter||'شكرًا لزيارتكم')+'</p>';
    const width=paper==='58mm'?'54mm':paper==='80mm'?'76mm':'100%';
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>'+esc(o.number)+'</title><style>'+
      '@page{margin:0}*{box-sizing:border-box}body{font-family:Tahoma,Arial,sans-serif;direction:rtl;width:'+width+';margin:0 auto;padding:3mm 2mm;color:#111;font-size:10px}h2{text-align:center;margin:0 0 5px;font-size:16px}p{margin:5px 0;line-height:1.6}.meta{line-height:1.7;margin:6px 0}.line,.grand{display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px dotted #aaa}.grand{font-size:14px;font-weight:bold;border-bottom:1px solid #333;padding:7px 0}.foot{text-align:center;margin-top:12px}hr{border:0;border-top:1px dashed #888;margin:6px 0}'+
      '</style></head><body>'+body+'</body></html>';
  }
  function viewOrder(orderId){
    const o=state.data.orders.find(x=>x.id===orderId);if(!o)return;
    const customer=(state.data.customers.find(x=>x.id===o.customerId)||{}).name||o.deliveryCustomer||'عميل نقدي';
    modal(`فاتورة ${o.number}`,`<div class="receipt" id="receipt"><h2>${esc(state.data.settings.restaurantName)}</h2><p>${esc(o.number)} · ${fmtDate(o.createdAt)}</p><p>${esc(o.type==='delivery'?'دليفري':o.type==='dinein'?tableName(o.tableId):'سفري')} · ${esc(customer)}</p>${o.captainName?'<p>الكابتن: '+esc(o.captainName)+'</p>':''}${o.type==='delivery'?'<p>'+esc(o.deliveryPhone||'')+' · '+esc(o.deliveryAddress||'')+'</p>':''}<hr>${o.items.map(x=>`<div class="receipt-line"><span>${esc(x.name)} × ${x.qty}</span><b>${money(x.price*x.qty)}</b></div>`).join('')}<hr><div class="receipt-line"><span>الإجمالي</span><b>${money(o.total)}</b></div><div class="receipt-line"><span>المدفوع</span><b>${money(o.paid===undefined?o.total:o.paid)}</b></div><div class="receipt-line"><span>المتبقي</span><b>${money(o.due||0)}</b></div><p>${esc(state.data.settings.receiptFooter||'')}</p></div>`,'<button class="btn btn-outline" data-close-modal>إغلاق</button><button class="btn btn-primary" id="printReceipt">طباعة الفاتورة</button>');
    $('#printReceipt').onclick=()=>window.sufra.print({...state.data.settings.printConfig||{},html:receiptDocument(o)});
  }
  function makeBackup(){
    const body='<p class="backup-note">النسخة مشفرة بتشفير AES-256-GCM. استخدم كلمة مرور قوية من 12 إلى 128 حرفًا، واحتفظ بها؛ لا يمكن استعادة الملف بدونها.</p><form id="backupPasswordForm" class="form-grid"><label class="field full"><span>كلمة مرور النسخة</span><input name="password" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label><label class="field full"><span>تأكيد كلمة المرور</span><input name="confirmPassword" type="password" minlength="12" maxlength="128" autocomplete="new-password" required></label></form>';
    modal('إنشاء نسخة احتياطية مشفرة',body,'<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="confirmBackup">اختيار مكان الحفظ</button>');
    $('#confirmBackup').onclick=async()=>{
      const form=$('#backupPasswordForm'),password=form.elements.password.value,confirmPassword=form.elements.confirmPassword.value;
      if(password.length<12||password.length>128)return toast('كلمة المرور يجب أن تكون من 12 إلى 128 حرفًا',true);
      if(password!==confirmPassword)return toast('كلمتا المرور غير متطابقتين',true);
      const button=$('#confirmBackup');button.disabled=true;button.textContent='جارٍ التشفير…';
      try{const result=await window.sufra.createBackup(password);if(result.canceled){closeModal();return;}closeModal();toast('تم إنشاء النسخة المشفرة: '+result.name);}
      catch(error){toast('تعذر إنشاء النسخة: '+error.message,true);button.disabled=false;button.textContent='اختيار مكان الحفظ';}
    };
  }
  function restoreBackup(){
    const body='<p class="backup-note">اختر ملف .posbak المشفر وأدخل كلمة مروره. لو تستعيد ملف JSON قديمًا من النسخة السابقة، اترك كلمة المرور فارغة.</p><form id="restorePasswordForm" class="form-grid"><label class="field full"><span>كلمة مرور النسخة (للملفات المشفرة)</span><input name="password" type="password" maxlength="128" autocomplete="current-password"></label><label class="check-field full"><input type="checkbox" name="confirm" required> أفهم أن بيانات البرنامج الحالية ستُستبدل، وسيتم حفظ نسخة أمان منها قبل الاستعادة</label></form>';
    modal('استعادة نسخة احتياطية',body,'<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="confirmRestore">اختيار ملف النسخة</button>');
    $('#confirmRestore').onclick=async()=>{
      const form=$('#restorePasswordForm');
      if(!form.elements.confirm.checked)return toast('أكد فهمك لعملية الاستعادة أولاً',true);
      const button=$('#confirmRestore');button.disabled=true;button.textContent='جارٍ التحقق والاستعادة…';
      try{
        const result=await window.sufra.restoreBackup(form.elements.password.value);
        if(result.canceled){closeModal();return;}
        state.data=await window.sufra.load();ensureAdvancedData();state.settings=state.data.settings;
        state.currentUser=await window.sufra.currentUser();closeModal();
        toast('تمت الاستعادة، ونسخة الأمان: '+(result.safetyCopy||'تم حفظها'));render();
      }catch(error){toast('فشلت الاستعادة: '+error.message,true);button.disabled=false;button.textContent='اختيار ملف النسخة';}
    };
  }
  function exportReport(){const rows=[['رقم الطلب','التاريخ','الإجمالي','الدفع','الحالة'],...state.data.orders.map(o=>[o.number,o.createdAt,o.total,paymentName(o.payment),o.status])];const csv='\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='sufra-sales-report.csv';a.click();URL.revokeObjectURL(url);}


  function ensureAdvancedData() {
    ['suppliers','purchases','rawMaterials','couriers','captains','returns','shifts','paymentMethods','wallets','walletTransactions','attendance','payroll','discounts','roles','customerReceipts','supplierPayments','halls','combos','recipes','deletedRecords','auditLog','installments'].forEach(k=>{if(!Array.isArray(state.data[k]))state.data[k]=[];});
    if(!state.data.halls.length)state.data.halls=[{id:'hall-main',name:'الصالة الرئيسية'}];
    state.data.tables.forEach(t=>{if(!t.hallId)t.hallId=state.data.halls[0]?.id||'';});
    if(!state.data.paymentMethods.length)state.data.paymentMethods=[{id:'pm-cash',name:'نقدي',kind:'cash',active:true},{id:'pm-card',name:'بطاقة',kind:'card',active:true},{id:'pm-wallet',name:'محفظة',kind:'wallet',active:true}];
    if(!state.data.wallets.length)state.data.wallets=[{id:'w-cash',name:'الخزينة النقدية',kind:'cash',balance:0},{id:'w-bank',name:'البنك',kind:'bank',balance:0},{id:'w-wallet',name:'المحفظة الإلكترونية',kind:'electronic',balance:0}];
    if(!state.data.roles.length)state.data.roles=[{id:'r-manager',name:'مدير',permissions:['all']},{id:'r-supervisor',name:'مشرف',permissions:['dashboard','pos','kitchen','orders','tables','products','inventory','reservations','customers','accounts','purchases','materials','couriers','returns','payments','shifts','reports','expenses','captains']},{id:'r-cashier',name:'كاشير',permissions:['pos','orders','customers']},{id:'r-kitchen',name:'مطبخ',permissions:['kitchen']}];
  }
  function advOptions(list){return list.map(x=>({value:x.id,label:x.name}));}
  function advTable(headers,rows){return '<div class="table-wrap"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+(rows.length?rows.join(''):'<tr><td colspan="'+headers.length+'">'+empty('لا توجد بيانات مسجلة')+'</td></tr>')+'</tbody></table></div>';}
  function advModal(title,body,button,save){
    modal(title,'<form id="advancedForm" class="form-grid">'+body+'</form>','<button class="btn btn-outline" data-close-modal>إلغاء</button><button class="btn btn-primary" id="saveAdvanced">'+(button||'حفظ')+'</button>');
    $('#saveAdvanced').onclick=async()=>{const f=$('#advancedForm'),v=Object.fromEntries(new FormData(f).entries());const ok=await save(v,f);if(ok===false)return;closeModal();await persist('تم حفظ البيانات');render();};
  }
  function renderShifts(){
    const s=state.data.shifts.find(x=>!x.closedAt);
    const list=[...state.data.shifts].reverse();
    const orders=s?state.data.orders.filter(o=>(o.createdAt||'')>=s.openedAt&&o.status!=='canceled'):[];
    const cash=orders.filter(o=>o.payment==='cash').reduce((n,o)=>n+Number(o.total||0),0);
    const expenses=s?state.data.expenses.filter(x=>(x.createdAt||x.date||'')>=s.openedAt).reduce((n,x)=>n+Number(x.amount||0),0):0;
    const expected=Number(s&&s.openingCash||0)+cash-expenses;
    return '<div class="page-heading"><div><h1>الورديات والخزينة</h1><p>فتح الدرج وإغلاق الوردية ومراجعة الرصيد</p></div>'+(s?'<button class="btn btn-primary" data-action="close-shift">إغلاق الوردية</button>':'<button class="btn btn-primary" data-action="open-shift">＋ فتح وردية</button>')+'</div>'+
      '<div class="stats-grid three">'+stat('حالة الوردية',s?'مفتوحة':'مغلقة',s?fmtDate(s.openedAt):'لا توجد وردية نشطة','◷')+stat('مبيعات نقدية',money(cash),'منذ فتح الوردية','↗')+stat('المتوقع في الدرج',money(expected),'بعد المصروفات','▣')+'</div>'+
      '<section class="panel"><div class="panel-head"><div><h3>سجل الورديات</h3><p>وقت الفتح والإغلاق والتسوية</p></div></div>'+advTable(['رقم','الموظف','وقت الفتح','وقت الإغلاق','رصيد البداية','المتوقع','الفعلي','الفرق'],list.map(x=>'<tr><td>'+esc(x.number||'—')+'</td><td>'+esc(x.employee||'المدير')+'</td><td>'+fmtDate(x.openedAt)+'</td><td>'+(x.closedAt?fmtDate(x.closedAt):'مفتوحة')+'</td><td>'+money(x.openingCash)+'</td><td>'+money(x.expectedCash)+'</td><td>'+money(x.actualCash)+'</td><td>'+money(Number(x.actualCash||0)-Number(x.expectedCash||0))+'</td></tr>'))+'</section>';
  }
  function openShiftForm(){
    if(state.data.shifts.some(x=>!x.closedAt))return toast('توجد وردية مفتوحة بالفعل',true);
    advModal('فتح وردية جديدة',field('الرصيد الافتتاحي في الدرج','openingCash','0','number','min="0" step="0.01"')+field('اسم المسؤول','employee','المدير'),'فتح الوردية',v=>{state.data.shifts.push({id:id('shift'),number:String(state.data.shifts.length+1).padStart(4,'0'),employee:v.employee||'المدير',openingCash:Number(v.openingCash||0),openedAt:new Date().toISOString()});});
  }
  function closeShiftForm(){
    const s=state.data.shifts.find(x=>!x.closedAt);if(!s)return toast('لا توجد وردية مفتوحة',true);
    const orders=state.data.orders.filter(o=>(o.createdAt||'')>=s.openedAt&&o.status!=='canceled');
    const cash=orders.filter(o=>o.payment==='cash').reduce((n,o)=>n+Number(o.total||0),0);
    const expenses=state.data.expenses.filter(x=>(x.createdAt||x.date||'')>=s.openedAt).reduce((n,x)=>n+Number(x.amount||0),0);
    const expected=Number(s.openingCash||0)+cash-expenses;
    advModal('إغلاق الوردية','<div class="notice-strip"><span>i</span><div><b>الرصيد المتوقع: '+money(expected)+'</b><small>بداية الدرج + المبيعات النقدية - المصروفات</small></div></div>'+field('الرصيد الفعلي بعد العد','actualCash',expected,'number','min="0" step="0.01"')+field('ملاحظات','notes'),'إغلاق وتسوية',v=>{s.expectedCash=expected;s.actualCash=Number(v.actualCash||0);s.notes=v.notes||'';s.closedAt=new Date().toISOString();});
  }
  function renderPurchases(){
    const total=state.data.purchases.reduce((n,x)=>n+Number(x.total||0),0),due=state.data.purchases.reduce((n,x)=>n+Math.max(0,Number(x.total||0)-Number(x.paid||0)),0);
    const supplierRows=state.data.suppliers.map(s=>{const d=state.data.purchases.filter(p=>p.supplierId===s.id).reduce((n,p)=>n+Math.max(0,p.total-p.paid),0);return '<tr><td>'+esc(s.name)+'</td><td>'+esc(s.phone||'—')+'</td><td>'+money(d)+'</td><td>'+esc(s.notes||'—')+'</td><td>'+actionButton('تعديل','edit-supplier',s.id)+'</td></tr>';});
    const purchaseRows=[...state.data.purchases].reverse().map(p=>'<tr><td>'+esc(p.number)+'</td><td>'+esc((state.data.suppliers.find(s=>s.id===p.supplierId)||{}).name||'—')+'</td><td>'+esc(p.itemName)+'</td><td>'+p.quantity+'</td><td>'+money(p.unitCost)+'</td><td>'+money(p.total)+'</td><td>'+money(p.paid)+'</td><td>'+money(Math.max(0,p.total-p.paid))+'</td></tr>');
    return '<div class="page-heading"><div><h1>المشتريات والموردون</h1><p>فواتير الشراء والمخزون وأرصدة الموردين</p></div><div class="heading-actions"><button class="btn btn-outline" data-action="add-supplier">＋ مورد</button><button class="btn btn-primary" data-action="add-purchase">＋ فاتورة شراء</button></div></div><div class="stats-grid three">'+stat('إجمالي المشتريات',money(total),'كل الفواتير','▤')+stat('مستحق للموردين',money(due),'مبالغ آجلة','◷')+stat('عدد الموردين',state.data.suppliers.length,'مورد مسجل','♙')+'</div><section class="panel"><div class="panel-head"><div><h3>فواتير الشراء</h3><p>تحديث المخزون يتم تلقائيًا بعد التسجيل</p></div></div>'+advTable(['الفاتورة','المورد','الصنف','الكمية','تكلفة الوحدة','الإجمالي','المدفوع','المتبقي'],purchaseRows)+'</section><section class="panel"><div class="panel-head"><div><h3>الموردون</h3></div></div>'+advTable(['المورد','الهاتف','الرصيد المستحق','ملاحظات',''],supplierRows)+'</section>';
  }
  function supplierForm(sid){
    const s=state.data.suppliers.find(x=>x.id===sid)||{name:'',phone:'',address:'',notes:''};
    advModal(sid?'تعديل مورد':'إضافة مورد',field('اسم المورد','name',s.name)+field('الهاتف','phone',s.phone)+field('العنوان','address',s.address)+field('ملاحظات','notes',s.notes),'حفظ المورد',v=>{if(!v.name||!v.name.trim())return toast('اكتب اسم المورد',true),false;if(sid)Object.assign(s,v);else state.data.suppliers.push({...v,id:id('supplier'),createdAt:new Date().toISOString()});});
  }
  function purchaseForm(){
    if(!state.data.suppliers.length)return toast('أضف موردًا أولاً',true);
    const items=state.data.products.map(p=>({value:'p:'+p.id,label:'منتج: '+p.name})).concat(state.data.rawMaterials.map(m=>({value:'m:'+m.id,label:'مادة خام: '+m.name})));
    if(!items.length)return toast('أضف منتجًا أو مادة خام أولاً',true);
    advModal('فاتورة شراء',selectField('المورد','supplierId',advOptions(state.data.suppliers),state.data.suppliers[0].id)+selectField('الصنف','target',items,items[0].value)+field('الكمية','quantity','1','number','min="0.001" step="0.001"')+field('تكلفة الوحدة','unitCost','0','number','min="0" step="0.01"')+field('المدفوع الآن','paid','0','number','min="0" step="0.01"')+field('رقم فاتورة المورد','supplierInvoice'),'حفظ فاتورة الشراء',v=>{const q=Number(v.quantity),cost=Number(v.unitCost),parts=v.target.split(':'),obj=parts[0]==='p'?state.data.products.find(x=>x.id===parts[1]):state.data.rawMaterials.find(x=>x.id===parts[1]);if(!obj||q<=0||cost<0)return toast('تحقق من بيانات الصنف والكمية والتكلفة',true),false;const total=q*cost,paid=Math.min(total,Number(v.paid||0));obj.stock=Number(obj.stock||0)+q;state.data.purchases.push({id:id('purchase'),number:'PUR-'+String(state.data.purchases.length+1).padStart(5,'0'),supplierId:v.supplierId,itemName:obj.name,itemId:obj.id,itemType:parts[0],quantity:q,unitCost:cost,total:total,paid:paid,supplierInvoice:v.supplierInvoice||'',createdAt:new Date().toISOString()});const w=state.data.wallets.find(x=>x.kind==='cash');if(w&&paid){w.balance=Number(w.balance||0)-paid;state.data.walletTransactions.push({id:id('wallet-tx'),walletId:w.id,kind:'withdraw',amount:paid,reason:'سداد فاتورة شراء',createdAt:new Date().toISOString()});}});
  }
  function renderMaterials(){
    const mats=state.data.rawMaterials.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+esc(m.unit||'قطعة')+'</td><td>'+Number(m.stock||0)+'</td><td>'+money(m.unitCost)+'</td><td>'+money(Number(m.stock||0)*Number(m.unitCost||0))+'</td><td>'+actionButton('تعديل كمية','adjust-material',m.id)+'</td></tr>');
    const recipes=state.data.recipes||[];
    const recRows=recipes.map(r=>{const m=state.data.rawMaterials.find(x=>x.id===r.materialId),p=state.data.products.find(x=>x.id===r.productId);return '<tr><td>'+esc(p&&p.name||'—')+'</td><td>'+esc(m&&m.name||'—')+'</td><td>'+r.quantity+' '+esc(m&&m.unit||'')+'</td><td>'+money(Number(m&&m.unitCost||0)*Number(r.quantity||0))+'</td></tr>';});
    return '<div class="page-heading"><div><h1>المواد الخام والوصفات</h1><p>مخزون المكونات وتكلفة الوصفات</p></div><button class="btn btn-primary" data-action="add-material">＋ مادة خام</button></div><section class="panel"><div class="panel-head"><div><h3>المواد الخام</h3></div></div>'+advTable(['المادة','الوحدة','الرصيد','تكلفة الوحدة','القيمة',''],mats)+'</section><section class="panel"><div class="panel-head"><div><h3>وصفات المنتجات</h3><p>مكونات وتكلفة كل منتج</p></div><button class="btn btn-outline" data-action="add-recipe">＋ مكون وصفة</button></div>'+advTable(['المنتج','المادة الخام','الكمية المستخدمة','التكلفة'],recRows)+'</section>';
  }
  function materialForm(){
    advModal('إضافة مادة خام',field('اسم المادة','name')+field('الوحدة','unit','كيلو')+field('الكمية الافتتاحية','stock','0','number','min="0" step="0.001"')+field('تكلفة الوحدة','unitCost','0','number','min="0" step="0.01"'),'حفظ المادة',v=>{if(!v.name||!v.name.trim())return toast('اكتب اسم المادة',true),false;state.data.rawMaterials.push({...v,id:id('material'),stock:Number(v.stock||0),unitCost:Number(v.unitCost||0),createdAt:new Date().toISOString()});});
  }
  function materialAdjustmentForm(mid){
    const m=state.data.rawMaterials.find(x=>x.id===mid);if(!m)return;
    advModal('تعديل مخزون مادة خام',field('المادة','material',m.name,'text','readonly')+selectField('نوع الحركة','kind',[{value:'add',label:'إضافة'},{value:'withdraw',label:'صرف'},{value:'set',label:'تسوية'}],'add')+field('الكمية','quantity','1','number','min="0.001" step="0.001"')+field('سبب الحركة','reason'),'حفظ الحركة',v=>{const q=Number(v.quantity);if(q<=0)return toast('أدخل كمية صحيحة',true),false;m.stock=v.kind==='set'?q:v.kind==='add'?Number(m.stock||0)+q:Math.max(0,Number(m.stock||0)-q);});
  }
  function renderCouriers(){
    const orders=state.data.orders.filter(o=>o.type==='delivery');
    const orderRows=orders.map(o=>'<tr><td>'+esc(o.number)+'</td><td>'+esc(o.deliveryCustomer||'—')+'</td><td>'+money(o.total)+'</td><td>'+esc((state.data.couriers.find(c=>c.id===o.courierId)||{}).name||'غير مسند')+'</td><td>'+esc(o.deliveryStatus||'جديد')+'</td><td>'+actionButton('بيانات التوصيل','assign-delivery',o.id)+'</td></tr>');
    const courierRows=state.data.couriers.map(c=>'<tr><td>'+esc(c.name)+'</td><td>'+esc(c.phone||'—')+'</td><td>'+money(c.fee||0)+'</td><td>'+money(c.settled||0)+'</td></tr>');
    return '<div class="page-heading"><div><h1>الدليفري والطيارون</h1><p>إسناد الطلبات ومتابعة التسليم</p></div><button class="btn btn-primary" data-action="add-courier">＋ طيار جديد</button></div><section class="panel"><div class="panel-head"><div><h3>طلبات الدليفري</h3></div></div>'+advTable(['الطلب','العميل','الإجمالي','الطيار','الحالة',''],orderRows)+'</section><section class="panel"><div class="panel-head"><div><h3>الطيارون</h3></div></div>'+advTable(['الاسم','الهاتف','مستحق الطلب','المسدد'],courierRows)+'</section>';
  }
  function courierForm(){
    advModal('إضافة طيار',field('اسم الطيار','name')+field('الهاتف','phone')+field('مستحق الطلب','fee','0','number','min="0" step="0.01'),'حفظ الطيار',v=>{if(!v.name||!v.name.trim())return toast('اكتب اسم الطيار',true),false;state.data.couriers.push({...v,id:id('courier'),fee:Number(v.fee||0),settled:0,active:true});});
  }
  function assignDeliveryForm(oid){
    const o=state.data.orders.find(x=>x.id===oid);if(!o)return;
    advModal('بيانات توصيل الطلب',field('اسم العميل','deliveryCustomer',o.deliveryCustomer||'')+field('هاتف العميل','deliveryPhone',o.deliveryPhone||'')+field('العنوان','deliveryAddress',o.deliveryAddress||'')+selectField('الطيار','courierId',[{value:'',label:'غير مسند'}].concat(advOptions(state.data.couriers)),o.courierId||'')+selectField('الحالة','deliveryStatus',[{value:'new',label:'جديد'},{value:'assigned',label:'تم الإسناد'},{value:'onway',label:'في الطريق'},{value:'delivered',label:'تم التسليم'}],o.deliveryStatus||'new')+field('مستحق الطيار','courierFee',o.courierFee||0,'number','min="0" step="0.01'),'حفظ التوصيل',v=>{Object.assign(o,v,{type:'delivery',courierFee:Number(v.courierFee||0)});if(v.deliveryStatus==='delivered'&&o.status!=='served')o.status='served';});
  }
  function renderReturns(){
    const rows=[...state.data.returns].reverse().map(r=>'<tr><td>'+esc(r.number)+'</td><td>'+esc((state.data.orders.find(o=>o.id===r.orderId)||{}).number||'—')+'</td><td>'+esc(r.itemName)+'</td><td>'+r.quantity+'</td><td>'+money(r.amount)+'</td><td>'+esc(r.refundMethod)+'</td><td>'+esc(r.reason||'—')+'</td><td>'+fmtDate(r.createdAt)+'</td></tr>');
    return '<div class="page-heading"><div><h1>المرتجعات</h1><p>رد المبالغ وإعادة المنتجات للمخزون</p></div><button class="btn btn-primary" data-action="add-return">＋ مرتجع جديد</button></div><section class="panel"><div class="panel-head"><div><h3>سجل المرتجعات</h3></div></div>'+advTable(['رقم','الفاتورة','الصنف','الكمية','المبلغ','طريقة الرد','السبب','التاريخ'],rows)+'</section>';
  }
  function returnForm(){
    const orders=state.data.orders.filter(o=>o.status!=='canceled'&&o.items&&o.items.length);
    if(!orders.length)return toast('لا توجد فاتورة قابلة للمرتجع',true);
    const o=orders[0],opts=o.items.map((x,i)=>({value:String(i),label:x.name+' × متاح '+Math.max(0,x.qty-Number(x.returnedQuantity||0))}));
    advModal('تسجيل مرتجع',selectField('الفاتورة','orderId',orders.map(x=>({value:x.id,label:x.number+' — '+money(x.total)})),o.id)+selectField('الصنف','itemIndex',opts,'0')+field('الكمية','quantity','1','number','min="1" step="1"')+selectField('طريقة رد المبلغ','refundMethod',[{value:'cash',label:'نقدي'},{value:'wallet',label:'محفظة'},{value:'card',label:'بطاقة'}],'cash')+field('سبب المرتجع','reason'),'تأكيد المرتجع',v=>{
      const order=state.data.orders.find(x=>x.id===v.orderId),line=order&&order.items[Number(v.itemIndex)],q=Number(v.quantity);
      if(!line||q<1||q>Math.max(0,Number(line.qty)-Number(line.returnedQuantity||0)))return toast('الكمية أكبر من المتبقي القابل للمرتجع',true),false;
      const amount=q*Number(line.price||0);if(amount>Number(order.paid||0))return toast('لا يمكن رد مبلغ أكبر من المدفوع',true),false;
      applyStockChange({...line,qty:q},1);
      line.returnedQuantity=Number(line.returnedQuantity||0)+q;order.returnedAmount=Number(order.returnedAmount||0)+amount;
      order.subtotal=Math.max(0,Number(order.subtotal||0)-amount);order.total=Math.max(0,Number(order.total||0)-amount);
      order.paid=Math.max(0,Number(order.paid||0)-amount);order.due=Math.max(0,order.total-order.paid);
      const kind=v.refundMethod==='card'?'bank':v.refundMethod==='wallet'?'electronic':'cash',w=state.data.wallets.find(x=>x.kind===kind)||state.data.wallets[0];
      if(w){w.balance=Number(w.balance||0)-amount;state.data.walletTransactions.push({id:id('wallet-tx'),walletId:w.id,kind:'withdraw',amount,reason:'رد مرتجع '+order.number,createdAt:new Date().toISOString()});}
      state.data.returns.push({id:id('return'),number:'RET-'+String(state.data.returns.length+1).padStart(5,'0'),orderId:order.id,itemName:line.name,productId:line.productId,quantity:q,amount,refundMethod:v.refundMethod,reason:v.reason||'',createdAt:new Date().toISOString()});
    });
  }
  function renderPayments(){
    const wallets=state.data.wallets.map(w=>stat(w.name,money(w.balance),w.kind,'▣')).join('');
    return '<div class="page-heading"><div><h1>طرق الدفع والمحافظ</h1><p>إدارة وسائل التحصيل وأرصدة الخزينة</p></div><div class="heading-actions"><button class="btn btn-outline" data-action="add-payment-method">＋ طريقة دفع</button><button class="btn btn-primary" data-action="wallet-movement">＋ حركة خزينة</button></div></div><section class="panel"><div class="stats-grid three">'+wallets+'</div></section><section class="panel"><div class="panel-head"><div><h3>طرق الدفع</h3></div></div>'+advTable(['الاسم','النوع','الحالة'],state.data.paymentMethods.map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+esc(p.kind)+'</td><td>'+(p.active?'مفعلة':'متوقفة')+'</td></tr>'))+'</section><section class="panel"><div class="panel-head"><div><h3>حركات الخزينة</h3></div></div>'+advTable(['التاريخ','الخزينة','الحركة','المبلغ','السبب'],[...state.data.walletTransactions].reverse().map(t=>'<tr><td>'+fmtDate(t.createdAt)+'</td><td>'+esc((state.data.wallets.find(w=>w.id===t.walletId)||{}).name||'—')+'</td><td>'+(t.kind==='deposit'?'إيداع':'سحب')+'</td><td>'+money(t.amount)+'</td><td>'+esc(t.reason||'—')+'</td></tr>'))+'</section>';
  }
  function paymentMethodForm(){
    advModal('إضافة طريقة دفع',field('اسم الطريقة','name')+selectField('النوع','kind',[{value:'cash',label:'نقدي'},{value:'card',label:'بطاقة'},{value:'wallet',label:'محفظة'},{value:'online',label:'إلكتروني'}],'cash'),'حفظ الطريقة',v=>{if(!v.name||!v.name.trim())return toast('اكتب اسم الطريقة',true),false;state.data.paymentMethods.push({...v,id:id('pm'),active:true});});
  }
  function walletMovementForm(){
    advModal('حركة خزينة',selectField('الخزينة','walletId',advOptions(state.data.wallets),state.data.wallets[0].id)+selectField('نوع الحركة','kind',[{value:'deposit',label:'إيداع'},{value:'withdraw',label:'سحب'}],'deposit')+field('المبلغ','amount','','number','min="0.01" step="0.01"')+field('السبب','reason'),'حفظ الحركة',v=>{const w=state.data.wallets.find(x=>x.id===v.walletId),n=Number(v.amount);if(!w||n<=0)return toast('أدخل مبلغًا صحيحًا',true),false;if(v.kind==='withdraw'&&n>Number(w.balance||0))return toast('رصيد الخزينة غير كافٍ',true),false;w.balance=Number(w.balance||0)+(v.kind==='deposit'?n:-n);state.data.walletTransactions.push({...v,id:id('wt'),amount:n,createdAt:new Date().toISOString()});});
  }
  function renderPayroll(){
    const today=state.data.attendance.filter(x=>x.date===todayISO());
    return '<div class="page-heading"><div><h1>الحضور والمرتبات</h1><p>سجل الحضور والانصراف وصرف الرواتب والسلف</p></div><div class="heading-actions"><button class="btn btn-outline" data-action="record-attendance">＋ حضور / انصراف</button><button class="btn btn-primary" data-action="record-payroll">＋ صرف راتب</button></div></div><div class="stats-grid three">'+stat('حضور اليوم',today.length,'سجلات مسجلة','◷')+stat('إجمالي الرواتب',money(state.data.payroll.reduce((n,x)=>n+Number(x.amount||0),0)),'كل المدفوعات','▤')+stat('الموظفون',state.data.employees.length,'حساب موظف','♙')+'</div><section class="panel"><div class="panel-head"><div><h3>الحضور</h3></div></div>'+advTable(['الموظف','التاريخ','الحالة','الحضور','الانصراف','ملاحظات'],[...state.data.attendance].reverse().map(a=>'<tr><td>'+esc((state.data.employees.find(e=>e.id===a.employeeId)||{}).name||'—')+'</td><td>'+esc(a.date)+'</td><td>'+esc(a.status)+'</td><td>'+esc(a.checkIn||'—')+'</td><td>'+esc(a.checkOut||'—')+'</td><td>'+esc(a.notes||'—')+'</td></tr>'))+'</section><section class="panel"><div class="panel-head"><div><h3>الرواتب والسلف</h3></div></div>'+advTable(['الموظف','النوع','المبلغ','التاريخ','ملاحظات'],[...state.data.payroll].reverse().map(p=>'<tr><td>'+esc((state.data.employees.find(e=>e.id===p.employeeId)||{}).name||'—')+'</td><td>'+esc(p.kind)+'</td><td>'+money(p.amount)+'</td><td>'+fmtDate(p.createdAt)+'</td><td>'+esc(p.notes||'—')+'</td></tr>'))+'</section>';
  }
  function attendanceForm(){
    if(!state.data.employees.length)return toast('أضف موظفًا أولاً',true);
    advModal('تسجيل حضور',selectField('الموظف','employeeId',advOptions(state.data.employees),state.data.employees[0].id)+selectField('الحالة','status',[{value:'حاضر',label:'حاضر'},{value:'متأخر',label:'متأخر'},{value:'غياب',label:'غياب'},{value:'إذن',label:'إذن'}],'حاضر')+field('وقت الحضور','checkIn',new Date().toTimeString().slice(0,5),'time')+field('وقت الانصراف','checkOut','','time')+field('ملاحظات','notes'),'حفظ الحضور',v=>{state.data.attendance.push({...v,id:id('att'),date:todayISO(),createdAt:new Date().toISOString()});});
  }
  function payrollForm(){
    if(!state.data.employees.length)return toast('أضف موظفًا أولاً',true);
    advModal('صرف راتب أو سلفة',selectField('الموظف','employeeId',advOptions(state.data.employees),state.data.employees[0].id)+selectField('النوع','kind',[{value:'راتب',label:'راتب'},{value:'سلفة',label:'سلفة'},{value:'مكافأة',label:'مكافأة'},{value:'خصم',label:'خصم'}],'راتب')+field('المبلغ','amount','','number','min="0.01" step="0.01"')+field('ملاحظات','notes'),'حفظ العملية',v=>{const n=Number(v.amount);if(n<=0)return toast('أدخل مبلغًا صحيحًا',true),false;state.data.payroll.push({...v,id:id('payroll'),amount:n,createdAt:new Date().toISOString()});const w=state.data.wallets.find(x=>x.kind==='cash');if(w){w.balance=Number(w.balance||0)-n;state.data.walletTransactions.push({id:id('wt'),walletId:w.id,kind:'withdraw',amount:n,reason:'صرف '+v.kind,createdAt:new Date().toISOString()});}});
  }
  function renderDiscounts(){
    return '<div class="page-heading"><div><h1>الخصومات والعروض</h1><p>تعريف أكواد الخصم ونسب التخفيض وفترات السريان</p></div><button class="btn btn-primary" data-action="add-discount">＋ خصم جديد</button></div><section class="panel">'+advTable(['اسم العرض','الكود','النوع','القيمة','من','إلى','الحالة'],state.data.discounts.map(d=>'<tr><td>'+esc(d.name)+'</td><td>'+esc(d.code||'—')+'</td><td>'+(d.kind==='percent'?'نسبة':'مبلغ')+'</td><td>'+(d.kind==='percent'?d.value+'%':money(d.value))+'</td><td>'+esc(d.startDate||'—')+'</td><td>'+esc(d.endDate||'—')+'</td><td>'+(d.active?'فعال':'متوقف')+'</td></tr>'))+'</section>';
  }
  function discountForm(){
    advModal('إضافة خصم',field('اسم العرض','name')+field('كود الخصم','code')+selectField('النوع','kind',[{value:'percent',label:'نسبة مئوية'},{value:'fixed',label:'مبلغ ثابت'}],'percent')+field('القيمة','value','10','number','min="0.01" step="0.01"')+field('تاريخ البداية','startDate',todayISO(),'date')+field('تاريخ النهاية','endDate','','date'),'حفظ الخصم',v=>{const n=Number(v.value);if(!v.name||!v.name.trim()||n<=0||(v.kind==='percent'&&n>100))return toast('تحقق من بيانات الخصم',true),false;state.data.discounts.push({...v,id:id('discount'),value:n,active:true});});
  }


  function renderCaptains() {
    const from=state.captainFrom||todayISO(),to=state.captainTo||todayISO();
    const shiftOptions=[{value:'',label:'كل الورديات'}].concat(state.data.shifts.map(x=>({value:x.id,label:(x.number?'وردية '+x.number:'وردية')+' — '+(x.employee||'')+(x.closedAt?' (مغلقة)':' (مفتوحة)')})));
    const shiftFilter=state.captainShift||'';
    const dineOrders=state.data.orders.filter(o=>{
      if(o.type!=='dinein'&&o.type!=='dine_in')return false;
      if(o.status==='canceled'||o.status==='cancelled'||o.isHeld||o.is_held)return false;
      const day=String(o.createdAt||o.created_date||'').slice(0,10);
      if(day&&(day<from||day>to))return false;
      if(shiftFilter&&o.shiftId!==shiftFilter&&o.shift_id!==shiftFilter)return false;
      return true;
    });
    const by={};
    state.data.captains.forEach(c=>{by[c.id]={c,orders:[],tables:{}};});
    dineOrders.forEach(o=>{
      let captain=null;
      if(o.captainId)captain=state.data.captains.find(c=>c.id===o.captainId)||null;
      if(!captain&&o.captainName)captain=state.data.captains.find(c=>c.name===o.captainName)||{id:'name:'+o.captainName,name:o.captainName};
      if(!captain&&o.tableId)captain=state.data.captains.find(c=>(c.tableIds||[]).includes(o.tableId))||null;
      const key=captain?captain.id:'unassigned';
      if(!by[key])by[key]={c:captain||{name:'— بدون كابتن —',active:false,tableIds:[]},orders:[],tables:{}};
      by[key].orders.push(o);
      if(o.tableId)by[key].tables[o.tableId]=true;
    });
    const groups=Object.keys(by).map(key=>({key,...by[key]})).filter(x=>x.orders.length||state.data.captains.some(c=>c.id===x.key));
    const total=dineOrders.reduce((n,o)=>n+Number(o.total||0),0);
    const service=dineOrders.reduce((n,o)=>n+Number(o.service||0),0);
    const totalActive=state.data.captains.filter(c=>c.active!==false).length;
    const rows=groups.sort((a,b)=>String(a.c.name||'').localeCompare(String(b.c.name||''),'ar')).map(x=>{
      const sum=x.orders.reduce((n,o)=>n+Number(o.total||0),0);
      const svc=x.orders.reduce((n,o)=>n+Number(o.service||0),0);
      const tableNames=(x.c.tableIds||[]).map(id=>state.data.tables.find(t=>t.id===id)?.name||'').filter(Boolean).join('، ');
      const servedTables=Object.keys(x.tables).map(id=>state.data.tables.find(t=>t.id===id)?.name||'').filter(Boolean).join('، ');
      return '<tr><td class="strong">'+esc(x.c.name)+'</td><td>'+(x.c.id&&x.c.active!==false?'<span class="status green">نشط</span>':(x.c.id?'<span class="status red">غير نشط</span>':'—'))+'</td><td>'+esc(tableNames||'بدون طاولة ثابتة')+'</td><td>'+esc(servedTables||'—')+'</td><td>'+x.orders.length+'</td><td><b>'+money(sum)+'</b></td><td>'+money(svc)+'</td><td>'+(x.orders.length?money(sum/x.orders.length):'—')+'</td><td>'+actionButton('عرض الحساب','captain-account',x.key)+'</td></tr>';
    });
    const manageRows=state.data.captains.map(c=>{
      const assigned=(c.tableIds||[]).map(id=>state.data.tables.find(t=>t.id===id)?.name||'').filter(Boolean).join('، ');
      return '<tr><td class="strong">'+esc(c.name)+'</td><td>'+esc(c.phone||'—')+'</td><td>'+esc(assigned||'بدون طاولات ثابتة')+'</td><td>'+(c.active===false?'<span class="status red">غير نشط</span>':'<span class="status green">نشط</span>')+'</td><td class="actions">'+actionButton('تعديل','edit-captain',c.id)+actionButton(c.active===false?'تنشيط':'إيقاف','toggle-captain',c.id)+'</td></tr>';
    });
    const accountTab=state.captainTab!=='manage';
    return '<div class="page-heading"><div><h1>الكباتن وحساب الكابتن</h1><p>حساب الطلبات والطاولات والخدمة لكل كابتن على حدة</p></div><div class="heading-actions"><button class="btn btn-outline" data-action="captains-print">طباعة التقرير</button><button class="btn btn-primary" data-action="add-captain">＋ كابتن جديد</button></div></div>'+
      '<div class="captain-tabs"><button class="btn '+(accountTab?'btn-primary':'btn-outline')+'" data-captain-tab="account">حساب الكابتن</button><button class="btn '+(!accountTab?'btn-primary':'btn-outline')+'" data-captain-tab="manage">تكويد الكباتن</button></div>'+
      (accountTab?
      '<section class="panel"><div class="captain-filters"><label class="field"><span>من</span><input type="date" data-captain-filter="from" value="'+esc(from)+'"></label><label class="field"><span>إلى</span><input type="date" data-captain-filter="to" value="'+esc(to)+'"></label>'+selectField('الوردية','captainShift',shiftOptions,shiftFilter)+'</div><div class="stats-grid three">'+stat('طلبات الصالة',dineOrders.length,'خلال الفترة المختارة','▤')+stat('إجمالي الصالة',money(total),'إجمالي الطلبات','↗')+stat('الكباتن النشطون',totalActive,'من أصل '+state.data.captains.length,'♙')+'</div><div class="table-wrap">'+advTable(['الكابتن','الحالة','الطاولات الثابتة','طاولات خدمها','عدد الطلبات','الإجمالي','الخدمة','متوسط الطلب','الحساب'],rows)+'</div></section>'
      :
      '<section class="panel"><div class="panel-head"><div><h3>تكويد الكباتن</h3><p>الكابتن منفصل عن حساب موظف الكاشير، والطاولة الثابتة لا تتكرر بين كابتنين</p></div><button class="btn btn-primary" data-action="add-captain">＋ كابتن جديد</button></div>'+advTable(['الاسم','الهاتف','الطاولات الثابتة','الحالة','الإجراءات'],manageRows)+'</section>')+
      '<div class="captain-print-meta">الفترة: '+esc(from)+' إلى '+esc(to)+' · الخدمة: '+money(service)+'</div>';
  }
  function showCaptainAccount(captainKey) {
    const from=state.captainFrom||todayISO(),to=state.captainTo||todayISO();
    const captain=state.data.captains.find(c=>c.id===captainKey);
    const name=captain?captain.name:'— بدون كابتن —';
    const rows=state.data.orders.filter(o=>{
      if(o.type!=='dinein'&&o.type!=='dine_in')return false;
      if(o.status==='canceled'||o.status==='cancelled'||o.isHeld||o.is_held)return false;
      const day=String(o.createdAt||o.created_date||'').slice(0,10);
      if(day&&(day<from||day>to))return false;
      if(state.captainShift&&o.shiftId!==state.captainShift&&o.shift_id!==state.captainShift)return false;
      const assigned=captain?((o.captainId===captain.id)||(o.captainName===captain.name)||(!o.captainId&&!o.captainName&&(captain.tableIds||[]).includes(o.tableId))):(!o.captainId&&!o.captainName&&!state.data.captains.some(c=>(c.tableIds||[]).includes(o.tableId)));
      return assigned;
    }).sort((a,b)=>String(a.createdAt||a.created_date||'').localeCompare(String(b.createdAt||b.created_date||'')));
    const total=rows.reduce((n,o)=>n+Number(o.total||0),0);
    const svc=rows.reduce((n,o)=>n+Number(o.service||0),0);
    const detailRows=rows.map(o=>'<tr><td>'+esc(o.number||o.invoice_number||'—')+'</td><td>'+esc(state.data.tables.find(t=>t.id===o.tableId)?.name||'—')+'</td><td>'+fmtDate(o.createdAt||o.created_date)+'</td><td>'+esc(orderStatusText(o.status))+'</td><td>'+money(o.total)+'</td></tr>');
    const body='<div class="captain-detail-head"><div><span>الكابتن</span><b>'+esc(name)+'</b></div><div><span>الفترة</span><b>'+esc(from+' → '+to)+'</b></div><div><span>عدد الطلبات</span><b>'+rows.length+'</b></div><div><span>الإجمالي</span><b>'+money(total)+'</b></div><div><span>الخدمة</span><b>'+money(svc)+'</b></div></div>'+advTable(['الفاتورة','الطاولة','الوقت','الحالة','الإجمالي'],detailRows);
    modal('حساب الكابتن — '+name,body,'<button class="btn btn-outline" data-close-modal>إغلاق</button><button class="btn btn-primary" id="printCaptainAccount">طباعة حساب الكابتن</button>');
    $('#printCaptainAccount').onclick=()=>window.sufra.print({...state.data.settings.printConfig||{},paperSize:'A4',html:printDocument('حساب الكابتن — '+name,body)});
  }
  function orderStatusText(status) {
    return ({new:'جديد',preparing:'قيد التجهيز',ready:'جاهز',served:'تم التسليم',canceled:'ملغي',cancelled:'ملغي',delivered:'مدفوع'})[status]||status||'—';
  }
  function captainForm(captainId) {
    const captain=state.data.captains.find(x=>x.id===captainId)||{name:'',phone:'',notes:'',active:true,tableIds:[]};
    const selected=new Set(captain.tableIds||[]);
    const tableChecks=state.data.tables.map(t=>{
      const occupiedBy=state.data.captains.find(c=>c.id!==captainId&&(c.tableIds||[]).includes(t.id)&&c.active!==false);
      return '<label class="check-field"><input type="checkbox" name="captainTable" value="'+esc(t.id)+'" '+(selected.has(t.id)?'checked':'')+(occupiedBy?' disabled':'')+'> '+esc(t.name)+(occupiedBy?' — مع '+esc(occupiedBy.name):'')+'</label>';
    }).join('');
    const body=field('اسم الكابتن','name',captain.name)+field('رقم الهاتف','phone',captain.phone||'')+field('ملاحظات','notes',captain.notes||'')+'<div class="form-section-title full">الطاولات الثابتة</div><div class="permission-grid full">'+tableChecks+'</div><label class="check-field full"><input type="checkbox" name="active" '+(captain.active!==false?'checked':'')+'> حساب نشط</label>';
    advancedModal(captainId?'تعديل بيانات الكابتن':'إضافة كابتن جديد',body,'حفظ الكابتن',(v,form)=>{
      if(!v.name||!v.name.trim())return toast('اكتب اسم الكابتن',true),false;
      if(state.data.captains.some(c=>c.id!==captainId&&c.name.trim().toLowerCase()===v.name.trim().toLowerCase()))return toast('يوجد كابتن بنفس الاسم',true),false;
      const tableIds=Array.from(form.querySelectorAll('input[name="captainTable"]:checked')).map(x=>x.value);
      Object.assign(captain,{name:v.name.trim(),phone:v.phone||'',notes:v.notes||'',tableIds,active:form.elements.active.checked});
      if(captainId)Object.assign(state.data.captains.find(x=>x.id===captainId),captain);
      else state.data.captains.push({...captain,id:id('captain')});
    });
  }

  const rolePermissionOptions=[
    ['dashboard','لوحة الرئيسية'],['pos','نقطة البيع'],['kitchen','المطبخ'],['orders','الطلبات والفواتير'],
    ['tables','الطاولات والصالات'],['products','المنتجات والمنيو'],['inventory','المخزون'],['reservations','الحجوزات'],
    ['customers','العملاء'],['accounts','الحسابات والتحصيل'],['purchases','المشتريات والموردون'],['materials','المواد الخام والوصفات'],
    ['couriers','الدليفري والطيارون'],['returns','المرتجعات'],['payments','طرق الدفع والخزينة'],['shifts','الورديات'],
    ['reports','التقارير'],['expenses','المصروفات'],['payroll','الحضور والمرتبات'],['discounts','الخصومات والعروض'],
    ['roles','الأدوار والصلاحيات'],['captains','الكباتن وحساباتهم'],['settings','الإعدادات والنسخ']
  ];
  function renderRoles(){
    const rows=state.data.roles.map(r=>'<tr><td class="strong">'+esc(r.name)+'</td><td>'+(r.permissions||[]).length+' صلاحية</td><td>'+state.data.employees.filter(e=>e.role===r.name).length+'</td><td class="actions">'+actionButton('تعديل الصلاحيات','edit-role',r.id)+(r.id==='role-manager'||r.id==='r-manager'?'':actionButton('حذف','delete-role',r.id,'btn-danger-light'))+'</td></tr>');
    return '<div class="page-heading"><div><h1>الأدوار والصلاحيات</h1><p>تعديل صلاحيات كل دور وربطه بالموظفين</p></div><button class="btn btn-primary" data-action="add-role">＋ دور جديد</button></div><section class="panel">'+advTable(['الدور','الصلاحيات المفعلة','عدد الموظفين',''],rows)+'</section><section class="panel">'+advTable(['الموظف','الدور','الحالة'],state.data.employees.map(e=>'<tr><td>'+esc(e.name)+'</td><td>'+esc(e.role)+'</td><td>'+(e.active?'نشط':'موقوف')+'</td></tr>'))+'</section>';
  }
  function roleForm(roleId){
    const role=state.data.roles.find(x=>x.id===roleId)||{name:'',permissions:[]};
    const checks=rolePermissionOptions.map(([key,label])=>'<label class="check-field"><input type="checkbox" name="permission" value="'+key+'" '+(((role.permissions||[]).includes(key)||(role.permissions||[]).includes('all'))?'checked':'')+'><span>'+label+'</span></label>').join('');
    advModal(roleId?'تعديل الدور والصلاحيات':'إضافة دور جديد',field('اسم الدور','name',role.name)+'<div class="form-section-title full">الصلاحيات المتاحة</div><div class="permission-grid full">'+checks+'</div>','حفظ الصلاحيات',(v,form)=>{
      if(!v.name||!v.name.trim())return toast('اكتب اسم الدور',true),false;
      const permissions=Array.from(form.querySelectorAll('input[name="permission"]:checked')).map(x=>x.value);
      if(!permissions.length)return toast('حدد صلاحية واحدة على الأقل',true),false;
      const previousName=role.name,next={name:v.name.trim(),permissions};
      if(roleId){Object.assign(role,next);state.data.employees.forEach(e=>{if(e.role===previousName)e.role=next.name;});}
      else state.data.roles.push({...next,id:id('role')});
    });
  }

  function renderAccounts(){
    const cust=state.data.customers.map(customer=>{
      const invoices=state.data.orders.filter(o=>o.customerId===customer.id&&o.status!=='canceled');
      const charged=invoices.reduce((n,o)=>n+Math.max(0,Number(o.total||0)-Number(o.paid||0)),0);
      const due=charged;
      return '<tr><td>'+esc(customer.name)+'</td><td>'+esc(customer.phone||'—')+'</td><td>'+money(invoices.reduce((n,o)=>n+Number(o.total||0),0))+'</td><td>'+money(due)+'</td><td>'+invoices.length+'</td></tr>';
    });
    const supp=state.data.suppliers.map(supplier=>{
      const purchases=state.data.purchases.filter(p=>p.supplierId===supplier.id);
      const charged=purchases.reduce((n,p)=>n+Math.max(0,Number(p.total||0)-Number(p.paid||0)),0);
      const settled=state.data.supplierPayments.filter(p=>p.supplierId===supplier.id).reduce((n,p)=>n+Number(p.amount||0),0);
      const due=Math.max(0,charged-settled);
      return '<tr><td>'+esc(supplier.name)+'</td><td>'+esc(supplier.phone||'—')+'</td><td>'+money(purchases.reduce((n,p)=>n+Number(p.total||0),0))+'</td><td>'+money(due)+'</td><td>'+purchases.length+'</td></tr>';
    });
    return '<div class="page-heading"><div><h1>حسابات العملاء والموردين</h1><p>الأرصدة الآجلة والتحصيلات والسداد</p></div><div class="heading-actions"><button class="btn btn-outline" data-action="receive-customer">＋ تحصيل من عميل</button><button class="btn btn-primary" data-action="pay-supplier">＋ سداد مورد</button></div></div>'+
      '<section class="panel"><div class="panel-head"><div><h3>حسابات العملاء</h3><p>إجمالي الفواتير والتحصيلات والرصيد المتبقي</p></div></div>'+advTable(['العميل','الهاتف','إجمالي الفواتير','الرصيد المستحق','عدد الفواتير'],cust)+'</section>'+
      '<section class="panel"><div class="panel-head"><div><h3>حسابات الموردين</h3><p>فواتير الشراء والمبالغ التي تم سدادها</p></div></div>'+advTable(['المورد','الهاتف','إجمالي المشتريات','المستحق','عدد الفواتير'],supp)+'</section>'+
      '<section class="panel"><div class="panel-head"><div><h3>الأقساط المستحقة والمتأخرة</h3><p>مرتبطة بفواتير البيع الآجل</p></div></div>'+advTable(['العميل','الفاتورة','رقم القسط','الاستحقاق','قيمة القسط','المدفوع','المتبقي','الحالة'],[...state.data.installments].filter(x=>!x.paid).sort((a,b)=>String(a.dueDate).localeCompare(String(b.dueDate))).map(x=>{const order=state.data.orders.find(o=>o.id===x.orderId),customer=state.data.customers.find(c=>c.id===x.customerId),late=x.dueDate<todayISO();return '<tr><td>'+esc(customer?.name||'—')+'</td><td>'+esc(order?.number||'—')+'</td><td>'+x.number+'/'+x.count+'</td><td>'+esc(x.dueDate)+'</td><td>'+money(x.amount)+'</td><td>'+money(x.paidAmount||0)+'</td><td>'+money(Math.max(0,x.amount-(x.paidAmount||0)))+'</td><td><span class="status '+(late?'red':'orange')+'">'+(late?'متأخر':'مستحق')+'</span></td></tr>'}))+'</section>'+
      '<section class="panel"><div class="panel-head"><div><h3>آخر التحصيلات</h3></div></div>'+advTable(['العميل','الفاتورة','المبلغ','التاريخ'],[...state.data.customerReceipts].reverse().slice(0,30).map(r=>'<tr><td>'+esc((state.data.customers.find(c=>c.id===r.customerId)||{}).name||'—')+'</td><td>'+esc((state.data.orders.find(o=>o.id===r.orderId)||{}).number||'—')+'</td><td>'+money(r.amount)+'</td><td>'+fmtDate(r.createdAt)+'</td></tr>'))+'</section>'+
      '<section class="panel"><div class="panel-head"><div><h3>آخر سندات سداد الموردين</h3></div></div>'+advTable(['المورد','المبلغ','التاريخ','ملاحظات'],[...state.data.supplierPayments].reverse().slice(0,30).map(p=>'<tr><td>'+esc((state.data.suppliers.find(s=>s.id===p.supplierId)||{}).name||'—')+'</td><td>'+money(p.amount)+'</td><td>'+fmtDate(p.createdAt)+'</td><td>'+esc(p.notes||'—')+'</td></tr>'))+'</section>';
  }
  function customerReceiptForm(){
    const invoices=state.data.orders.filter(o=>o.customerId&&o.status!=='canceled'&&Number(o.due||0)>0);
    if(!invoices.length)return toast('لا توجد فواتير آجلة مستحقة',true);
    const options=invoices.map(o=>({value:o.id,label:o.number+' — '+(state.data.customers.find(c=>c.id===o.customerId)||{}).name+' — المتبقي '+money(o.due)}));
    const initial=invoices[0];
    advModal('تحصيل مبلغ من عميل',selectField('الفاتورة المستحقة','orderId',options,initial.id)+field('المبلغ المحصل','amount',initial.due,'number','min="0.01" step="0.01"')+selectField('طريقة التحصيل','payment',[{value:'cash',label:'نقدي'},{value:'card',label:'بطاقة'},{value:'wallet',label:'محفظة'}],'cash')+field('ملاحظات','notes'),'حفظ سند التحصيل',v=>{
      const order=state.data.orders.find(o=>o.id===v.orderId),amount=Number(v.amount);
      if(!order||amount<=0||amount>Number(order.due||0))return toast('المبلغ أكبر من المتبقي على الفاتورة أو الفاتورة غير صالحة',true),false;
      order.paid=Number(order.paid||0)+amount;order.due=Math.max(0,Number(order.total||0)-order.paid);
      let remainingPayment=amount;
      state.data.installments.filter(x=>x.orderId===order.id&&!x.paid).sort((a,b)=>String(a.dueDate).localeCompare(String(b.dueDate))).forEach(inst=>{
        if(remainingPayment<=0)return;
        const left=Math.max(0,Number(inst.amount||0)-Number(inst.paidAmount||0));
        const applied=Math.min(left,remainingPayment);
        inst.paidAmount=Number(inst.paidAmount||0)+applied;
        inst.paid=inst.paidAmount+0.0001>=Number(inst.amount||0);
        inst.paidAt=inst.paid?new Date().toISOString():'';
        remainingPayment-=applied;
      });
      state.data.customerReceipts.push({...v,id:id('customer-receipt'),customerId:order.customerId,amount,createdAt:new Date().toISOString()});
      const kind=v.payment==='card'?'bank':v.payment==='wallet'?'electronic':'cash';
      const w=state.data.wallets.find(x=>x.kind===kind)||state.data.wallets[0];
      if(w){w.balance=Number(w.balance||0)+amount;state.data.walletTransactions.push({id:id('wallet-tx'),walletId:w.id,kind:'deposit',amount,reason:'تحصيل الفاتورة '+order.number,createdAt:new Date().toISOString()});}
    });
  }
  function supplierPaymentForm(){
    if(!state.data.suppliers.length)return toast('أضف موردًا أولاً',true);
    advModal('سداد مستحق مورد',selectField('المورد','supplierId',advOptions(state.data.suppliers),state.data.suppliers[0].id)+field('المبلغ المسدد','amount','','number','min="0.01" step="0.01"')+selectField('الخزينة','walletId',advOptions(state.data.wallets),state.data.wallets[0].id)+field('ملاحظات','notes'),'حفظ سند السداد',v=>{
      const amount=Number(v.amount),w=state.data.wallets.find(x=>x.id===v.walletId),due=state.data.purchases.filter(p=>p.supplierId===v.supplierId).reduce((n,p)=>n+Math.max(0,Number(p.total||0)-Number(p.paid||0)),0)-state.data.supplierPayments.filter(p=>p.supplierId===v.supplierId).reduce((n,p)=>n+Number(p.amount||0),0);if(amount<=0||!w)return toast('تحقق من المبلغ والخزينة',true),false;
      if(amount>Math.max(0,due))return toast('المبلغ أكبر من مستحقات المورد',true),false;
      if(amount>Number(w.balance||0))return toast('رصيد الخزينة لا يكفي للسداد',true),false;
      w.balance=Number(w.balance||0)-amount;
      state.data.supplierPayments.push({...v,id:id('supplier-payment'),amount,createdAt:new Date().toISOString()});
      state.data.walletTransactions.push({id:id('wallet-tx'),walletId:w.id,kind:'withdraw',amount,reason:'سداد مستحق مورد',createdAt:new Date().toISOString()});
    });
  }

  function renderCombos(){
    const rows=state.data.combos.map(x=>{
      const parts=x.items.map(it=>(state.data.products.find(p=>p.id===it.productId)?.name||'غير موجود')+' × '+it.quantity).join('، ');
      return '<tr><td class="strong">'+esc(x.name)+'</td><td>'+esc(parts)+'</td><td>'+money(x.price)+'</td><td>'+(x.active!==false?'نشط':'متوقف')+'</td><td class="actions">'+actionButton('تعديل','edit-combo',x.id)+actionButton('حذف','delete-combo',x.id,'btn-danger-light')+'</td></tr>';
    });
    return '<div class="page-heading"><div><h1>الكومبو والعروض المجمعة</h1><p>عرض عدة أصناف بسعر واحد مع خصم الكميات من مخزون المكونات</p></div><button class="btn btn-primary" data-action="add-combo">＋ كومبو جديد</button></div><section class="panel"><div class="panel-head"><div><h3>العروض المجمعة</h3><p>'+rows.length+' عرض</p></div></div>'+advTable(['الاسم','المكونات','السعر','الحالة','الإجراءات'],rows)+'</section>';
  }
  function comboForm(comboId){
    const combo=state.data.combos.find(x=>x.id===comboId)||{name:'',price:0,active:true,items:[]};
    const options=[{value:'',label:'— بدون مكون —'}].concat(state.data.products.filter(p=>p.active!==false).map(p=>({value:p.id,label:p.name})));
    if(options.length<3)return toast('أضف منتجين نشطين على الأقل أولاً',true);
    let body=field('اسم الكومبو','name',combo.name)+field('سعر العرض','price',combo.price,'number','min="0" step="0.01"');
    for(let n=0;n<4;n++){const part=combo.items[n]||{};body+=selectField('المكون '+(n+1),'product'+n,options,part.productId||'')+field('الكمية','quantity'+n,part.quantity||1,'number','min="1" step="1"');}
    body+='<label class="check-field full"><input type="checkbox" name="active" '+(combo.active!==false?'checked':'')+'> العرض نشط ويظهر في نقطة البيع</label>';
    advancedModal(comboId?'تعديل كومبو':'إضافة كومبو',body,'حفظ الكومبو',(v,form)=>{
      const items=[];for(let n=0;n<4;n++)if(v['product'+n])items.push({productId:v['product'+n],quantity:Math.max(1,Number(v['quantity'+n]||1))});
      if(!v.name?.trim()||items.length<2||Number(v.price)<0)return toast('اكتب الاسم واختر مكونين على الأقل وحدد السعر',true),false;
      const next={...combo,name:v.name.trim(),price:Number(v.price||0),items,active:form.elements.active.checked};
      if(comboId)Object.assign(combo,next);else state.data.combos.push({...next,id:id('combo')});
    });
  }


  function recipeForm(){
    if(!state.data.products.length||!state.data.rawMaterials.length)return toast('أضف منتجات ومواد خام أولاً',true);
    advancedModal('إضافة مكون وصفة',selectField('المنتج','productId',advOptions(state.data.products),state.data.products[0].id)+selectField('المادة الخام','materialId',advOptions(state.data.rawMaterials),state.data.rawMaterials[0].id)+field('الكمية المستخدمة في المنتج الواحد','quantity','1','number','min="0.001" step="0.001'),'حفظ المكون',v=>{
      const quantity=Number(v.quantity);if(quantity<=0)return toast('أدخل كمية صحيحة',true),false;
      state.data.recipes.push({...v,id:id('recipe'),quantity,createdAt:new Date().toISOString()});const product=state.data.products.find(p=>p.id===v.productId);if(product)product.inventoryType='recipe';
    });
  }
  function renderCosting(){
    const rows=state.data.products.map(p=>{
      const parts=state.data.recipes.filter(r=>r.productId===p.id);
      const cost=parts.length?parts.reduce((n,r)=>n+Number(state.data.rawMaterials.find(m=>m.id===r.materialId)?.unitCost||0)*Number(r.quantity||0),0):Number(p.cost||0);
      const price=Number(p.price||0),margin=price-cost,ratio=price?cost/price*100:0;
      return '<tr><td>'+esc(p.name)+'</td><td>'+money(cost)+'</td><td>'+money(price)+'</td><td>'+money(margin)+'</td><td>'+ratio.toFixed(1)+'%</td><td>'+(parts.length?'حسب الوصفة':'تكلفة يدوية')+'</td></tr>';
    });
    return '<div class="page-heading"><div><h1>تكلفة الوصفات وهوامش الربح</h1><p>تكلفة المكونات مقارنة بسعر البيع</p></div><button class="btn btn-primary" data-action="go-materials">إدارة الوصفات والمواد</button></div><section class="panel"><div class="panel-head"><div><h3>تكلفة المنتجات</h3><p>تكلفة تقديرية حسب أسعار المواد المسجلة</p></div></div>'+advTable(['المنتج','تكلفة الوحدة','سعر البيع','هامش الربح','نسبة التكلفة','مصدر التكلفة'],rows)+'</section>';
  }
  function logManagerAction(type,label,recordId){
    if(!state.currentUser?.isManager)return;
    if(!Array.isArray(state.data.auditLog))state.data.auditLog=[];
    state.data.auditLog.push({id:id('audit'),type,label:String(label||type),recordId:String(recordId||''),actor:state.currentUser.name||'المدير',source:'local',createdAt:new Date().toISOString()});
    if(state.data.auditLog.length>300)state.data.auditLog=state.data.auditLog.slice(-300);
  }
  function renderManagerLogs(){
    const allowed=new Set(['manager-add','manager-password','product-add','product-edit','product-delete','order-edit','order-cancel']);
    const logs=[...(state.data.auditLog||[])].filter(x=>allowed.has(x.type)).sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
    const rows=logs.map(x=>'<tr><td>'+fmtDate(x.createdAt)+'</td><td>'+esc(x.actor||'المدير')+'</td><td>'+esc(x.label||x.type)+'</td><td>'+(x.remoteSynced?'تمت المزامنة':'محلي')+'</td></tr>');
    return '<div class="page-heading"><div><h1>سجل نشاط المدير</h1><p>يعرض فقط إضافة مدير وتعديلات المنتجات والطلبات وكلمة مرور المدير</p></div></div><section class="panel"><div class="panel-head"><div><h3>آخر العمليات</h3><p>'+logs.length+' عملية محفوظة على هذا الجهاز</p></div></div>'+advTable(['التاريخ والوقت','منفذ العملية','العملية','الحالة'],rows)+'</section>';
  }
  function archiveDeletedRecord(type,item){
    state.data.deletedRecords.push({id:id('deleted'),type,label:item.name||item.title||item.number||item.id,item:JSON.parse(JSON.stringify(item)),deletedAt:new Date().toISOString()});
  }
  function renderDeleted(){
    const rows=[...state.data.deletedRecords].reverse().map(r=>'<tr><td>'+esc(r.label)+'</td><td>'+esc(r.type)+'</td><td>'+fmtDate(r.deletedAt)+'</td><td>'+actionButton('استعادة','restore-record',r.id)+'</td></tr>');
    return '<div class="page-heading"><div><h1>المحذوفات والاستعادة</h1><p>استعادة العناصر التي تم نقلها إلى المحذوفات</p></div></div><section class="panel"><div class="panel-head"><div><h3>سجل المحذوفات</h3><p>'+rows.length+' سجل</p></div></div>'+advTable(['العنصر','النوع','تاريخ النقل','الإجراء'],rows)+'</section>';
  }
  async function restoreDeletedRecord(recordId){
    const r=state.data.deletedRecords.find(x=>x.id===recordId);if(!r)return;
    const map={products:'products',customers:'customers',reservations:'reservations',expenses:'expenses',employees:'employees'};
    const target=state.data[map[r.type]];if(!target)return toast('نوع السجل غير مدعوم',true);
    if(target.some(x=>x.id===r.item.id))return toast('السجل موجود بالفعل',true);
    target.push(r.item);state.data.deletedRecords=state.data.deletedRecords.filter(x=>x.id!==recordId);
    await persist('تمت استعادة السجل');render();
  }
  function renderSales(){
    const orders=state.data.orders.filter(o=>o.status!=='canceled').sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
    const total=orders.reduce((n,o)=>n+Number(o.total||0),0);
    const today=orders.filter(o=>(o.createdAt||'').slice(0,10)===todayISO());
    const month=orders.filter(o=>(o.createdAt||'').slice(0,7)===todayISO().slice(0,7));
    const payments=['cash','card','wallet','credit'].map(k=>{const list=orders.filter(o=>o.payment===k);return '<tr><td>'+paymentName(k)+'</td><td>'+list.length+'</td><td>'+money(list.reduce((n,o)=>n+Number(o.paid===undefined?o.total:o.paid),0))+'</td></tr>';});
    const rows=orders.map(o=>'<tr><td>'+esc(o.number)+'</td><td>'+fmtDate(o.createdAt)+'</td><td>'+esc(o.type==='delivery'?'دليفري':o.type==='dinein'?tableName(o.tableId):'سفري')+'</td><td>'+money(o.total)+'</td><td>'+money(o.paid===undefined?o.total:o.paid)+'</td><td>'+money(o.due||0)+'</td><td>'+paymentName(o.payment)+'</td><td>'+actionButton('عرض','view-order',o.id)+'</td></tr>');
    return '<div class="page-heading"><div><h1>تقرير المبيعات بالفواتير</h1><p>تفاصيل المبيعات والمدفوع والمتبقي</p></div><button class="btn btn-primary" data-action="export-sales">تصدير CSV</button></div><div class="stats-grid three">'+stat('مبيعات اليوم',money(today.reduce((n,o)=>n+Number(o.total||0),0)),today.length+' فاتورة','↗')+stat('مبيعات الشهر',money(month.reduce((n,o)=>n+Number(o.total||0),0)),month.length+' فاتورة','▤')+stat('إجمالي المبيعات',money(total),orders.length+' فاتورة','▣')+'</div><section class="panel"><div class="panel-head"><div><h3>حسب وسيلة الدفع</h3></div></div>'+advTable(['طريقة الدفع','عدد الفواتير','المتحصل'],payments)+'</section><section class="panel"><div class="panel-head"><div><h3>تفاصيل الفواتير</h3></div></div>'+advTable(['رقم الفاتورة','التاريخ','النوع','الإجمالي','المدفوع','المتبقي','الدفع',''],rows)+'</section>';
  }



  function paymentTotals(){
    const totals={},counts={};
    state.data.orders.filter(o=>o.status!=='canceled').forEach(order=>{
      const parts=Array.isArray(order.paymentBreakdown)&&order.paymentBreakdown.length?order.paymentBreakdown:[{method:order.payment||'unknown',amount:Number(order.paid===undefined?order.total:order.paid)}];
      parts.forEach(part=>{const method=part.method||'unknown';totals[method]=(totals[method]||0)+Number(part.amount||0);counts[method]=(counts[method]||0)+1;});
    });
    return Object.keys(totals).map(method=>({method,amount:totals[method],count:counts[method]})).sort((a,b)=>b.amount-a.amount);
  }
  function renderPaymentsReport(){
    const totals=paymentTotals(),collected=totals.reduce((n,x)=>n+x.amount,0);
    const walletRows=[...state.data.walletTransactions].sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||'')).map(t=>'<tr><td>'+fmtDate(t.createdAt)+'</td><td>'+esc(state.data.wallets.find(w=>w.id===t.walletId)?.name||'—')+'</td><td>'+(t.kind==='deposit'?'إيداع':'سحب')+'</td><td>'+money(t.amount)+'</td><td>'+esc(t.reason||'—')+'</td></tr>');
    return '<div class="page-heading"><div><h1>تقرير المدفوعات والتحصيل</h1><p>تفصيل كل وسيلة دفع بما فيها الدفعات المجزأة</p></div></div><div class="stats-grid three">'+stat('إجمالي المتحصل',money(collected),'الطلبات غير الملغاة','▣')+stat('عدد وسائل الدفع',totals.length,'طرق مسجلة في العمليات','▤')+stat('حركات الخزينة',state.data.walletTransactions.length,'إيداع وسحب','↗')+'</div><section class="panel"><div class="panel-head"><div><h3>التحصيل حسب وسيلة الدفع</h3></div></div>'+advTable(['وسيلة الدفع','عدد الدفعات','إجمالي المبلغ'],totals.map(x=>'<tr><td>'+esc(paymentName(x.method))+'</td><td>'+x.count+'</td><td>'+money(x.amount)+'</td></tr>'))+'</section><section class="panel"><div class="panel-head"><div><h3>حركات الخزينة والمحافظ</h3></div></div>'+advTable(['التاريخ','الخزينة','الحركة','المبلغ','السبب'],walletRows)+'</section>';
  }
  function renderRefundsReport(){
    const list=[...state.data.returns].sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
    const total=list.reduce((n,x)=>n+Number(x.amount||0),0);
    const cash=list.filter(x=>x.refundMethod==='cash').reduce((n,x)=>n+Number(x.amount||0),0);
    const card=list.filter(x=>x.refundMethod==='card').reduce((n,x)=>n+Number(x.amount||0),0);
    const wallet=list.filter(x=>x.refundMethod==='wallet').reduce((n,x)=>n+Number(x.amount||0),0);
    const rows=list.map(r=>'<tr><td>'+esc(r.number)+'</td><td>'+esc(state.data.orders.find(o=>o.id===r.orderId)?.number||'—')+'</td><td>'+esc(r.itemName||'—')+'</td><td>'+r.quantity+'</td><td>'+money(r.amount)+'</td><td>'+esc(paymentName(r.refundMethod))+'</td><td>'+esc(r.reason||'—')+'</td><td>'+fmtDate(r.createdAt)+'</td></tr>');
    return '<div class="page-heading"><div><h1>تقرير المرتجعات والاستردادات</h1><p>مبالغ الرد وطريقة الاسترداد والأصناف المرتجعة</p></div><button class="btn btn-primary" data-action="export-refunds">تصدير CSV</button></div><div class="stats-grid three">'+stat('إجمالي المرتجعات',money(total),list.length+' عملية','↩')+stat('رد نقدي',money(cash),'من الخزينة النقدية','▣')+stat('رد بطاقة ومحفظة',money(card+wallet),'وسائل إلكترونية','↗')+'</div><section class="panel"><div class="panel-head"><div><h3>تفاصيل عمليات المرتجع</h3></div></div>'+advTable(['رقم المرتجع','الفاتورة','الصنف','الكمية','المبلغ','طريقة الرد','السبب','التاريخ'],rows)+'</section>';
  }
  function exportRefundReport(){
    const rows=[['رقم المرتجع','رقم الفاتورة','الصنف','الكمية','المبلغ','طريقة الرد','السبب','التاريخ'],...state.data.returns.map(r=>[r.number,state.data.orders.find(o=>o.id===r.orderId)?.number||'',r.itemName,r.quantity,r.amount,paymentName(r.refundMethod),r.reason,r.createdAt])];
    const csv='\\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='sufra-refunds-report.csv';a.click();URL.revokeObjectURL(url);
  }


  boot().catch(error => { page.innerHTML = `<div class="error-screen"><h2>تعذر فتح بيانات البرنامج</h2><p>${esc(error.message)}</p><button class="btn btn-primary" onclick="location.reload()">إعادة المحاولة</button></div>`; });
})();
