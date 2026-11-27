import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, MessageSquare, Menu, X, Wallet, LogOut, User, Settings, ChevronDown, Shield } from 'lucide-react';
import { api, ago, money } from './api.js';
import { Link, navigate, useLocation, match } from './router.jsx';
import { AppContext, useApp, Toasts, Spinner, Avatar, ErrorBox } from './ui.jsx';
import Home from './pages/Home.jsx';
import { Login, Signup } from './pages/Auth.jsx';
import Jobs from './pages/Jobs.jsx';
import JobDetail from './pages/JobDetail.jsx';
import PostJob from './pages/PostJob.jsx';
import { MyJobs, MyProposals, SavedJobs } from './pages/MyWork.jsx';
import Talent from './pages/Talent.jsx';
import Profile from './pages/Profile.jsx';
import EditProfile from './pages/EditProfile.jsx';
import { Contracts, ContractDetail } from './pages/Contracts.jsx';
import Messages from './pages/Messages.jsx';
import WalletPage from './pages/Wallet.jsx';
import Admin from './pages/Admin.jsx';

// [pattern, component, who may open it: undefined = anyone, true = any logged-in user, or a list of roles]
const ROUTES = [
  ['/', Home],
  ['/login', Login],
  ['/signup', Signup],
  ['/jobs', Jobs],
  ['/jobs/new', PostJob, ['client']],
  ['/jobs/:id/edit', PostJob, ['client']],
  ['/jobs/:id', JobDetail],
  ['/talent', Talent],
  ['/users/:id', Profile],
  ['/my-jobs', MyJobs, ['client']],
  ['/proposals', MyProposals, ['freelancer']],
  ['/saved', SavedJobs, true],
  ['/profile', EditProfile, true],
  ['/contracts', Contracts, true],
  ['/contracts/:id', ContractDetail, true],
  ['/messages', Messages, true],
  ['/messages/:id', Messages, true],
  ['/wallet', WalletPage, true],
  ['/admin', Admin, ['admin']],
];

export default function App() {
  const loc = useLocation();
  const [me, setMe] = useState(undefined); // undefined = loading, null = logged out
  const [counts, setCounts] = useState({ unreadNotifications: 0, unreadMessages: 0 });
  const [meta, setMeta] = useState(null);
  const [toasts, setToasts] = useState([]);

  const toast = useCallback((message, kind = 'ok') => {
    const id = Math.random();
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 4000);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const r = await api.get('/auth/me');
      setMe(r.user);
      setCounts({ unreadNotifications: r.unreadNotifications || 0, unreadMessages: r.unreadMessages || 0 });
    } catch {
      setMe((m) => (m === undefined ? null : m));
    }
  }, []);

  useEffect(() => {
    refreshMe();
    api.get('/meta').then(setMeta).catch(() => setMeta({ siteName: 'WorkBridge', categories: [], payments: { manual: [] }, feePercent: 10 }));
  }, [refreshMe]);

  // Keep the unread counts fresh.
  useEffect(() => {
    if (!me) return undefined;
    const t = setInterval(refreshMe, 20000);
    return () => clearInterval(t);
  }, [me, refreshMe]);

  useEffect(() => { refreshMe(); }, [loc.path, refreshMe]);

  useEffect(() => {
    if (meta?.siteName) document.title = `${meta.siteName} — Hire freelancers, find work`;
  }, [meta]);

  if (me === undefined || !meta) return <Spinner className="min-h-screen items-center" />;

  let page = null;
  for (const [pattern, Component, access] of ROUTES) {
    const params = match(pattern, loc.path);
    if (!params) continue;
    if (access && !me) page = <LoginNeeded />;
    else if (Array.isArray(access) && !access.includes(me.role)) page = <ErrorBox error={{ message: `This page is for ${access.join('/')} accounts.` }} />;
    else page = <Component params={params} search={loc.search} key={loc.path} />;
    break;
  }
  if (!page) page = <ErrorBox error={{ message: 'Page not found.' }} />;

  const ctx = { me, setMe, refreshMe, counts, meta, toast };
  return (
    <AppContext.Provider value={ctx}>
      <div className="flex min-h-screen flex-col">
        <Header />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{page}</main>
        <Footer />
      </div>
      <Toasts items={toasts} onClose={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </AppContext.Provider>
  );
}

