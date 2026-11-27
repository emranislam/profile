import { useState } from 'react';
import { Trash2, PartyPopper } from 'lucide-react';
import { api } from '../api.js';
import { navigate, query } from '../router.jsx';
import { useApp, useApi, useAction, Field, PageTitle, Avatar } from '../ui.jsx';

export default function EditProfile({ search }) {
  const { me, setMe } = useApp();
  const params = query(search);
  const freelancer = me.role === 'freelancer';
  const [run, busy] = useAction();
  const [form, setForm] = useState({
    name: me.name, title: me.title, bio: me.bio, country: me.country, company: me.company,
    avatar_url: me.avatar_url, skills: me.skills.join(', '), hourly_rate: me.hourly_rate_cents ? String(me.hourly_rate_cents / 100) : '',
  });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const save = (e) => {
    e.preventDefault();
    run(async () => {
      const { user } = await api.put('/me/profile', form);
      setMe(user);
      const next = params.next;
      if (next && next.startsWith('/') && !next.startsWith('//')) navigate(next);
    }, 'Profile saved.');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageTitle>Profile & settings</PageTitle>
      {params.welcome && (
        <div className="flex items-start gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4 text-sm text-brand-900">
          <PartyPopper className="h-5 w-5 shrink-0" />
          <p>Welcome! Add a professional title, your skills and hourly rate. A complete profile wins more jobs — and you need a title to send proposals.</p>
        </div>
      )}
      <form onSubmit={save} className="card space-y-5 p-6 sm:p-8">
        <div className="flex items-center gap-4">
          <Avatar user={{ name: form.name, avatar_url: form.avatar_url }} size={64} />
          <Field label="Photo URL" hint="Link to a square photo (optional)."><input className="input" type="url" placeholder="https://…" value={form.avatar_url} onChange={set('avatar_url')} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name"><input className="input" required value={form.name} onChange={set('name')} /></Field>
          <Field label="Country"><input className="input" value={form.country} onChange={set('country')} placeholder="e.g. Bangladesh" /></Field>
        </div>
        {freelancer ? (
          <>
            <Field label="Professional title" hint="e.g. “WordPress Developer” or “Bengali–English Translator”.">
              <input className="input" required maxLength={120} value={form.title} onChange={set('title')} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Hourly rate (USD)"><input className="input" type="number" min="0" step="0.01" value={form.hourly_rate} onChange={set('hourly_rate')} /></Field>
              <Field label="Skills" hint="Separate with commas (max 20)."><input className="input" value={form.skills} onChange={set('skills')} placeholder="React, Node.js, Figma" /></Field>
            </div>
          </>
        ) : (
          <Field label="Company (optional)"><input className="input" value={form.company} onChange={set('company')} /></Field>
        )}
        <Field label={freelancer ? 'Overview' : 'About you / your company'} hint={freelancer ? 'Your experience, what you do best, and how you work with clients.' : ''}>
          <textarea className="input min-h-[160px]" value={form.bio} onChange={set('bio')} />
        </Field>
        <div className="flex justify-end"><button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button></div>
      </form>
      {freelancer && <Portfolio />}
      <PasswordForm />
    </div>
  );
}

function Portfolio() {
  const { me } = useApp();
  const list = useApi(`/users/${me.id}`);
  const [run, busy] = useAction();
  const [form, setForm] = useState({ title: '', description: '', url: '' });
  const items = list.data?.portfolio || [];
  const add = (e) => {
    e.preventDefault();
    run(async () => { await api.post('/me/portfolio', form); setForm({ title: '', description: '', url: '' }); list.reload(); }, 'Added to portfolio.');
  };
  return (
    <section className="card space-y-4 p-6 sm:p-8">
      <h2 className="text-lg font-bold">Portfolio</h2>
      {items.map((p) => (
        <div key={p.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-4">
          <div><p className="font-semibold">{p.title}</p><p className="text-sm text-slate-600">{p.description}</p>{p.url && <p className="text-xs text-brand-700">{p.url}</p>}</div>
          <button className="btn-ghost px-2" disabled={busy} onClick={() => run(() => api.del(`/me/portfolio/${p.id}`)).then(list.reload)} aria-label="Delete"><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      <form onSubmit={add} className="space-y-3 rounded-xl bg-slate-50 p-4">
        <p className="text-sm font-semibold">Add a project</p>
        <input className="input" placeholder="Project title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <textarea className="input" placeholder="What did you do? What was the result?" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <input className="input" type="url" placeholder="Link (optional) https://…" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
        <button className="btn-secondary btn-sm" disabled={busy}>Add project</button>
      </form>
    </section>
  );
}

function PasswordForm() {
  const [run, busy] = useAction();
  const [form, setForm] = useState({ current: '', password: '' });
  return (
    <form className="card space-y-4 p-6 sm:p-8" onSubmit={(e) => { e.preventDefault(); run(() => api.put('/auth/password', form), 'Password changed.').then((r) => r && setForm({ current: '', password: '' })); }}>
      <h2 className="text-lg font-bold">Change password</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Current password"><input className="input" type="password" autoComplete="current-password" required value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} /></Field>
        <Field label="New password"><input className="input" type="password" autoComplete="new-password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
      </div>
      <button className="btn-secondary" disabled={busy}>Change password</button>
    </form>
  );
}
