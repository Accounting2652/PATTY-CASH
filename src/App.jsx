import { useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { AreaChart, Area, PieChart, Pie, Cell, Tooltip, ResponsiveContainer, XAxis, YAxis, CartesianGrid } from 'recharts';
import { Wallet, ArrowDownCircle, ArrowUpCircle, Plus, Download, LogOut, LayoutDashboard, ReceiptText, Tags, Settings, Search, CalendarDays, Building2, Menu, X, Pencil, Trash2, RefreshCw, ChartNoAxesColumn } from 'lucide-react';
import * as XLSX from 'xlsx';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null;
const DEFAULT_CATEGORIES = ['ATK', 'Transport', 'Makan', 'Dinas', 'P3K', 'Cleaning & Pantry', 'Entertainment', 'Claim', 'Lainnya'];
const COLORS = ['#38bdf8', '#0ea5e9', '#0284c7', '#7dd3fc', '#0369a1', '#bae6fd', '#64748b', '#a5f3fc'];
const money = value => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value || 0));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const monthNow = () => today().slice(0, 7);

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState('dashboard');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [company, setCompany] = useState({ company_name: 'Nama Perusahaan', logo_url: '' });
  const [month, setMonth] = useState(monthNow());
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState('');
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [form, setForm] = useState({ account_id: '', transaction_date: today(), type: 'expense', category: 'ATK', custom_category: '', description: '', amount: '', reference_no: '' });
  const [accountForm, setAccountForm] = useState({ name: '', opening_balance: '0' });
  const logoInputRef = useRef(null);

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); if (data.session) loadData(); else setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next) loadData(); else { setProfile(null); setAccounts([]); setTransactions([]); setLoading(false); }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function loadData() {
    if (!supabase) return;
    setLoading(true);
    const [p, a, t, c, s] = await Promise.all([
      supabase.from('profiles').select('*').single(),
      supabase.from('cash_accounts').select('*').order('created_at'),
      supabase.from('transactions').select('*, cash_accounts(name)').order('transaction_date', { ascending: false }),
      supabase.from('categories').select('*').order('name'),
      supabase.from('company_settings').select('*').limit(1).maybeSingle()
    ]);
    if (p.data) setProfile(p.data);
    if (a.data) setAccounts(a.data);
    if (t.data) setTransactions(t.data);
    if (c.data) setCategories(c.data);
    if (s.data) setCompany(s.data);
    const err = [p.error, a.error, t.error, c.error].find(Boolean);
    if (err) setNotice(err.message);
    setLoading(false);
  }

  async function signIn(e) {
    e.preventDefault();
    if (!supabase) return;
    const { error } = authMode === 'signup'
      ? await supabase.auth.signUp({ email: authEmail, password: authPassword, options: { data: { full_name: authName } } })
      : await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword });
    setNotice(error ? error.message : authMode === 'signup' ? 'Pendaftaran berhasil. Periksa email untuk verifikasi jika diminta.' : 'Login berhasil.');
  }
  async function resetPassword() {
  setNotice('Untuk keamanan, reset password bisa otomatis muncul tanpa pindah jika email admin.');
}
  
  async function saveTransaction(e) {
    e.preventDefault();
    if (!supabase || !session?.user?.id) return setNotice('Sesi login tidak ditemukan. Silakan login ulang.');
    if (!canWrite) return setNotice('Akun ini tidak memiliki izin untuk menyimpan transaksi.');
    const amount = Number(String(form.amount).replace(/,/g, ''));
    const description = form.description.trim();
    const category = form.category === 'Lainnya' ? (form.custom_category.trim() || 'Lainnya') : form.category;
    if (!form.account_id || !accounts.some(account => account.id === form.account_id)) return setNotice('Pilih sumber kas yang tersedia.');
    if (!form.transaction_date || !/^\d{4}-\d{2}-\d{2}$/.test(form.transaction_date)) return setNotice('Pilih tanggal transaksi yang valid.');
    if (!Number.isFinite(amount) || amount <= 0) return setNotice('Nominal harus lebih besar dari nol.');
    if (!description) return setNotice('Keterangan transaksi wajib diisi.');
    if (!category) return setNotice('Pilih kategori transaksi.');
    const payload = {
      account_id: form.account_id,
      transaction_date: form.transaction_date,
      type: form.type,
      category,
      description,
      amount,
      reference_no: form.reference_no.trim() || null
    };
    const wasEditing = Boolean(editing);
    if (!wasEditing) payload.created_by = session.user.id;
    setNotice('Menyimpan transaksi...');
    try {
      const result = wasEditing
        ? await supabase.from('transactions').update(payload).eq('id', editing.id)
        : await supabase.from('transactions').insert(payload);
      if (result.error) {
        setNotice(`Transaksi gagal disimpan: ${result.error.message}`);
        return;
      }
      setModal('');
      setEditing(null);
      setNotice(wasEditing ? 'Perubahan transaksi berhasil disimpan.' : 'Transaksi berhasil ditambahkan.');
      await loadData();
    } catch (error) {
      setNotice(`Terjadi kesalahan saat menyimpan transaksi: ${error.message || 'Silakan coba lagi.'}`);
    }
  }
  async function deleteTransaction(row) {
    if (!supabase || !session?.user?.id) return setNotice('Sesi login tidak ditemukan. Silakan login ulang.');
    if (!canWrite) return setNotice('Akun ini tidak memiliki izin untuk menghapus transaksi.');
    if (!row?.id) return setNotice('Transaksi tidak valid atau tidak ditemukan.');
    if (!confirm('Yakin ingin menghapus transaksi ini? Tindakan ini tidak dapat dibatalkan.')) return;
    setNotice('Menghapus transaksi...');
    try {
      const { error } = await supabase.from('transactions').delete().eq('id', row.id);
      if (error) {
        setNotice(`Transaksi gagal dihapus: ${error.message}`);
        return;
      }
      setNotice('Transaksi berhasil dihapus. Saldo kas dan laporan akan diperbarui.');
      await loadData();
    } catch (error) {
      setNotice(`Terjadi kesalahan saat menghapus transaksi: ${error.message || 'Silakan coba lagi.'}`);
    }
  }
  async function saveAccount(e) {
    e.preventDefault();
    if (!supabase || !session?.user?.id) return setNotice('Sesi login tidak ditemukan. Silakan login ulang.');
    if (!isAdmin) return setNotice('Hanya admin yang dapat menyimpan saldo awal atau mengelola kas.');
    const name = accountForm.name.trim();
    const openingBalance = Number(String(accountForm.opening_balance).replace(/,/g, ''));
    if (!name) return setNotice('Nama kas wajib diisi.');
    if (!Number.isFinite(openingBalance) || openingBalance < 0) return setNotice('Saldo awal harus berupa angka nol atau lebih.');
    const payload = { name, opening_balance: openingBalance };
    const wasEditing = Boolean(editing);
    setNotice('Menyimpan saldo awal...');
    try {
      const result = wasEditing
        ? await supabase.from('cash_accounts').update(payload).eq('id', editing.id).select('id').single()
        : await supabase.from('cash_accounts').insert(payload).select('id').single();
      if (result.error) {
        setNotice(`Saldo awal gagal disimpan: ${result.error.message}`);
        return;
      }
      setModal('');
      setEditing(null);
      setNotice(wasEditing ? 'Saldo awal berhasil diperbarui.' : 'Saldo awal berhasil disimpan.');
      await loadData();
    } catch (error) {
      setNotice(`Terjadi kesalahan saat menyimpan saldo awal: ${error.message || 'Silakan coba lagi.'}`);
    }
  }
  async function saveCategory(e) {
    e.preventDefault();
    const name = e.target.category_name.value.trim();
    if (!name) return;
    const { error } = await supabase.from('categories').insert({ name });
    setNotice(error ? error.message : 'Kategori ditambahkan.'); if (!error) { setModal(''); loadData(); }
  }
  async function uploadCompanyLogo(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isAdmin) return setNotice('Hanya admin yang dapat mengganti logo.');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return setNotice('Pilih gambar PNG, JPG, atau WEBP.');
    if (file.size > 2 * 1024 * 1024) return setNotice('Ukuran logo maksimal 2 MB.');
    setNotice('Mengunggah logo...');
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `company-logo/logo-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('company-assets').upload(path, file, { upsert: true, contentType: file.type, cacheControl: '3600' });
    if (error) return setNotice(`Gagal upload logo: ${error.message}. Jalankan SQL pengaturan penyimpanan logo di Supabase.`);
    const { data } = supabase.storage.from('company-assets').getPublicUrl(path);
    const nextCompany = { ...company, logo_url: data.publicUrl };
    const { error: saveError } = await supabase.from('company_settings').upsert(
      { id: 1, company_name: nextCompany.company_name || 'Nama Perusahaan', logo_url: data.publicUrl, updated_at: new Date().toISOString() },
      { onConflict: 'id' }
    );
    if (saveError) return setNotice(`Foto berhasil diunggah, tetapi gagal menyimpan pengaturan logo: ${saveError.message}`);
    setCompany(nextCompany);
    setNotice('Logo berhasil diunggah dan disimpan. Logo akan tetap tampil saat aplikasi dibuka kembali.');
    await loadData();
  }
  async function saveCompany(e) {
    e.preventDefault();
    const payload = { company_name: company.company_name, logo_url: company.logo_url };
    const { error } = await supabase.from('company_settings').upsert({ id: 1, ...payload, updated_at: new Date().toISOString() }, { onConflict: 'id' });
    setNotice(error ? `Gagal menyimpan pengaturan: ${error.message}` : 'Pengaturan perusahaan disimpan.');
    if (!error) await loadData();
  }

  const filtered = useMemo(() => transactions.filter(t => t.transaction_date?.startsWith(month) && [t.description, t.category, t.reference_no, t.cash_accounts?.name].join(' ').toLowerCase().includes(search.toLowerCase())), [transactions, month, search]);
  const totals = useMemo(() => {
    const result = { income: 0, expense: 0 };
    transactions.forEach(t => { const n = Number(t.amount); if (t.type === 'income') result.income += n; else result.expense += n; });
    return result;
  }, [transactions]);
  const balances = useMemo(() => accounts.map(a => {
    const rows = transactions.filter(t => t.account_id === a.id);
    const openingBalance = Number(a.opening_balance || 0);
    const balance = openingBalance + rows.reduce((sum, t) => sum + (t.type === 'income' ? Number(t.amount) : -Number(t.amount)), 0);
    return { ...a, balance, difference: balance - openingBalance };
  }), [accounts, transactions]);
  const totalBalance = balances.reduce((sum, a) => sum + a.balance, 0);
  const monthRows = transactions.filter(t => t.transaction_date?.startsWith(month));
  const monthlyIncome = monthRows.filter(t => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
  const monthlyExpense = monthRows.filter(t => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
  const pieData = Object.values(monthRows.filter(t => t.type === 'expense').reduce((acc, t) => { acc[t.category] = (acc[t.category] || 0) + Number(t.amount); return acc; }, {})).length
    ? Object.entries(monthRows.filter(t => t.type === 'expense').reduce((acc, t) => { acc[t.category] = (acc[t.category] || 0) + Number(t.amount); return acc; }, {})).map(([name, value]) => ({ name, value }))
    : [];
  const isAdmin = profile?.role === 'admin' || session?.user?.email?.toLowerCase() === 'acountingapp26@gmail.com';
  const canWrite = isAdmin || profile?.role === 'finance';

  function exportExcel() {
    const rows = filtered.map(t => ({ Tanggal: t.transaction_date, Kas: t.cash_accounts?.name || '', Jenis: t.type === 'income' ? 'Masuk' : 'Keluar', Kategori: t.category, Keterangan: t.description, 'No. Referensi': t.reference_no || '', Nominal: Number(t.amount) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Transaksi');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(balances.map(a => ({ Kas: a.name, 'Saldo Awal': Number(a.opening_balance), 'Saldo Saat Ini': a.balance, Selisih: a.difference }))), 'Saldo Kas');
    XLSX.writeFile(wb, `Laporan_Petty_Cash_${month}.xlsx`);
  }
  function openTransaction(row = null) {
    setEditing(row);
    setForm(row ? { account_id: row.account_id, transaction_date: row.transaction_date, type: row.type, category: DEFAULT_CATEGORIES.includes(row.category) ? row.category : 'Lainnya', custom_category: DEFAULT_CATEGORIES.includes(row.category) ? '' : row.category, description: row.description || '', amount: row.amount, reference_no: row.reference_no || '' } : { account_id: accounts[0]?.id || '', transaction_date: today(), type: 'expense', category: 'ATK', custom_category: '', description: '', amount: '', reference_no: '' });
    setModal('transaction');
  }
  function openAccount(row = null) { setEditing(row); setAccountForm(row ? { name: row.name, opening_balance: String(row.opening_balance) } : { name: '', opening_balance: '0' }); setModal('account'); }

  if (!supabase) return <div className="setup-screen"><div className="login-card"><div className="brand-mark"><Wallet /></div><h1>Petty Cash Management</h1><p>Hubungkan aplikasi ke proyek Supabase kamu.</p><div className="setup-steps"><b>Konfigurasi GitHub Pages / hosting web</b><p>Tambahkan environment variables berikut pada platform hosting yang kamu gunakan:</p><code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_ANON_KEY</code><p>Ambil URL dan anon/public key dari Supabase → Project Settings → API. Jangan gunakan service_role key.</p></div><p className="muted">Database schema tersedia di folder <b>supabase/schema.sql</b>.</p></div></div>;

  if (!session) return <div className="setup-screen"><form className="login-card" onSubmit={signIn}><div className="brand-mark"><Wallet /></div><h1>Petty Cash</h1><p>Masuk untuk mengelola kas Kantor dan FM.</p>{authMode === 'signup' && <input placeholder="Nama lengkap" value={authName} onChange={e => setAuthName(e.target.value)} required />}<input type="email" placeholder="Email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} required /><input type="password" placeholder="Password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} required minLength="6" /><button className="primary full" type="submit">{authMode === 'signup' ? 'Daftar akun' : 'Masuk'}</button><button type="button" className="text-button" onClick={resetPassword}>Lupa password?</button><button type="button" className="text-button" onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}>{authMode === 'login' ? 'Buat akun baru' : 'Kembali ke login'}</button>{notice && <div className="notice">{notice}</div>}</form></div>;

  return <div className="app-shell">
    <aside className={mobileMenu ? 'sidebar open' : 'sidebar'}><div className="brand"><div className="brand-mark small"><Wallet /></div><div><b>Petty Cash</b><small>Management System</small></div><button className="icon-btn mobile-close" onClick={() => setMobileMenu(false)}><X /></button></div>
      <div className="company-mini">{company.logo_url ? <img src={company.logo_url} /> : <Building2 />}<span>{company.company_name}</span></div>
      <nav>{[['dashboard','Dashboard',LayoutDashboard],['transactions','Transaksi',ReceiptText],['accounts','Daftar Kas',Wallet],['categories','Kategori',Tags],['reports','Laporan',ChartNoAxesColumn],['settings','Pengaturan',Settings]].map(([id,label,Icon]) => <button key={id} className={page === id ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(id); setMobileMenu(false); }}><Icon size={18}/>{label}</button>)}</nav>
      <div className="sidebar-bottom"><div className="user-info"><div className="avatar">{(profile?.full_name || session.user.email).slice(0,1).toUpperCase()}</div><div><b>{profile?.full_name || session.user.email}</b><small>{profile?.role || 'user'}</small></div></div><button className="nav-item" onClick={() => supabase.auth.signOut()}><LogOut size={18}/>Keluar</button></div>
    </aside>
    {mobileMenu && <div className="scrim" onClick={() => setMobileMenu(false)} />}
    <main className="main-content"><header className="topbar"><button className="icon-btn menu-toggle" onClick={() => setMobileMenu(true)}><Menu/></button><div><small>Workspace / {page}</small><h2>{page === 'dashboard' ? 'Dashboard' : page === 'transactions' ? 'Transaksi' : page === 'accounts' ? 'Daftar Kas' : page === 'categories' ? 'Kategori' : page === 'reports' ? 'Laporan Bulanan' : 'Pengaturan'}</h2></div><div className="top-actions"><span className="today-label"><CalendarDays size={15}/>{new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</span><button className="icon-btn" onClick={loadData} title="Muat ulang"><RefreshCw size={17}/></button></div></header>
      {notice && <div className="notice-bar" onClick={() => setNotice('')}>{notice} <X size={15}/></div>}
      {loading ? <div className="loading">Memuat data...</div> : <>
      {page === 'dashboard' && <><section className="welcome-row"><div><h1>Selamat datang 👋</h1><p>Ringkasan kondisi petty cash perusahaan.</p></div><button className="primary" onClick={() => openTransaction()} disabled={!canWrite}><Plus size={17}/>Tambah Transaksi</button></section>
        <section className="account-grid">{balances.map(a => <div className="account-card" key={a.id}><div className="account-head"><span className="account-icon"><Wallet size={20}/></span><span className="pill">Aktif</span></div><p>{a.name.toLowerCase().includes("petty cash") ? a.name : `Petty Cash ${a.name}`}</p><small>Saldo awal</small><h3>{money(a.opening_balance)}</h3><small>Saldo saat ini</small><h2>{money(a.balance)}</h2><small>Selisih saldo</small><h3>{money(a.difference)}</h3></div>)}<div className="account-card total"><div className="account-head"><span className="account-icon"><Building2 size={20}/></span><span className="pill blue">Gabungan</span></div><p>Total seluruh kas</p><h2>{money(totalBalance)}</h2><small>Saldo awal gabungan {money(balances.reduce((sum,a) => sum + Number(a.opening_balance || 0), 0))}</small><small>Selisih {money(totalBalance - balances.reduce((sum,a) => sum + Number(a.opening_balance || 0), 0))}</small></div></section>
        <section className="stats-grid"><div className="stat-card"><div className="stat-icon income"><ArrowDownCircle/></div><div><small>Kas masuk keseluruhan</small><h3>{money(totals.income)}</h3></div></div><div className="stat-card"><div className="stat-icon expense"><ArrowUpCircle/></div><div><small>Kas keluar keseluruhan</small><h3>{money(totals.expense)}</h3></div></div><div className="stat-card"><div className="stat-icon balance"><Wallet/></div><div><small>Transaksi bulan ini</small><h3>{monthRows.length} transaksi</h3></div></div></section>
        <section className="content-grid"><div className="panel"><div className="panel-head"><div><h3>Pengeluaran per kategori</h3><p>Distribusi pengeluaran bulan terpilih</p></div><input className="month-input" type="month" value={month} onChange={e => setMonth(e.target.value)}/></div>{pieData.length ? <div className="chart-wrap"><ResponsiveContainer width="100%" height={260}><PieChart><Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={92} innerRadius={55} paddingAngle={3}>{pieData.map((entry,i) => <Cell key={entry.name} fill={COLORS[i % COLORS.length]}/>)}</Pie><Tooltip formatter={v => money(v)}/></PieChart></ResponsiveContainer><div className="legend">{pieData.map((d,i) => <span key={d.name}><i style={{background:COLORS[i % COLORS.length]}}/>{d.name}</span>)}</div></div> : <div className="empty-chart">Belum ada pengeluaran pada bulan ini.</div>}</div>
        <div className="panel"><div className="panel-head"><div><h3>Ringkasan bulan ini</h3><p>{month}</p></div></div><div className="month-summary"><div><span>Uang masuk</span><b className="green">{money(monthlyIncome)}</b></div><div><span>Uang keluar</span><b className="red">{money(monthlyExpense)}</b></div><div><span>Selisih</span><b>{money(monthlyIncome-monthlyExpense)}</b></div></div><button className="secondary full" onClick={() => setPage('reports')}>Lihat laporan lengkap</button></div></section>
        <TransactionTable rows={transactions.slice(0,6)} canWrite={canWrite} onEdit={openTransaction} onDelete={deleteTransaction} /></>}
      {page === 'transactions' && <><section className="page-toolbar"><div><h1>Riwayat Transaksi</h1><p>Catat dan pantau kas masuk maupun keluar.</p></div><button className="primary" onClick={() => openTransaction()} disabled={!canWrite}><Plus size={17}/>Tambah Transaksi</button></section><div className="panel"><div className="filters"><input type="month" value={month} onChange={e => setMonth(e.target.value)}/><div className="search-box"><Search size={17}/><input placeholder="Cari transaksi..." value={search} onChange={e => setSearch(e.target.value)}/></div><button className="secondary" onClick={exportExcel}><Download size={16}/>Export Excel</button></div><TransactionTable rows={filtered} canWrite={canWrite} onEdit={openTransaction} onDelete={deleteTransaction}/></div></>}
      {page === 'accounts' && <><section className="page-toolbar"><div><h1>Daftar Kas</h1><p>Kelola saldo awal Petty Cash Kantor dan FM.</p></div><button className="primary" onClick={() => openAccount()} disabled={!isAdmin}><Plus size={17}/>Tambah Kas</button></section><div className="account-grid">{balances.map(a => <div className="account-card" key={a.id}><div className="account-head"><span className="account-icon"><Wallet/></span>{isAdmin && <button className="icon-btn" onClick={() => openAccount(a)}><Pencil size={16}/></button>}</div><p>{a.name.toLowerCase().includes("petty cash") ? a.name : `Petty Cash ${a.name}`}</p><small>Saldo awal</small><h3>{money(a.opening_balance)}</h3><small>Saldo saat ini</small><h2>{money(a.balance)}</h2><small>Selisih saldo</small><h3>{money(a.difference)}</h3></div>)}</div></>}
      {page === 'categories' && <><section className="page-toolbar"><div><h1>Kategori Transaksi</h1><p>Kategori standar dan kategori tambahan.</p></div><button className="primary" onClick={() => setModal('category')} disabled={!isAdmin}><Plus size={17}/>Tambah Kategori</button></section><div className="category-grid">{[...new Set([...DEFAULT_CATEGORIES, ...categories.map(c => c.name)])].map((c,i) => <div className="category-card" key={c}><span style={{background:COLORS[i%COLORS.length]}}/><b>{c}</b><small>{DEFAULT_CATEGORIES.includes(c) ? 'Kategori standar' : 'Kategori tambahan'}</small></div>)}</div></>}
      {page === 'reports' && <><section className="page-toolbar"><div><h1>Laporan Bulanan</h1><p>Rekap transaksi dan pengeluaran berdasarkan kategori.</p></div><div className="toolbar-actions"><input type="month" value={month} onChange={e => setMonth(e.target.value)}/><button className="primary" onClick={exportExcel}><Download size={17}/>Export Excel</button></div></section><section className="stats-grid"><div className="stat-card"><div className="stat-icon income"><ArrowDownCircle/></div><div><small>Total pemasukan</small><h3>{money(monthlyIncome)}</h3></div></div><div className="stat-card"><div className="stat-icon expense"><ArrowUpCircle/></div><div><small>Total pengeluaran</small><h3>{money(monthlyExpense)}</h3></div></div><div className="stat-card"><div className="stat-icon balance"><Wallet/></div><div><small>Selisih</small><h3>{money(monthlyIncome-monthlyExpense)}</h3></div></div></section><div className="panel"><h3>Pengeluaran berdasarkan kategori — {month}</h3>{pieData.length ? <div className="report-chart"><ResponsiveContainer width="100%" height={330}><PieChart><Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={125} label={({name,percent}) => `${name} ${(percent*100).toFixed(0)}%`}>{pieData.map((d,i)=><Cell key={d.name} fill={COLORS[i%COLORS.length]}/>)}</Pie><Tooltip formatter={v=>money(v)}/></PieChart></ResponsiveContainer></div> : <div className="empty-chart">Belum ada data untuk periode ini.</div>}</div><div className="panel"><h3>Rincian transaksi bulan {month}</h3><TransactionTable rows={monthRows} canWrite={canWrite} onEdit={openTransaction} onDelete={deleteTransaction}/></div></>}
      {page === 'settings' && <><section className="page-toolbar"><div><h1>Pengaturan Perusahaan</h1><p>Ubah nama dan logo yang tampil pada aplikasi.</p></div></section><form className="panel settings-form" onSubmit={saveCompany}><label>Nama perusahaan<input value={company.company_name || ''} onChange={e => setCompany({...company,company_name:e.target.value})} disabled={!isAdmin}/></label><div className="logo-upload-section"><span className="field-label">Logo perusahaan</span><div className="logo-upload-row">{company.logo_url ? <img className="logo-preview" src={company.logo_url} alt="Preview logo perusahaan"/> : <div className="logo-placeholder"><Building2 size={25}/><span>Belum ada logo</span></div>}<div className="logo-upload-actions"><input ref={logoInputRef} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadCompanyLogo} disabled={!isAdmin}/><button type="button" className="secondary" onClick={() => logoInputRef.current?.click()} disabled={!isAdmin}>Upload Foto</button><small>PNG, JPG, WEBP · Maksimal 2 MB</small></div></div></div><button className="primary" disabled={!isAdmin}>Simpan pengaturan</button>{!isAdmin && <small>Hanya admin yang dapat mengubah pengaturan.</small>}</form></>}
      </>}
    </main>
    {modal && <div className="modal-backdrop" onClick={() => setModal('')}><div className="modal" onClick={e => e.stopPropagation()}><div className="modal-head"><h3>{modal === 'transaction' ? editing ? 'Edit Transaksi' : 'Tambah Transaksi' : modal === 'account' ? editing ? 'Edit Kas' : 'Tambah Kas' : 'Tambah Kategori'}</h3><button className="icon-btn" onClick={() => setModal('')}><X/></button></div>
      {modal === 'transaction' && <form onSubmit={saveTransaction} className="modal-form"><label>Jenis transaksi<select value={form.type} onChange={e => setForm({...form,type:e.target.value})}><option value="expense">Kas Keluar</option><option value="income">Kas Masuk</option></select></label><label>Sumber kas<select value={form.account_id} onChange={e => setForm({...form,account_id:e.target.value})} required>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label>Tanggal<input type="date" lang="id-ID" value={form.transaction_date} onChange={e => setForm({...form,transaction_date:e.target.value})} required/></label><label>Kategori<select value={form.category} onChange={e => setForm({...form,category:e.target.value})}>{[...new Set([...DEFAULT_CATEGORIES,...categories.map(c=>c.name)])].map(c=><option key={c}>{c}</option>)}</select></label>{form.category === 'Lainnya' && <label>Kategori manual<input value={form.custom_category} onChange={e => setForm({...form,custom_category:e.target.value})} placeholder="Ketik kategori sendiri"/></label>}<label>Nominal (Rp)<input type="number" min="1" value={form.amount} onChange={e => setForm({...form,amount:e.target.value})} required/></label><label>Keterangan<input value={form.description} onChange={e => setForm({...form,description:e.target.value})} placeholder="Contoh: Pembelian ATK" required/></label><label>No. referensi (opsional)<input value={form.reference_no} onChange={e => setForm({...form,reference_no:e.target.value})}/></label><button className="primary full">Simpan Transaksi</button></form>}
      {modal === 'account' && <form onSubmit={saveAccount} className="modal-form"><label>Nama kas<input value={accountForm.name} onChange={e => setAccountForm({...accountForm,name:e.target.value})} placeholder="Petty Cash Kantor / FM" required/></label><label>Saldo awal (Rp)<input type="number" min="0" value={accountForm.opening_balance} onChange={e => setAccountForm({...accountForm,opening_balance:e.target.value})} required/></label><button className="primary full">Simpan Kas</button></form>}
      {modal === 'category' && <form onSubmit={saveCategory} className="modal-form"><label>Nama kategori baru<input name="category_name" placeholder="Nama kategori" required/></label><button className="primary full">Tambah Kategori</button></form>}
    </div></div>}
  </div>;
}

function TransactionTable({ rows, canWrite, onEdit, onDelete }) {
  return <div className="table-wrap"><table><thead><tr><th>Tanggal</th><th>Kas</th><th>Kategori</th><th>Keterangan</th><th>Jenis</th><th>Nominal</th>{canWrite && <th>Aksi</th>}</tr></thead><tbody>{rows.length ? rows.map(t=><tr key={t.id}><td>{new Date(t.transaction_date+'T00:00:00').toLocaleDateString('id-ID')}</td><td>{t.cash_accounts?.name || '—'}</td><td><span className="category-pill">{t.category}</span></td><td>{t.description}</td><td><span className={t.type==='income'?'type-income':'type-expense'}>{t.type==='income'?'Masuk':'Keluar'}</span></td><td className={t.type==='income'?'green':'red'}>{money(t.amount)}</td>{canWrite && <td><div className="row-actions"><button className="icon-btn" onClick={()=>onEdit(t)} title="Edit"><Pencil size={15}/></button><button className="icon-btn danger" onClick={()=>onDelete(t)} title="Hapus"><Trash2 size={15}/></button></div></td>}</tr>) : <tr><td colSpan="7" className="empty-row">Belum ada transaksi.</td></tr>}</tbody></table></div>;
}
