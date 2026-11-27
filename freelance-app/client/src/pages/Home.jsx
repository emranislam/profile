import { useState } from 'react';
import { Search, ShieldCheck, FileText, Users, Wallet, Code2, Palette, PenLine, Megaphone, BarChart3, Headphones, Smartphone, Video } from 'lucide-react';
import { Link, navigate } from '../router.jsx';
import { useApp, useApi, Skills } from '../ui.jsx';
import { budget, ago } from '../api.js';

const CATEGORY_ICONS = {
  'Web Development': Code2, 'Mobile Development': Smartphone, 'Design & Creative': Palette, 'Writing & Translation': PenLine,
  'Sales & Marketing': Megaphone, 'Data Science & Analytics': BarChart3, 'Admin & Customer Support': Headphones, 'Video & Animation': Video,
};

export default function Home() {
  const { me, meta } = useApp();
  const [q, setQ] = useState('');
  const [mode, setMode] = useState(me?.role === 'client' ? 'talent' : 'jobs');
  const latest = useApi('/jobs?page=1');

  const search = (e) => {
    e.preventDefault();
    navigate(`/${mode === 'talent' ? 'talent' : 'jobs'}${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  };

  return (
    <div className="-mt-8 space-y-20">
      <section className="relative -mx-4 overflow-hidden bg-gradient-to-br from-brand-800 via-brand-700 to-emerald-600 px-4 py-16 text-white sm:-mx-6 sm:rounded-b-[2.5rem] sm:px-10 sm:py-24">
        <div className="max-w-2xl">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">Get great work done. Get paid for what you do best.</h1>
          <p className="mt-5 text-lg text-brand-50/90">
            Clients post jobs and hire skilled freelancers. Payments wait safely in escrow and are released only when the work is approved.
          </p>
          <form onSubmit={search} className="mt-8 flex flex-col gap-2 rounded-2xl bg-white p-2 shadow-xl sm:flex-row sm:rounded-full">
            <select value={mode} onChange={(e) => setMode(e.target.value)} className="rounded-full border-0 bg-slate-100 px-4 py-3 text-sm font-medium text-slate-700 focus:ring-2 focus:ring-brand-200">
              <option value="jobs">Find work</option>
              <option value="talent">Find talent</option>
            </select>
            <div className="flex flex-1 items-center gap-2 px-3">
              <Search className="h-5 w-5 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === 'talent' ? 'e.g. React developer, logo designer' : 'e.g. WordPress, translation, data entry'}
                className="w-full border-0 py-3 text-slate-800 placeholder:text-slate-400 focus:outline-none" />
            </div>
            <button className="btn-primary px-7 py-3">Search</button>
          </form>
          {!me && (
            <div className="mt-6 flex flex-wrap gap-3 text-sm">
              <Link to="/signup?role=client" className="rounded-full bg-white/15 px-4 py-2 font-semibold hover:bg-white/25">I want to hire →</Link>
              <Link to="/signup?role=freelancer" className="rounded-full bg-white/15 px-4 py-2 font-semibold hover:bg-white/25">I want to work →</Link>
            </div>
          )}
        </div>
      </section>

      <section>
        <h2 className="text-2xl font-bold tracking-tight">Browse by category</h2>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {meta.categories.filter((c) => CATEGORY_ICONS[c]).map((c) => {
            const Icon = CATEGORY_ICONS[c];
            return (
              <Link key={c} to={`/jobs?category=${encodeURIComponent(c)}`} className="card group p-5 transition hover:border-brand-300 hover:shadow-md">
                <Icon className="h-7 w-7 text-brand-600" />
                <p className="mt-3 font-semibold text-slate-800 group-hover:text-brand-700">{c}</p>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="grid gap-10 md:grid-cols-2">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">How it works</h2>
          <ol className="mt-6 space-y-5">
            {[
              [FileText, 'Post a job', 'Describe what you need and set a fixed price or an hourly rate. It is free.'],
              [Users, 'Choose a freelancer', 'Compare proposals, profiles and reviews. Chat before you hire.'],
              [ShieldCheck, 'Pay safely with escrow', 'Fund a milestone. The money is held until you approve the delivered work.'],
              [Wallet, 'Freelancers get paid', `Approved payments go to the freelancer's wallet (a ${meta.feePercent}% service fee applies) and can be withdrawn to bKash, Nagad, bank or PayPal.`],
            ].map(([Icon, title, text], i) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700"><Icon className="h-5 w-5" /></span>
                <div>
                  <p className="font-semibold">{i + 1}. {title}</p>
                  <p className="text-sm text-slate-600">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-bold tracking-tight">Latest jobs</h2>
            <Link to="/jobs" className="link text-sm">See all</Link>
          </div>
          <div className="mt-6 space-y-3">
            {latest.data?.items.slice(0, 4).map((j) => (
              <Link key={j.id} to={`/jobs/${j.id}`} className="card block p-4 transition hover:border-brand-300">
                <p className="font-semibold text-slate-900">{j.title}</p>
                <p className="mt-1 text-xs text-slate-500">{j.budget_type === 'hourly' ? 'Hourly' : 'Fixed price'} · {budget(j)} · {ago(j.created_at)}</p>
                <div className="mt-2"><Skills list={j.skills} max={4} /></div>
              </Link>
            ))}
            {latest.data?.items.length === 0 && <p className="text-sm text-slate-500">No jobs posted yet — be the first!</p>}
          </div>
        </div>
      </section>

      {!me && (
        <section className="card flex flex-col items-start justify-between gap-6 bg-slate-900 p-8 text-white sm:flex-row sm:items-center sm:p-12">
          <div>
            <h2 className="text-2xl font-bold">Ready to start?</h2>
            <p className="mt-2 text-slate-300">Create a free account in less than a minute.</p>
          </div>
          <Link to="/signup" className="btn-primary px-8 py-3">Join {meta.siteName}</Link>
        </section>
      )}
    </div>
  );
}