function Header() {
  const { me, meta, counts } = useApp();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const nav = !me
    ? [['/jobs', 'Find Work'], ['/talent', 'Find Talent']]
    : me.role === 'client'
      ? [['/talent', 'Find Talent'], ['/my-jobs', 'My Jobs'], ['/contracts', 'Contracts']]
      : me.role === 'freelancer'
        ? [['/jobs', 'Find Work'], ['/proposals', 'Proposals'], ['/contracts', 'Contracts'], ['/saved', 'Saved']]
        : [['/admin', 'Admin'], ['/jobs', 'Jobs'], ['/talent', 'Talent']];
  const active = (to) => loc.path === to || (to !== '/' && loc.path.startsWith(`${to}/`));
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <svg viewBox="0 0 32 32" className="h-6 w-6"><path d="M8 11l3 10 5-7 5 7 3-10" stroke="currentColor" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
          {meta.siteName}
        </Link>
        <nav className="ml-4 hidden items-center gap-1 md:flex">
          {nav.map(([to, label]) => (
            <Link key={to} to={to} className={`rounded-full px-3.5 py-2 text-sm font-medium ${active(to) ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:text-slate-900'}`}>{label}</Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {!me ? (
            <>
              <Link to="/login" className="btn-ghost hidden sm:inline-flex">Log in</Link>
              <Link to="/signup" className="btn-primary">Sign up</Link>
            </>
          ) : (
            <>
              {me.role === 'client' && <Link to="/jobs/new" className="btn-primary hidden lg:inline-flex">Post a job</Link>}
              <Link to="/messages" className="relative rounded-full p-2 text-slate-600 hover:bg-slate-100" aria-label="Messages">
                <MessageSquare className="h-5 w-5" />
                {counts.unreadMessages > 0 && <Dot n={counts.unreadMessages} />}
              </Link>
              <Notifications />
              <UserMenu />
            </>
          )}
          <button className="rounded-full p-2 md:hidden" onClick={() => setOpen(!open)} aria-label="Menu">{open ? <X /> : <Menu />}</button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          {[...nav, ...(me?.role === 'client' ? [['/jobs/new', 'Post a job']] : []), ...(!me ? [['/login', 'Log in']] : [['/wallet', 'Wallet']])].map(([to, label]) => (
            <Link key={to} to={to} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2.5 font-medium text-slate-700 hover:bg-slate-50">{label}</Link>
          ))}
        </nav>
      )}
    </header>
  );
}

function Notifications() {
  const { counts, refreshMe } = useApp();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const ref = useOutside(() => setOpen(false));
  const toggle = async () => {
    setOpen(!open);
    if (!open) {
      setItems(await api.get('/notifications').catch(() => []));
      if (counts.unreadNotifications) { await api.post('/notifications/read-all').catch(() => {}); refreshMe(); }
    }
  };
  return (
    <div className="relative" ref={ref}>
      <button onClick={toggle} className="relative rounded-full p-2 text-slate-600 hover:bg-slate-100" aria-label="Notifications">
        <Bell className="h-5 w-5" />
        {counts.unreadNotifications > 0 && <Dot n={counts.unreadNotifications} />}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 max-h-[70vh] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
          <p className="border-b border-slate-100 px-4 py-3 text-sm font-bold">Notifications</p>
          {!items ? <Spinner className="py-6" /> : items.length === 0 ? <p className="px-4 py-8 text-center text-sm text-slate-500">Nothing yet.</p> : items.map((n) => (
            <button key={n.id} onClick={() => { setOpen(false); if (n.link) navigate(n.link); }}
              className={`block w-full border-b border-slate-50 px-4 py-3 text-left text-sm hover:bg-slate-50 ${n.is_read ? '' : 'bg-brand-50/50'}`}>
              <span className="block text-slate-800">{n.message}</span>
              <span className="text-xs text-slate-500">{ago(n.created_at)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu() {
  const { me, setMe } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useOutside(() => setOpen(false));
  const logout = async () => {
    await api.post('/auth/logout').catch(() => {});
    setMe(null);
    navigate('/');
  };
  const item = 'flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50';
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1 rounded-full p-1 hover:bg-slate-100" aria-label="Account menu">
        <Avatar user={me} size={32} />
        <ChevronDown className="hidden h-4 w-4 text-slate-500 sm:block" />
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-xl" onClick={() => setOpen(false)}>
          <div className="border-b border-slate-100 px-4 py-3">
            <p className="font-semibold">{me.name}</p>
            <p className="text-xs capitalize text-slate-500">{me.role} account</p>
          </div>
          {me.role !== 'admin' && <Link to={`/users/${me.id}`} className={item}><User className="h-4 w-4" />View my profile</Link>}
          <Link to="/profile" className={item}><Settings className="h-4 w-4" />Profile & settings</Link>
          <Link to="/wallet" className={item}><Wallet className="h-4 w-4" />Wallet <span className="ml-auto font-semibold text-brand-700">{money(me.balance_cents)}</span></Link>
          {me.role === 'admin' && <Link to="/admin" className={item}><Shield className="h-4 w-4" />Admin panel</Link>}
          <button onClick={logout} className={`${item} border-t border-slate-100`}><LogOut className="h-4 w-4" />Log out</button>
        </div>
      )}
    </div>
  );
}

function Footer() {
  const { me, meta } = useApp();
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-slate-500 sm:px-6">
        <p>© {new Date().getFullYear()} {meta.siteName}. Payments are held safely in escrow until work is approved.</p>
        <div className="flex gap-4">
          <Link to="/jobs" className="hover:text-slate-800">Find Work</Link>
          <Link to="/talent" className="hover:text-slate-800">Find Talent</Link>
          {!me && <Link to="/signup" className="hover:text-slate-800">Join</Link>}
        </div>
      </div>
    </footer>
  );
}

function LoginNeeded() {
  useEffect(() => { navigate(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`, { replace: true }); }, []);
  return <Spinner />;
}

function Dot({ n }) {
  return <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{n > 9 ? '9+' : n}</span>;
}

function useOutside(onOutside) {
  const ref = useRef(null);
  useEffect(() => {
    const f = (e) => ref.current && !ref.current.contains(e.target) && onOutside();
    document.addEventListener('mousedown', f);
    return () => document.removeEventListener('mousedown', f);
  });
  return ref;
}
