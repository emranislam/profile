import { useState } from 'react';
import { Briefcase, Laptop } from 'lucide-react';
import { api } from '../api.js';
import { Link, navigate, query } from '../router.jsx';
import { useApp, Field } from '../ui.jsx';

function safeNext(search, fallback) {
  const next = query(search).next;
  return next && next.startsWith('/') && !next.startsWith('//') ? next : fallback;
}
const home = (u) => (u.role === 'client' ? '/my-jobs' : u.role === 'admin' ? '/admin' : '/jobs');

export function Login({ search }) {
  const { setMe, refreshMe, meta } = useApp();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { user } = await api.post('/auth/login', form);
      setMe(user); refreshMe();
      navigate(safeNext(search, home(user)), { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <AuthCard title={`Log in to ${meta.siteName}`}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email"><input className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Password"><input className="input" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">New here? <Link to={`/signup${search}`} className="link">Create an account</Link></p>
    </AuthCard>
  );
}

export function Signup({ search }) {
  const { setMe, refreshMe } = useApp();
  const initialRole = query(search).role;
  const [form, setForm] = useState({ name: '', email: '', password: '', role: ['client', 'freelancer'].includes(initialRole) ? initialRole : '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!form.role) return setError('Choose whether you want to hire or to work.');
    setBusy(true); setError('');
    try {
      const { user } = await api.post('/auth/signup', form);
      setMe(user); refreshMe();
      navigate(safeNext(search, user.role === 'freelancer' ? '/profile?welcome=1' : '/jobs/new'), { replace: true });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
    return undefined;
  };
  const RoleCard = ({ value, icon: Icon, title, text }) => (
    <button type="button" onClick={() => setForm({ ...form, role: value })}
      className={`rounded-xl border-2 p-4 text-left transition ${form.role === value ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-slate-300'}`}>
      <Icon className={`h-6 w-6 ${form.role === value ? 'text-brand-700' : 'text-slate-400'}`} />
      <p className="mt-2 font-semibold">{title}</p>
      <p className="text-xs text-slate-500">{text}</p>
    </button>
  );
  return (
    <AuthCard title="Create your account">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <RoleCard value="client" icon={Briefcase} title="I want to hire" text="Post jobs and hire freelancers" />
          <RoleCard value="freelancer" icon={Laptop} title="I want to work" text="Find jobs and get paid" />
        </div>
        <Field label="Full name"><input className="input" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Email"><input className="input" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Password" hint="At least 8 characters."><input className="input" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">Already have an account? <Link to={`/login${search}`} className="link">Log in</Link></p>
    </AuthCard>
  );
}

function AuthCard({ title, children }) {
  return (
    <div className="mx-auto max-w-md py-6">
      <div className="card p-6 shadow-sm sm:p-8">
        <h1 className="mb-6 text-center text-2xl font-bold">{title}</h1>
        {children}
      </div>
    </div>
  );
}
