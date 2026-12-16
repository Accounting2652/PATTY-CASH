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
const formatClaimDate = value => value ? new Date(`${value}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }) : '';

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState('dashboard');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [claims, setClaims] = useState([]);
  const [claimEditing, setClaimEditing] = useState(null);
  const [claimForm, setClaimForm] = useState({ claim_date: today(), applicant: '', account_id: '', claim_type: 'ATK', purpose: '', bank: '', account_name: '', account_number: '', received_by: '', approved_by: '', notes: '', items: Array.from({length:14}, () => ({name:'', qty:'', unit:'', price:''})) });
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
    if (!claimForm.account_id && accounts.length) setClaimForm(previous => ({ ...previous, account_id: accounts[0].id }));
  }, [accounts, claimForm.account_id]);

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
    const [p, a, t, c, s, claimResult] = await Promise.all([
      supabase.from('profiles').select('*').single(),
      supabase.from('cash_accounts').select('*').order('created_at'),
      supabase.from('transactions').select('*, cash_accounts(name)').order('transaction_date', { ascending: false }),
      supabase.from('categories').select('*').order('name'),
      supabase.from('company_settings').select('*').limit(1).maybeSingle(),
      supabase.from('claim_requests').select('*').order('created_at', { ascending: false })
    ]);
    if (p.data) setProfile(p.data);
    if (a.data) setAccounts(a.data);
    if (t.data) setTransactions(t.data);
    if (c.data) setCategories(c.data);
    if (s.data) setCompany(s.data);
    if (claimResult.data) setClaims(claimResult.data);
    const err = [p.error, a.error, t.error, c.error, claimResult.error].find(Boolean);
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
      reference_no: null
    };
    const wasEditing = Boolean(editing);
    try {
      if (wasEditing && editing.account_id === form.account_id && editing.reference_no) {
        payload.reference_no = editing.reference_no;
      } else {
        payload.reference_no = (await createReferenceNumbers(form.account_id, 1))[0];
      }
    } catch (error) {
      return setNotice(error.message);
    }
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

  function referencePrefix(accountId) {
    const account = accounts.find(item => item.id === accountId);
    return /\bfm\b/i.test(account?.name || '') ? 'PCFM' : 'PCK';
  }

  async function createReferenceNumbers(accountId, quantity = 1) {
    const prefix = referencePrefix(accountId);
    const { data, error } = await supabase
      .from('transactions')
      .select('reference_no')
      .eq('account_id', accountId)
      .like('reference_no', prefix + '-%');
    if (error) throw new Error('Nomor referensi gagal dibuat: ' + error.message);
    const lastNumber = (data || []).reduce((max, row) => {
      const match = String(row.reference_no || '').match(new RegExp('^' + prefix + '-(\\d{5})$'));
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return Array.from({ length: quantity }, (_, index) =>
      prefix + '-' + String(lastNumber + index + 1).padStart(5, '0')
    );
  }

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

  const claimTotal = claimForm.items.reduce((sum, item) => sum + (Number(item.qty || 0) * Number(item.price || 0)), 0);
  function newClaim() {
    setClaimEditing(null);
    setClaimForm({ claim_date: today(), applicant: '', account_id: accounts[0]?.id || '', claim_type: DEFAULT_CATEGORIES[0], purpose: '', bank: '', account_name: '', account_number: '', received_by: '', approved_by: '', notes: '', items: Array.from({length:14}, () => ({name:'', qty:'', unit:'', price:''})) });
  }
  async function saveClaim(e) {
    e.preventDefault();
    if (!supabase || !session?.user?.id) return setNotice('Sesi login tidak ditemukan. Silakan login ulang.');
    if (!canWrite) return setNotice('Akun ini belum memiliki izin untuk membuat transaksi kas keluar.');
    if (!claimForm.applicant.trim()) return setNotice('Nama pengaju wajib diisi.');
    if (!claimForm.claim_type) return setNotice('Pilih kategori pengajuan.');
    const filledItems = claimForm.items.filter(item => item.name.trim() && Number(item.qty) > 0 && Number(item.price) > 0);
    if (!filledItems.length) return setNotice('Isi minimal satu rincian barang dengan qty dan harga satuan.');
    if (claimForm.items.some(item => item.name.trim() && (!(Number(item.qty) > 0) || !(Number(item.price) > 0)))) return setNotice('Qty dan harga satuan setiap rincian harus lebih besar dari nol.');
    const total = filledItems.reduce((sum,item) => sum + Number(item.qty) * Number(item.price), 0);
    const payload = { ...claimForm, total, created_by: session.user.id };
    const wasEditing = Boolean(claimEditing);
    let claimId = claimEditing?.id;
    const savedClaim = wasEditing
      ? await supabase.from('claim_requests').update(payload).eq('id', claimId).select('id').single()
      : await supabase.from('claim_requests').insert(payload).select('id').single();
    if (savedClaim.error) return setNotice('Pengajuan gagal disimpan: ' + savedClaim.error.message);
    claimId = savedClaim.data.id;
    const oldReferenceNumbers = wasEditing
      ? (claimEditing.items || []).map(item => item.reference_no).filter(Boolean)
      : [];
    const oldRows = wasEditing
      ? oldReferenceNumbers.length
        ? await supabase.from('transactions').select('id').in('reference_no', oldReferenceNumbers)
        : await supabase.from('transactions').select('id').like('reference_no', `CLAIM-${claimId}-%`)
      : { data: [], error: null };
    if (oldRows.error) return setNotice('Pengajuan tersimpan, tetapi transaksi lama tidak dapat diperiksa: ' + oldRows.error.message);
    let claimReferences;
    try {
      claimReferences = await createReferenceNumbers(claimForm.account_id || accounts[0]?.id, filledItems.length);
    } catch (error) {
      return setNotice(error.message);
    }
    const referenceByItem = new Map();
    filledItems.forEach((item, index) => referenceByItem.set(item, claimReferences[index]));
    const savedItems = claimForm.items.map(item => item.name.trim() && Number(item.qty) > 0 && Number(item.price) > 0
      ? { ...item, reference_no: referenceByItem.get(item) }
      : item);
    const updatedClaim = await supabase.from('claim_requests').update({ items: savedItems }).eq('id', claimId);
    if (updatedClaim.error) return setNotice('Nomor referensi dibuat, tetapi gagal disimpan pada pengajuan: ' + updatedClaim.error.message);
    const transactionRows = filledItems.map((item, index) => ({
      account_id: claimForm.account_id || accounts[0]?.id,
      transaction_date: claimForm.claim_date,
      type: 'expense',
      category: claimForm.claim_type,
      description: `${item.name} — Qty: ${item.qty} ${item.unit || ''} — Harga satuan: ${money(item.price)}`.trim(),
      amount: Number(item.qty) * Number(item.price),
      reference_no: claimReferences[index],
      created_by: session.user.id
    }));
    const inserted = await supabase.from('transactions').insert(transactionRows);
    if (inserted.error) {
      if (!wasEditing) await supabase.from('claim_requests').delete().eq('id', claimId);
      return setNotice('Pengajuan klaim tersimpan, tetapi transaksi kas keluar gagal dibuat: ' + inserted.error.message);
    }
    const oldIds = (oldRows.data || []).map(row => row.id);
    if (oldIds.length) {
      const removed = await supabase.from('transactions').delete().in('id', oldIds);
      if (removed.error) return setNotice('Transaksi baru sudah dibuat, tetapi transaksi lama gagal dibersihkan: ' + removed.error.message);
    }
    setNotice(wasEditing ? 'Pengajuan diperbarui dan transaksi kas keluar disinkronkan.' : 'Pengajuan tersimpan dan otomatis masuk ke transaksi kas keluar.');
    newClaim();
    const { data } = await supabase.from('claim_requests').select('*').order('created_at', { ascending: false });
    if (data) setClaims(data);
    await loadData();
  }
  async function deleteClaim(row) {
    if (!confirm('Hapus pengajuan klaim ini beserta transaksi kas keluarnya?')) return;
    const savedReferences = (row.items || []).map(item => item.reference_no).filter(Boolean);
    const linked = savedReferences.length
      ? await supabase.from('transactions').select('id').in('reference_no', savedReferences)
      : await supabase.from('transactions').select('id').like('reference_no', `CLAIM-${row.id}-%`);
    if (linked.error) return setNotice('Gagal memeriksa transaksi terkait: ' + linked.error.message);
    const ids = (linked.data || []).map(item => item.id);
    if (ids.length) {
      const removed = await supabase.from('transactions').delete().in('id', ids);
      if (removed.error) return setNotice('Transaksi kas keluar gagal dihapus: ' + removed.error.message);
    }
    const { error } = await supabase.from('claim_requests').delete().eq('id', row.id);
    if (error) return setNotice('Transaksi kas keluar sudah dihapus, tetapi pengajuan gagal dihapus: ' + error.message);
    setClaims(claims.filter(item => item.id !== row.id));
    setNotice('Pengajuan dan transaksi kas keluar terkait berhasil dihapus.');
    await loadData();
  }
  function editClaim(row) {
    setClaimEditing(row);
    setClaimForm({ ...row, account_id: row.account_id || accounts[0]?.id || '', claim_type: row.claim_type || DEFAULT_CATEGORIES[0], items: Array.from({length:14}, (_,i)=>row.items?.[i] || {name:'',qty:'',unit:'',price:''}) });
    window.scrollTo({top:0, behavior:'smooth'});
  }
  function printClaim(row = null) {
    if (row) { setClaimForm({ ...row, items: Array.from({length:14}, (_,i)=>row.items?.[i] || {name:'',qty:'',unit:'',price:''}) }); }
    setTimeout(() => window.print(), 100);
  }


  if (!supabase) return <div className="setup-screen"><div className="login-card"><div className="brand-mark"><Wallet /></div><h1>Petty Cash Management</h1><p>Hubungkan aplikasi ke proyek Supabase kamu.</p><div className="setup-steps"><b>Konfigurasi GitHub Pages / hosting web</b><p>Tambahkan environment variables berikut pada platform hosting yang kamu gunakan:</p><code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_ANON_KEY</code><p>Ambil URL dan anon/public key dari Supabase → Project Settings → API. Jangan gunakan service_role key.</p></div><p className="muted">Database schema tersedia di folder <b>supabase/schema.sql</b>.</p></div></div>;

  if (!session) return <div className="setup-screen"><form className="login-card" onSubmit={signIn}><div className="brand-mark"><Wallet /></div><h1>Petty Cash</h1><p>Masuk untuk mengelola kas Kantor dan FM.</p>{authMode === 'signup' && <input placeholder="Nama lengkap" value={authName} onChange={e => setAuthName(e.target.value)} required />}<input type="email" placeholder="Email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} required /><input type="password" placeholder="Password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} required minLength="6" /><button className="primary full" type="submit">{authMode === 'signup' ? 'Daftar akun' : 'Masuk'}</button><button type="button" className="text-button" onClick={resetPassword}>Lupa password?</button><button type="button" className="text-button" onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}>{authMode === 'login' ? 'Buat akun baru' : 'Kembali ke login'}</button>{notice && <div className="notice">{notice}</div>}</form></div>;

  return <div className="app-shell">
    <aside className={mobileMenu ? 'sidebar open' : 'sidebar'}><div className="brand"><div className="brand-mark small"><Wallet /></div><div><b>Petty Cash</b><small>Management System</small></div><button className="icon-btn mobile-close" onClick={() => setMobileMenu(false)}><X /></button></div>
      <div className="company-mini">{company.logo_url ? <img src={company.logo_url} /> : <Building2 />}<span>{company.company_name}</span></div>
      <nav>{[['dashboard','Dashboard',LayoutDashboard],['transactions','Transaksi',ReceiptText],['accounts','Daftar Kas',Wallet],['categories','Kategori',Tags],['reports','Laporan',ChartNoAxesColumn],['claims','Pengajuan Klaim',ReceiptText],['settings','Pengaturan',Settings]].map(([id,label,Icon]) => <button key={id} className={page === id ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(id); setMobileMenu(false); }}><Icon size={18}/>{label}</button>)}</nav>
      <div className="sidebar-bottom"><div className="user-info"><div className="avatar">{(profile?.full_name || session.user.email).slice(0,1).toUpperCase()}</div><div><b>{profile?.full_name || session.user.email}</b><small>{profile?.role || 'user'}</small></div></div><button className="nav-item" onClick={() => supabase.auth.signOut()}><LogOut size={18}/>Keluar</button></div>
    </aside>
    {mobileMenu && <div className="scrim" onClick={() => setMobileMenu(false)} />}
    <main className="main-content"><header className="topbar"><button className="icon-btn menu-toggle" onClick={() => setMobileMenu(true)}><Menu/></button><div><small>Workspace / {page}</small><h2>{page === 'dashboard' ? 'Dashboard' : page === 'transactions' ? 'Transaksi' : page === 'accounts' ? 'Daftar Kas' : page === 'categories' ? 'Kategori' : page === 'reports' ? 'Laporan Bulanan' : page === 'claims' ? 'Pengajuan Klaim' : 'Pengaturan'}</h2></div><div className="top-actions"><span className="today-label"><CalendarDays size={15}/>{new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</span><button className="icon-btn" onClick={loadData} title="Muat ulang"><RefreshCw size={17}/></button></div></header>
      {notice && <div className="notice-bar" onClick={() => setNotice('')}>{notice} <X size={15}/></div>}
      {loading ? <div className="loading">Memuat data...</div> : <>
      {page === 'dashboard' && <><section className="welcome-row"><div><h1>Selamat datang 👋</h1><p>Ringkasan kondisi petty cash perusahaan.</p></div><button className="primary" onClick={() => openTransaction()} disabled={!canWrite}><Plus size={17}/>Tambah Transaksi</button></section>
        <section className="account-grid">{balances.map(a => <div className="account-card" key={a.id}><div className="account-head"><span className="account-icon"><Wallet size={20}/></span><span className="pill">Aktif</span></div><p>{a.name.toLowerCase().includes("petty cash") ? a.name : `Petty Cash ${a.name}`}</p><small>Saldo awal</small><h3>{money(a.opening_balance)}</h3><small>Saldo saat ini</small><h2>{money(a.balance)}</h2><small>Selisih saldo</small><h3>{money(a.difference)}</h3></div>)}<div className="account-card total"><div className="account-head"><span className="account-icon"><Building2 size={20}/></span><span className="pill blue">Gabungan</span></div><p>Total seluruh kas</p><h2>{money(totalBalance)}</h2><small>Saldo awal gabungan {money(balances.reduce((sum,a) => sum + Number(a.opening_balance || 0), 0))}</small><small>Selisih {money(totalBalance - balances.reduce((sum,a) => sum + Number(a.opening_balance || 0), 0))}</small></div></section>
        <section className="stats-grid"><div className="stat-card"><div className="stat-icon income"><ArrowDownCircle/></div><div><small>Kas masuk keseluruhan</small><h3>{money(totals.income)}</h3></div></div><div className="stat-card"><div className="stat-icon expense"><ArrowUpCircle/></div><div><small>Kas keluar keseluruhan</small><h3>{money(totals.expense)}</h3></div></div><div className="stat-card"><div className="stat-icon balance"><Wallet/></div><div><small>Transaksi bulan ini</small><h3>{monthRows.length} transaksi</h3></div></div></section>
        <section className="content-grid"><div className="panel"><div className="panel-head"><div><h3>Pengeluaran per kategori</h3><p>Distribusi pengeluaran bulan terpilih</p></div><input className="month-input" type="month" value={month} onChange={e => setMonth(e.target.value)}/></div>{pieData.length ? <div className="chart-wrap"><ResponsiveContainer width="100%" height={260}><PieChart><Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={92} innerRadius={55} paddingAngle={3}>{pieData.map((entry,i) => <Cell key={entry.name} fill={COLORS[i % COLORS.length]}/>)}</Pie><Tooltip formatter={v => money(v)}/></PieChart></ResponsiveContainer><div className="legend">{pieData.map((d,i) => <span key={d.name}><i style={{background:COLORS[i % COLORS.length]}}/>{d.name}</span>)}</div></div> : <div className="empty-chart">Belum ada pengeluaran pada bulan ini.</div>}</div>
        <div className="panel"><div className="panel-head"><div><h3>Ringkasan bulan ini</h3><p>{month}</p></div></div><div className="month-summary"><div><span>Uang masuk</span><b className="green">{money(monthlyIncome)}</b></div><div><span>Uang keluar</span><b className="red">{money(monthlyExpense)}</b></div><div><span>Selisih</span><b>{money(monthlyIncome-monthlyExpense)}</b></div></div><button className="secondary full" onClick={() => setPage('reports')}>Lihat laporan lengkap</button></div></section>
        <TransactionTable rows={transactions.slice(0,6)} canWrite={canWrite} onEdit={openTransaction} onDelete={deleteTransaction} /></>}
      {page === 'transactions' && <><section className="page-toolbar"><div><h1>Riwayat Transaksi</h1><p>Catat dan pantau kas masuk maupun keluar.</p></div><button className="primary" onClick={() => openTransaction()} disabled={!canWrite}><Plus size={17}/>Tambah Transaksi</button></section><div className="panel"><div className="filters"><input type="month" value={month} onChange={e => setMonth(e.target.value)}/><div className="search-box"><Search size={17}/><input placeholder="Cari transaksi..." value={search} onChange={e => setSearch(e.target.value)}/></div><button className="secondary" onClick={exportExcel}><Download size={16}/>Export Excel</button></div><TransactionTable rows={filtered} canWrite={canWrite} onEdit={openTransaction} onDelete={deleteTransaction}/></div></>}
      {page === 'claims' && <div className="claim-page">
        <section className="page-toolbar no-print"><div><h1>Pengajuan Klaim</h1><p>Buat, simpan, edit, hapus, dan cetak formulir pengajuan klaim.</p></div><button className="secondary" onClick={newClaim}>Form Baru</button></section>
        <form className="panel claim-form" onSubmit={saveClaim}>
          <div className="claim-paper">
            <h2>PT. ABDI PUTRA PRATAMA</h2><h3>FORM PENGAJUAN KAS KECIL (PETTY CASH)</h3>
            <div className="claim-docno">No. Dok : ____________________</div>
            <div className="claim-head-grid"><div className="claim-fields">
              <label>Hari / Tanggal<strong className="claim-date-formatted">{formatClaimDate(claimForm.claim_date)}</strong><input type="date" value={claimForm.claim_date} onChange={e=>setClaimForm({...claimForm,claim_date:e.target.value})}/></label>
              <label>Nama Pengaju<input value={claimForm.applicant} onChange={e=>setClaimForm({...claimForm,applicant:e.target.value})} required/></label>
              <label>Jenis Klaim / Kategori<select value={claimForm.claim_type} onChange={e=>setClaimForm({...claimForm,claim_type:e.target.value})}>{[...new Set([...DEFAULT_CATEGORIES,...categories.map(c=>c.name)])].map(category=><option key={category} value={category}>{category}</option>)}</select></label>
              <label>Transaksi<input value={claimForm.purpose} onChange={e=>setClaimForm({...claimForm,purpose:e.target.value})}/></label>
              <label>Bank<input value={claimForm.bank} onChange={e=>setClaimForm({...claimForm,bank:e.target.value})}/></label>
              <label>Nama Pemilik Rekening<input value={claimForm.account_name} onChange={e=>setClaimForm({...claimForm,account_name:e.target.value})}/></label>
              <label>No. Rekening<input value={claimForm.account_number} onChange={e=>setClaimForm({...claimForm,account_number:e.target.value})}/></label>
            </div><div className="claim-sign"><div><b>Diterima</b><div className="sign-space"></div><input placeholder="Nama penerima" value={claimForm.received_by} onChange={e=>setClaimForm({...claimForm,received_by:e.target.value})}/></div><div><b>Disetujui</b><div className="sign-space"></div><input placeholder="Nama penyetuju" value={claimForm.approved_by} onChange={e=>setClaimForm({...claimForm,approved_by:e.target.value})}/></div></div></div>
            <h4>Rincian Klaim :</h4><div className="table-wrap"><table className="claim-items"><thead><tr><th>NO</th><th>NAMA BARANG / RINCIAN KLAIM</th><th>QTY</th><th>SATUAN</th><th>HARGA SATUAN</th><th>JUMLAH</th></tr></thead><tbody>{claimForm.items.map((item,i)=><tr key={i}><td>{i+1}</td><td><input value={item.name} onChange={e=>setClaimForm({...claimForm,items:claimForm.items.map((v,j)=>j===i?{...v,name:e.target.value}:v)})}/></td><td><input type="number" min="0" step="any" value={item.qty} onChange={e=>setClaimForm({...claimForm,items:claimForm.items.map((v,j)=>j===i?{...v,qty:e.target.value}:v)})}/></td><td><input value={item.unit} onChange={e=>setClaimForm({...claimForm,items:claimForm.items.map((v,j)=>j===i?{...v,unit:e.target.value}:v)})}/></td><td><input type="number" min="0" value={item.price} onChange={e=>setClaimForm({...claimForm,items:claimForm.items.map((v,j)=>j===i?{...v,price:e.target.value}:v)})}/></td><td>{money(Number(item.qty||0)*Number(item.price||0))}</td></tr>)}</tbody><tfoot><tr><th colSpan="5">TOTAL KLAIM</th><th>{money(claimTotal)}</th></tr></tfoot></table></div>
            <label className="claim-notes">Catatan / Keterangan<textarea value={claimForm.notes} onChange={e=>setClaimForm({...claimForm,notes:e.target.value})} rows="3"/></label>
            <p className="claim-warning">- Transaksi yang tidak ada bukti bon / kuitansi tidak dapat diklaim perusahaan.<br/>- Bon dan kuitansi WAJIB dilampirkan.</p>
          </div>
          <div className="claim-actions"><button className="primary" type="submit">Simpan Pengajuan</button><button className="secondary" type="button" onClick={()=>printClaim()}>Cetak Formulir</button></div>
        </form>
        <div className="panel no-print"><h3>Riwayat Pengajuan Klaim</h3><div className="table-wrap"><table><thead><tr><th>Tanggal</th><th>Nama Pengaju</th><th>Transaksi</th><th>Total</th><th>Aksi</th></tr></thead><tbody>{claims.length ? claims.map(row=><tr key={row.id}><td>{row.claim_date}</td><td>{row.applicant}</td><td>{row.purpose}</td><td>{money(row.total)}</td><td><div className="row-actions">{row.created_by === session.user.id && <><button className="icon-btn" onClick={()=>editClaim(row)} title="Edit"><Pencil size={15}/></button><button className="icon-btn danger" onClick={()=>deleteClaim(row)} title="Hapus"><Trash2 size={15}/></button></>}<button className="icon-btn" onClick={()=>printClaim(row)} title="Cetak">Cetak</button></div></td></tr>) : <tr><td colSpan="5" className="empty-row">Belum ada pengajuan klaim.</td></tr>}</tbody></table></div></div>
      </div>}

            {page === 'accounts' && <><section className="page-toolbar"><div><h1>Daftar Kas</h1><p>Kelola saldo awal Petty Cash Kantor dan FM.</p></div><button className="primary" onClick={() => openAccount()} disabled={!isAdmin}><Plus size={17}/>Tambah Kas</button></section><div className="account-grid">{balances.map(a => <div className="account-card" key={a.id}><div className="account-head"><span className="account-icon"><Wallet/></span>{isAdmin && <button className="icon-btn" onClick={() => openAccount(a)}><Pencil size={16}/></button>}</div><p>{a.name.toLowerCase().includes("petty cash") ? a.name : `Petty Cash ${a.name}`}</p><small>Saldo awal</small><h3>{money(a.opening_balance)}</h3><small>Saldo saat ini</small><h2>{money(a.balance)}</h2><small>Selisih saldo</small><h3>{money(a.difference)}</h3></div>)}</div></>}
      {page === 'categories' && <><section className="page-toolbar"><div><h1>Kategori Transaksi</h1><p>Kategori standar dan kategori tambahan.</p></div><button className="primary" onClick={() => setModal('category')} disabled={!isAdmin}><Plus size={17}/>Tambah Kategori</button></section><div className="category-grid">{[...new Set([...DEFAULT_CATEGORIES, ...categories.map(c => c.name)])].map((c,i) => <div className="category-card" key={c}><span style={{background:COLORS[i%COLORS.length]}}/><b>{c}</b><small>{DEFAULT_CATEGORIES.includes(c) ? 'Kategori standar' : 'Kategori tambahan'}</small></div>)}</div></>}
      {page === 'reports' && <><section className="page-toolbar"><div><h1>Laporan Bulanan</h1><p>Rekap transaksi dan pengeluaran berdasarkan kategori.</p></div><div className="toolbar-actions"><input type="month" value={month} onChange={e => setMonth(e.target.value)}/><button className="primary" onClick={exportExcel}><Download size={17}/>Export Excel</button></div></section><section className="stats-grid"><div className="stat-card"><div className="stat-icon income"><ArrowDownCircle/></div><div><small>Total pemasukan</small><h3>{money(monthlyIncome)}</h3></div></div><div className="stat-card"><div className="stat-icon expense"><ArrowUpCircle/></div><div><small>Total pengeluaran</small><h3>{money(monthlyExpense)}</h3></div></div><div className="stat-card"><div className="stat-icon balance"><Wallet/></div><div><small>Selisih</small><h3>{money(monthlyIncome-monthlyExpense)}</h3></div></div></section><div className="panel"><h3>Pengeluaran berdasarkan kategori — {month}</h3>{pieData.length ? <div className="report-chart"><ResponsiveContainer width="100%" height={330}><PieChart><Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={125} label={({name,percent}) => `${name} ${(percent*100).toFixed(0)}%`}>{pieData.map((d,i)=><Cell key={d.name} fill={COLORS[i%COLORS.length]}/>)}</Pie><Tooltip formatter={v=>money(v)}/></PieChart></ResponsiveContainer></div> : <div className="empty-chart">Belum ada data untuk periode ini.</div>}</div><div className="panel"><h3>Rincian transaksi bulan {month}</h3><TransactionTable rows={monthRows} canWrite={canWrite} onEdit={openTransaction} onDelete={deleteTransaction}/></div></>}
      {page === 'settings' && <><section className="page-toolbar"><div><h1>Pengaturan Perusahaan</h1><p>Ubah nama dan logo yang tampil pada aplikasi.</p></div></section><form className="panel settings-form" onSubmit={saveCompany}><label>Nama perusahaan<input value={company.company_name || ''} onChange={e => setCompany({...company,company_name:e.target.value})} disabled={!isAdmin}/></label><div className="logo-upload-section"><span className="field-label">Logo perusahaan</span><div className="logo-upload-row">{company.logo_url ? <img className="logo-preview" src={company.logo_url} alt="Preview logo perusahaan"/> : <div className="logo-placeholder"><Building2 size={25}/><span>Belum ada logo</span></div>}<div className="logo-upload-actions"><input ref={logoInputRef} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadCompanyLogo} disabled={!isAdmin}/><button type="button" className="secondary" onClick={() => logoInputRef.current?.click()} disabled={!isAdmin}>Upload Foto</button><small>PNG, JPG, WEBP · Maksimal 2 MB</small></div></div></div><button className="primary" disabled={!isAdmin}>Simpan pengaturan</button>{!isAdmin && <small>Hanya admin yang dapat mengubah pengaturan.</small>}</form></>}
      </>}
    </main>
    {modal && <div className="modal-backdrop" onClick={() => setModal('')}><div className="modal" onClick={e => e.stopPropagation()}><div className="modal-head"><h3>{modal === 'transaction' ? editing ? 'Edit Transaksi' : 'Tambah Transaksi' : modal === 'account' ? editing ? 'Edit Kas' : 'Tambah Kas' : 'Tambah Kategori'}</h3><button className="icon-btn" onClick={() => setModal('')}><X/></button></div>
      {modal === 'transaction' && <form onSubmit={saveTransaction} className="modal-form"><label>Jenis transaksi<select value={form.type} onChange={e => setForm({...form,type:e.target.value})}><option value="expense">Kas Keluar</option><option value="income">Kas Masuk</option></select></label><label>Sumber kas<select value={form.account_id} onChange={e => setForm({...form,account_id:e.target.value})} required>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label>Tanggal<input type="date" lang="id-ID" value={form.transaction_date} onChange={e => setForm({...form,transaction_date:e.target.value})} required/></label><label>Kategori<select value={form.category} onChange={e => setForm({...form,category:e.target.value})}>{[...new Set([...DEFAULT_CATEGORIES,...categories.map(c=>c.name)])].map(c=><option key={c}>{c}</option>)}</select></label>{form.category === 'Lainnya' && <label>Kategori manual<input value={form.custom_category} onChange={e => setForm({...form,custom_category:e.target.value})} placeholder="Ketik kategori sendiri"/></label>}<label>Nominal (Rp)<input type="number" min="1" value={form.amount} onChange={e => setForm({...form,amount:e.target.value})} required/></label><label>Keterangan<input value={form.description} onChange={e => setForm({...form,description:e.target.value})} placeholder="Contoh: Pembelian ATK" required/></label><label>No. Referensi<input value={editing?.reference_no || 'Otomatis saat disimpan'} readOnly/></label><button className="primary full">Simpan Transaksi</button></form>}
      {modal === 'account' && <form onSubmit={saveAccount} className="modal-form"><label>Nama kas<input value={accountForm.name} onChange={e => setAccountForm({...accountForm,name:e.target.value})} placeholder="Petty Cash Kantor / FM" required/></label><label>Saldo awal (Rp)<input type="number" min="0" value={accountForm.opening_balance} onChange={e => setAccountForm({...accountForm,opening_balance:e.target.value})} required/></label><button className="primary full">Simpan Kas</button></form>}
      {modal === 'category' && <form onSubmit={saveCategory} className="modal-form"><label>Nama kategori baru<input name="category_name" placeholder="Nama kategori" required/></label><button className="primary full">Tambah Kategori</button></form>}
    </div></div>}
  </div>;
}

function TransactionTable({ rows, canWrite, onEdit, onDelete }) {
  return <div className="table-wrap"><table><thead><tr><th>Tanggal</th><th>Kas</th><th>Kategori</th><th>Keterangan</th><th>No. Referensi</th><th>Jenis</th><th>Nominal</th>{canWrite && <th>Aksi</th>}</tr></thead><tbody>{rows.length ? rows.map(t=><tr key={t.id}><td>{new Date(t.transaction_date+'T00:00:00').toLocaleDateString('id-ID')}</td><td>{t.cash_accounts?.name || '—'}</td><td><span className="category-pill">{t.category}</span></td><td>{t.description}</td><td>{t.reference_no || '—'}</td><td><span className={t.type==='income'?'type-income':'type-expense'}>{t.type==='income'?'Masuk':'Keluar'}</span></td><td className={t.type==='income'?'green':'red'}>{money(t.amount)}</td>{canWrite && <td><div className="row-actions"><button className="icon-btn" onClick={()=>onEdit(t)} title="Edit"><Pencil size={15}/></button><button className="icon-btn danger" onClick={()=>onDelete(t)} title="Hapus"><Trash2 size={15}/></button></div></td>}</tr>) : <tr><td colSpan="7" className="empty-row">Belum ada transaksi.</td></tr>}</tbody></table></div>;
}
));
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0);
    return Array.from({ length: quantity }, (_, index) =>
      prefix + '-' + String(lastNumber + index + 1).padStart(5, '0')
    );
  }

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

  const claimTotal = claimForm.items.reduce((sum, item) => sum + (Number(item.qty || 0) * Number(item.price || 0)), 0);
  function newClaim() {
    setClaimEditing(null);
    setClaimForm({ claim_date: today(), applicant: '', account_id: accounts[0]?.id || '', claim_type: DEFAULT_CATEGORIES[0], purpose: '', bank: '', account_name: '', account_number: '', received_by: '', approved_by: '', notes: '', items: Array.from({length:14}, () => ({name:'', qty:'', unit:'', price:''})) });
  }
  async function saveClaim(e) {
    e.preventDefault();
    if (!supabase || !session?.user?.id) return setNotice('Sesi login tidak ditemukan. Silakan login ulang.');
    if (!canWrite) return setNotice('Akun ini belum memiliki izin untuk membuat transaksi kas keluar.');
    if (!claimForm.applicant.trim()) return setNotice('Nama pengaju wajib diisi.');
    if (!claimForm.claim_type) return setNotice('Pilih kategori pengajuan.');
    const filledItems = claimForm.items.filter(item => item.name.trim() && Number(item.qty) > 0 && Number(item.price) > 0);
    if (!filledItems.length) return setNotice('Isi minimal satu rincian barang dengan qty dan harga satuan.');
    if (claimForm.items.some(item => item.name.trim() && (!(Number(item.qty) > 0) || !(Number(item.price) > 0)))) return setNotice('Qty dan harga satuan setiap rincian harus lebih besar dari nol.');
    const total = filledItems.reduce((sum,item) => sum + Number(item.qty) * Number(item.price), 0);
    const payload = { ...claimForm, total, created_by: session.user.id };
    const wasEditing = Boolean(claimEditing);
    let claimId = claimEditing?.id;
    const savedClaim = wasEditing
      ? await supabase.from('claim_requests').update(payload).eq('id', claimId).select('id').single()
      : await supabase.from('claim_requests').insert(payload).select('id').single();
    if (savedClaim.error) return setNotice('Pengajuan gagal disimpan: ' + savedClaim.error.message);
    claimId = savedClaim.data.id;
    const oldRows = wasEditing
      ? await supabase.from('transactions').select('id').like('reference_no', `CLAIM-${claimId}-%`)
      : { data: [], error: null };
    if (oldRows.error) return setNotice('Pengajuan tersimpan, tetapi transaksi lama tidak dapat diperiksa: ' + oldRows.error.message);
    const transactionRows = filledItems.map((item, index) => ({
      account_id: claimForm.account_id || accounts[0]?.id,
      transaction_date: claimForm.claim_date,
      type: 'expense',
      category: claimForm.claim_type,
      description: `${item.name} — Qty: ${item.qty} ${item.unit || ''} — Harga satuan: ${money(item.price)}`.trim(),
      amount: Number(item.qty) * Number(item.price),
      reference_no: `CLAIM-${claimId}-${Date.now()}-${index + 1}`,
      created_by: session.user.id
    }));
    const inserted = await supabase.from('transactions').insert(transactionRows);
    if (inserted.error) {
      if (!wasEditing) await supabase.from('claim_requests').delete().eq('id', claimId);
      return setNotice('Pengajuan klaim tersimpan, tetapi transaksi kas keluar gagal dibuat: ' + inserted.error.message);
    }
    const oldIds = (oldRows.data || []).map(row => row.id);
    if (oldIds.length) {
      const removed = await supabase.from('transactions').delete().in('id', oldIds);
      if (removed.error) return setNotice('Transaksi baru sudah dibuat, tetapi transaksi lama gagal dibersihkan: ' + removed.error.message);
    }
    setNotice(wasEditing ? 'Pengajuan diperbarui dan transaksi kas keluar disinkronkan.' : 'Pengajuan tersimpan dan otomatis masuk ke transaksi kas keluar.');
    newClaim();
    const { data } = await supabase.from('claim_requests').select('*').order('created_at', { ascending: false });
    if (data) setClaims(data);
    await loadData();
  }
  async function deleteClaim(row) {
    if (!confirm('Hapus pengajuan klaim ini beserta transaksi kas keluarnya?')) return;
    const linked = await supabase.from('transactions').select('id').like('reference_no', `CLAIM-${row.id}-%`);
    if (linked.error) return setNotice('Gagal memeriksa transaksi terkait: ' + linked.error.message);
    const ids = (linked.data || []).map(item => item.id);
    if (ids.length) {
      const removed = await supabase.from('transactions').delete().in('id', ids);
      if (removed.error) return setNotice('Transaksi kas keluar gagal dihapus: ' + removed.error.message);
    }
    const { error } = await supabase.from('claim_requests').delete().eq('id', row.id);
    if (error) return setNotice('Transaksi kas keluar sudah dihapus, tetapi pengajuan gagal dihapus: ' + error.message);
    setClaims(claims.filter(item => item.id !== row.id));
    setNotice('Pengajuan dan transaksi kas keluar terkait berhasil dihapus.');
    await loadData();
  }
  function editClaim(row) {
    setClaimEditing(row);
    setClaimForm({ ...row, account_id: row.account_id || accounts[0]?.id || '', claim_type: row.claim_type || DEFAULT_CATEGORIES[0], items: Array.from({length:14}, (_,i)=>row.items?.[i] || {name:'',qty:'',unit:'',price:''}) });
    window.scrollTo({top:0, behavior:'smooth'});
  }
  function printClaim(row = null) {
    if (row) { setClaimForm({ ...row, items: Array.from({length:14}, (_,i)=>row.items?.[i] || {name:'',qty:'',unit:'',price:''}) }); }
    setTimeout(() => window.print(), 100);
  }


  if (!supabase) return <div className="setup-screen"><div className="login-card"><div className="brand-mark"><Wallet /></div><h1>Petty Cash Management</h1><p>Hubungkan aplikasi ke proyek Supabase kamu.</p><div className="setup-steps"><b>Konfigurasi GitHub Pages / hosting web</b><p>Tambahkan environment variables berikut pada platform hosting yang kamu gunakan:</p><code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_ANON_KEY</code><p>Ambil URL dan anon/public key dari Supabase → Project Settings → API. Jangan gunakan service_role key.</p></div><p className="muted">Database schema tersedia di folder <b>supabase/schema.sql</b>.</p></div></div>;

  if (!session) return <div className="setup-screen"><form className="login-card" onSubmit={signIn}><div className="brand-mark"><Wallet /></div><h1>Petty Cash</h1><p>Masuk untuk mengelola kas Kantor dan FM.</p>{authMode === 'signup' && <input placeholder="Nama lengkap" value={authName} onChange={e => setAuthName(e.target.value)} required />}<input type="email" placeholder="Email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} required /><input type="password" placeholder="Password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} required minLength="6" /><button className="primary full" type="submit">{authMode === 'signup' ? 'Daftar akun' : 'Masuk'}</button><button type="button" className="text-button" onClick={resetPassword}>Lupa password?</button><button type="button" className="text-button" onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}>{authMode === 'login' ? 'Buat akun baru' : 'Kembali ke login'}</button>{notice && <div className="notice">{notice}</div>}</form></div>;

  return <div className="app-shell">
    <aside className={mobileMenu ? 'sidebar open' : 'sidebar'}><div className="brand"><div className="brand-mark small"><Wallet /></div><div><b>Petty Cash</b><small>Management System</small></div><button className="icon-btn mobile-close" onClick={() => setMobileMenu(false)}><X /></button></div>
      <div className="company-mini">{company.logo_url ? <img src={company.logo_url} /> : <Building2 />}<span>{company.company_name}</span></div>
      <nav>{[['dashboard','Dashboard',LayoutDashboard],['transactions','Transaksi',ReceiptText],['accounts','Daftar Kas',Wallet],['categories','Kategori',Tags],['reports','Laporan',ChartNoAxesColumn],['claims','Pengajuan Klaim',ReceiptText],['settings','Pengaturan',Settings]].map(([id,label,Icon]) => <button key={id} className={page === id ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(id); setMobileMenu(false); }}><Icon size={18}/>{label}</button>)}</nav>
      <div className="sidebar-bottom"><div className="user-info"><div className="avatar">{(profile?.full_name || session.user.email).slice(0,1).toUpperCase()}</div><div><b>{profile?.full_name || session.user.email}</b><small>{profile?.role || 'user'}</small></div></div><button className="nav-item" onClick={() => supabase.auth.signOut()}><LogOut size={18}/>Keluar</button></div>
    </aside>
    {mobileMenu && <div className="scrim" onClick={() => setMobileMenu(false)} />}
    <main className="main-content"><header className="topbar"><button className="icon-btn menu-toggle" onClick={() => setMobileMenu(true)}><Menu/></button><div><small>Workspace / {page}</small><h2>{page === 'dashboard' ? 'Dashboard' : page === 'transactions' ? 'Transaksi' : page === 'accounts' ? 'Daftar Kas' : page === 'categories' ? 'Kategori' : page === 'reports' ? 'Laporan Bulanan' : page === 'claims' ? 'Pengajuan Klaim' : 'Pengaturan'}</h2></div><div className="top-actions"><span className="today-label"><CalendarDays size={15}/>{new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</span><button className="icon-btn" onClick={loadData} title="Muat ulang"><RefreshCw size={17}/></button></div></header>
      {notice && <div className="notice-bar" onClick={() => setNotice('')}>{notice} <X size={15}/></div>}
      {loading ? <div className="loading">Memuat data...</div> : <>
      {page === 'dashboard' && <><section className="welcome-row"><div><h1>Selamat datang 👋</h1><p>Ringkasan kondisi petty cash perusahaan.</p></div><button className="primary" onClick={() => openTransaction()} disabled={!canWrite}><Plus size={17}/>Tambah Transaksi</button></section>
        <section className="account-grid">{balances.map(a => <div className="account-card" key={a.id}><div className="account-head"><span className="account-icon"><Wallet size={20}/></span><span className="pill">Aktif</span></div><p>{a.name.toLowerCase().includes("petty cash") ? a.name : `Petty Cash ${a.name}`}</p><small>Saldo awal</small><h3>{money(a.opening_balance)}</h3><small>Saldo saat ini</small><h2>{money(a.balance)}</h2><small>Selisih saldo</small><h3>{money(a.difference)}</h3></div>)}<div className="account-card total"><div className="account-head"><span className="account-icon"><Building2 size={20}/></span><span className="pill blue">Gabungan</span></div><p>Total seluruh kas</p><h2>{money(totalBalance)}</h2><small>Saldo awal gabungan {money(balances.reduce((sum,a) => sum + Number(a.opening_balance || 0), 0))}</small><small>Selisih {money(totalBalance - balances.reduce((sum,a) => sum + Number(a.opening_balance || 0), 0))}</small></div></section>
        <section className="stats-grid"><div className="stat-card"><div className="stat-icon income"><ArrowDownCircle/></div><div><small>Kas masuk keseluruhan</small><h3>{money(totals.income)}</h3></div></div><div className="stat-card"><div className="stat-icon expense"><ArrowUpCircle/></div><div><small>Kas keluar keseluruhan</small><h3>{money(totals.expense)}</h3></div></div><div className="stat-card"><div className="stat-icon balance"><Wallet/></div><div><small>Transaksi bulan ini</small><h3>{monthRows.length} transaksi</h3></div></div></section>
        <section className="content-grid"><div className="panel"><div className="panel-head"><div><h3>Pengeluaran per kategori</h3><p>Distribusi pengeluaran bulan terpilih</p></div><input className="month-input" type="month" value={month} onChange={e => setMonth(e.target.value)}/></div>{pieData.length ? <div className="chart-wrap"><ResponsiveContainer width="100%" height={260}><PieChart><Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={92} innerRadius={55} paddingAngle={3}>{pieData.map((entry,i) => <Cell key={entry.name} fill={COLORS[i % COLORS.length]}/>)}</Pie><Tooltip formatter={v => money(v)}/></PieChart></ResponsiveContainer><div className="legend">{pieData.map((d,i) => <span key={d.name}><i style={{background:COLORS[i % COLORS.length]}}/>{d.name}</span>)}</div></div> : <div className="empty-chart">Belum ada pengeluaran pada bulan ini.</div>}</div>
        <div className="panel"><div className="panel-head"><div><h3>Ringkasan bulan ini</h3><p>{month}</p></div></div><div className="month-summary"><div><span>Uang masuk</span><b className="green">{money(monthlyIncome)}</b></div><div><span>Uang keluar</span><b className="red">{money(monthlyExpense)}</b></div><div><span>Selisih</span><b>{money(monthlyIncome-monthlyExpense)}</b></div></div><button className="secondary full" onClick={() => setPage('reports')}>Lihat laporan lengkap</button></div></section>
        <TransactionTable rows={transactions.slice(0,6)} canWrite={canWrite} onEdit={openTransaction} onDelete={deleteTransaction} /></>}
      {page === 'transactions' && <><section className="page-toolbar"><div><h1>Riwayat Transaksi</h1><p>Catat dan pantau kas masuk maupun keluar.</p></div><button className="primary" onClick={() => openTransaction()} disabled={!canWrite}><Plus size={17}/>Tambah Transaksi</button></section><div className="panel"><div className="filters"><input type="month" value={month} onChange={e => setMonth(e.target.value)}/><div className="search-box"><Search size={17}/><input placeholder="Cari transaksi..." value={search} onChange={e => setSearch(e.target.value)}/></div><button className="secondary" onClick={exportExcel}><Download size={16}/>Export Excel</button></div><TransactionTable rows={filtered} canWrite={canWrite} onEdit={openTransaction} onDelete={deleteTransaction}/></div></>}
      {page === 'claims' && <div className="claim-page">
        <section className="page-toolbar no-print"><div><h1>Pengajuan Klaim</h1><p>Buat, simpan, edit, hapus, dan cetak formulir pengajuan klaim.</p></div><button className="secondary" onClick={newClaim}>Form Baru</button></section>
        <form className="panel claim-form" onSubmit={saveClaim}>
          <div className="claim-paper">
            <h2>PT. ABDI PUTRA PRATAMA</h2><h3>FORM PENGAJUAN KAS KECIL (PETTY CASH)</h3>
            <div className="claim-docno">No. Dok : ____________________</div>
            <div className="claim-head-grid"><div className="claim-fields">
              <label>Hari / Tanggal<strong className="claim-date-formatted">{formatClaimDate(claimForm.claim_date)}</strong><input type="date" value={claimForm.claim_date} onChange={e=>setClaimForm({...claimForm,claim_date:e.target.value})}/></label>
              <label>Nama Pengaju<input value={claimForm.applicant} onChange={e=>setClaimForm({...claimForm,applicant:e.target.value})} required/></label>
              <label>Jenis Klaim / Kategori<select value={claimForm.claim_type} onChange={e=>setClaimForm({...claimForm,claim_type:e.target.value})}>{[...new Set([...DEFAULT_CATEGORIES,...categories.map(c=>c.name)])].map(category=><option key={category} value={category}>{category}</option>)}</select></label>
              <label>Transaksi<input value={claimForm.purpose} onChange={e=>setClaimForm({...claimForm,purpose:e.target.value})}/></label>
              <label>Bank<input value={claimForm.bank} onChange={e=>setClaimForm({...claimForm,bank:e.target.value})}/></label>
              <label>Nama Pemilik Rekening<input value={claimForm.account_name} onChange={e=>setClaimForm({...claimForm,account_name:e.target.value})}/></label>
              <label>No. Rekening<input value={claimForm.account_number} onChange={e=>setClaimForm({...claimForm,account_number:e.target.value})}/></label>
            </div><div className="claim-sign"><div><b>Diterima</b><div className="sign-space"></div><input placeholder="Nama penerima" value={claimForm.received_by} onChange={e=>setClaimForm({...claimForm,received_by:e.target.value})}/></div><div><b>Disetujui</b><div className="sign-space"></div><input placeholder="Nama penyetuju" value={claimForm.approved_by} onChange={e=>setClaimForm({...claimForm,approved_by:e.target.value})}/></div></div></div>
            <h4>Rincian Klaim :</h4><div className="table-wrap"><table className="claim-items"><thead><tr><th>NO</th><th>NAMA BARANG / RINCIAN KLAIM</th><th>QTY</th><th>SATUAN</th><th>HARGA SATUAN</th><th>JUMLAH</th></tr></thead><tbody>{claimForm.items.map((item,i)=><tr key={i}><td>{i+1}</td><td><input value={item.name} onChange={e=>setClaimForm({...claimForm,items:claimForm.items.map((v,j)=>j===i?{...v,name:e.target.value}:v)})}/></td><td><input type="number" min="0" step="any" value={item.qty} onChange={e=>setClaimForm({...claimForm,items:claimForm.items.map((v,j)=>j===i?{...v,qty:e.target.value}:v)})}/></td><td><input value={item.unit} onChange={e=>setClaimForm({...claimForm,items:claimForm.items.map((v,j)=>j===i?{...v,unit:e.target.value}:v)})}/></td><td><input type="number" min="0" value={item.price} onChange={e=>setClaimForm({...claimForm,items:claimForm.items.map((v,j)=>j===i?{...v,price:e.target.value}:v)})}/></td><td>{money(Number(item.qty||0)*Number(item.price||0))}</td></tr>)}</tbody><tfoot><tr><th colSpan="5">TOTAL KLAIM</th><th>{money(claimTotal)}</th></tr></tfoot></table></div>
            <label className="claim-notes">Catatan / Keterangan<textarea value={claimForm.notes} onChange={e=>setClaimForm({...claimForm,notes:e.target.value})} rows="3"/></label>
            <p className="claim-warning">- Transaksi yang tidak ada bukti bon / kuitansi tidak dapat diklaim perusahaan.<br/>- Bon dan kuitansi WAJIB dilampirkan.</p>
          </div>
          <div className="claim-actions"><button className="primary" type="submit">Simpan Pengajuan</button><button className="secondary" type="button" onClick={()=>printClaim()}>Cetak Formulir</button></div>
        </form>
        <div className="panel no-print"><h3>Riwayat Pengajuan Klaim</h3><div className="table-wrap"><table><thead><tr><th>Tanggal</th><th>Nama Pengaju</th><th>Transaksi</th><th>Total</th><th>Aksi</th></tr></thead><tbody>{claims.length ? claims.map(row=><tr key={row.id}><td>{row.claim_date}</td><td>{row.applicant}</td><td>{row.purpose}</td><td>{money(row.total)}</td><td><div className="row-actions">{row.created_by === session.user.id && <><button className="icon-btn" onClick={()=>editClaim(row)} title="Edit"><Pencil size={15}/></button><button className="icon-btn danger" onClick={()=>deleteClaim(row)} title="Hapus"><Trash2 size={15}/></button></>}<button className="icon-btn" onClick={()=>printClaim(row)} title="Cetak">Cetak</button></div></td></tr>) : <tr><td colSpan="5" className="empty-row">Belum ada pengajuan klaim.</td></tr>}</tbody></table></div></div>
      </div>}

            {page === 'accounts' && <><section className="page-toolbar"><div><h1>Daftar Kas</h1><p>Kelola saldo awal Petty Cash Kantor dan FM.</p></div><button className="primary" onClick={() => openAccount()} disabled={!isAdmin}><Plus size={17}/>Tambah Kas</button></section><div className="account-grid">{balances.map(a => <div className="account-card" key={a.id}><div className="account-head"><span className="account-icon"><Wallet/></span>{isAdmin && <button className="icon-btn" onClick={() => openAccount(a)}><Pencil size={16}/></button>}</div><p>{a.name.toLowerCase().includes("petty cash") ? a.name : `Petty Cash ${a.name}`}</p><small>Saldo awal</small><h3>{money(a.opening_balance)}</h3><small>Saldo saat ini</small><h2>{money(a.balance)}</h2><small>Selisih saldo</small><h3>{money(a.difference)}</h3></div>)}</div></>}
      {page === 'categories' && <><section className="page-toolbar"><div><h1>Kategori Transaksi</h1><p>Kategori standar dan kategori tambahan.</p></div><button className="primary" onClick={() => setModal('category')} disabled={!isAdmin}><Plus size={17}/>Tambah Kategori</button></section><div className="category-grid">{[...new Set([...DEFAULT_CATEGORIES, ...categories.map(c => c.name)])].map((c,i) => <div className="category-card" key={c}><span style={{background:COLORS[i%COLORS.length]}}/><b>{c}</b><small>{DEFAULT_CATEGORIES.includes(c) ? 'Kategori standar' : 'Kategori tambahan'}</small></div>)}</div></>}
      {page === 'reports' && <><section className="page-toolbar"><div><h1>Laporan Bulanan</h1><p>Rekap transaksi dan pengeluaran berdasarkan kategori.</p></div><div className="toolbar-actions"><input type="month" value={month} onChange={e => setMonth(e.target.value)}/><button className="primary" onClick={exportExcel}><Download size={17}/>Export Excel</button></div></section><section className="stats-grid"><div className="stat-card"><div className="stat-icon income"><ArrowDownCircle/></div><div><small>Total pemasukan</small><h3>{money(monthlyIncome)}</h3></div></div><div className="stat-card"><div className="stat-icon expense"><ArrowUpCircle/></div><div><small>Total pengeluaran</small><h3>{money(monthlyExpense)}</h3></div></div><div className="stat-card"><div className="stat-icon balance"><Wallet/></div><div><small>Selisih</small><h3>{money(monthlyIncome-monthlyExpense)}</h3></div></div></section><div className="panel"><h3>Pengeluaran berdasarkan kategori — {month}</h3>{pieData.length ? <div className="report-chart"><ResponsiveContainer width="100%" height={330}><PieChart><Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={125} label={({name,percent}) => `${name} ${(percent*100).toFixed(0)}%`}>{pieData.map((d,i)=><Cell key={d.name} fill={COLORS[i%COLORS.length]}/>)}</Pie><Tooltip formatter={v=>money(v)}/></PieChart></ResponsiveContainer></div> : <div className="empty-chart">Belum ada data untuk periode ini.</div>}</div><div className="panel"><h3>Rincian transaksi bulan {month}</h3><TransactionTable rows={monthRows} canWrite={canWrite} onEdit={openTransaction} onDelete={deleteTransaction}/></div></>}
      {page === 'settings' && <><section className="page-toolbar"><div><h1>Pengaturan Perusahaan</h1><p>Ubah nama dan logo yang tampil pada aplikasi.</p></div></section><form className="panel settings-form" onSubmit={saveCompany}><label>Nama perusahaan<input value={company.company_name || ''} onChange={e => setCompany({...company,company_name:e.target.value})} disabled={!isAdmin}/></label><div className="logo-upload-section"><span className="field-label">Logo perusahaan</span><div className="logo-upload-row">{company.logo_url ? <img className="logo-preview" src={company.logo_url} alt="Preview logo perusahaan"/> : <div className="logo-placeholder"><Building2 size={25}/><span>Belum ada logo</span></div>}<div className="logo-upload-actions"><input ref={logoInputRef} className="visually-hidden" type="file" accept="image/png,image/jpeg,image/webp" onChange={uploadCompanyLogo} disabled={!isAdmin}/><button type="button" className="secondary" onClick={() => logoInputRef.current?.click()} disabled={!isAdmin}>Upload Foto</button><small>PNG, JPG, WEBP · Maksimal 2 MB</small></div></div></div><button className="primary" disabled={!isAdmin}>Simpan pengaturan</button>{!isAdmin && <small>Hanya admin yang dapat mengubah pengaturan.</small>}</form></>}
      </>}
    </main>
    {modal && <div className="modal-backdrop" onClick={() => setModal('')}><div className="modal" onClick={e => e.stopPropagation()}><div className="modal-head"><h3>{modal === 'transaction' ? editing ? 'Edit Transaksi' : 'Tambah Transaksi' : modal === 'account' ? editing ? 'Edit Kas' : 'Tambah Kas' : 'Tambah Kategori'}</h3><button className="icon-btn" onClick={() => setModal('')}><X/></button></div>
      {modal === 'transaction' && <form onSubmit={saveTransaction} className="modal-form"><label>Jenis transaksi<select value={form.type} onChange={e => setForm({...form,type:e.target.value})}><option value="expense">Kas Keluar</option><option value="income">Kas Masuk</option></select></label><label>Sumber kas<select value={form.account_id} onChange={e => setForm({...form,account_id:e.target.value})} required>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label><label>Tanggal<input type="date" lang="id-ID" value={form.transaction_date} onChange={e => setForm({...form,transaction_date:e.target.value})} required/></label><label>Kategori<select value={form.category} onChange={e => setForm({...form,category:e.target.value})}>{[...new Set([...DEFAULT_CATEGORIES,...categories.map(c=>c.name)])].map(c=><option key={c}>{c}</option>)}</select></label>{form.category === 'Lainnya' && <label>Kategori manual<input value={form.custom_category} onChange={e => setForm({...form,custom_category:e.target.value})} placeholder="Ketik kategori sendiri"/></label>}<label>Nominal (Rp)<input type="number" min="1" value={form.amount} onChange={e => setForm({...form,amount:e.target.value})} required/></label><label>Keterangan<input value={form.description} onChange={e => setForm({...form,description:e.target.value})} placeholder="Contoh: Pembelian ATK" required/></label><label>No. Referensi (otomatis)<input value={form.reference_no || "Nomor dibuat otomatis saat disimpan"} readOnly/></label><button className="primary full">Simpan Transaksi</button></form>}
      {modal === 'account' && <form onSubmit={saveAccount} className="modal-form"><label>Nama kas<input value={accountForm.name} onChange={e => setAccountForm({...accountForm,name:e.target.value})} placeholder="Petty Cash Kantor / FM" required/></label><label>Saldo awal (Rp)<input type="number" min="0" value={accountForm.opening_balance} onChange={e => setAccountForm({...accountForm,opening_balance:e.target.value})} required/></label><button className="primary full">Simpan Kas</button></form>}
      {modal === 'category' && <form onSubmit={saveCategory} className="modal-form"><label>Nama kategori baru<input name="category_name" placeholder="Nama kategori" required/></label><button className="primary full">Tambah Kategori</button></form>}
    </div></div>}
  </div>;
}

function TransactionTable({ rows, canWrite, onEdit, onDelete }) {
  return <div className="table-wrap"><table><thead><tr><th>Tanggal</th><th>Kas</th><th>Kategori</th><th>Keterangan</th><th>Jenis</th><th>Nominal</th>{canWrite && <th>Aksi</th>}</tr></thead><tbody>{rows.length ? rows.map(t=><tr key={t.id}><td>{new Date(t.transaction_date+'T00:00:00').toLocaleDateString('id-ID')}</td><td>{t.cash_accounts?.name || '—'}</td><td><span className="category-pill">{t.category}</span></td><td>{t.description}</td><td><span className={t.type==='income'?'type-income':'type-expense'}>{t.type==='income'?'Masuk':'Keluar'}</span></td><td className={t.type==='income'?'green':'red'}>{money(t.amount)}</td>{canWrite && <td><div className="row-actions"><button className="icon-btn" onClick={()=>onEdit(t)} title="Edit"><Pencil size={15}/></button><button className="icon-btn danger" onClick={()=>onDelete(t)} title="Hapus"><Trash2 size={15}/></button></div></td>}</tr>) : <tr><td colSpan="7" className="empty-row">Belum ada transaksi.</td></tr>}</tbody></table></div>;
}
