import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { navigate } from '../router.jsx';
import { useApp, useAction, Field, PageTitle, Spinner } from '../ui.jsx';

const EMPTY = {
  title: '', description: '', category: '', skills: '', budget_type: 'fixed',
  budget_min: '', budget_max: '', experience_level: 'intermediate', duration: '',
};

export default function PostJob({ params }) {
  const { meta } = useApp();
  const editing = Boolean(params.id);
  const [form, setForm] = useState(editing ? null : EMPTY);
  const [run, busy] = useAction();

  useEffect(() => {
    if (!editing) return;
    api.get(`/jobs/${params.id}`).then(({ job }) => setForm({
      title: job.title, description: job.description, category: job.category, skills: job.skills.join(', '),
      budget_type: job.budget_type, budget_min: String(job.budget_min_cents / 100), budget_max: String(job.budget_max_cents / 100),
      experience_level: job.experience_level, duration: job.duration,
    }), () => navigate('/my-jobs'));
  }, [editing, params.id]);

  if (!form) return <Spinner />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const job = editing ? await api.put(`/jobs/${params.id}`, form) : await api.post('/jobs', form);
      navigate(`/jobs/${job.id}`);
    }, editing ? 'Job updated.' : 'Your job is live! Freelancers can now send proposals.');
  };
  const hourly = form.budget_type === 'hourly';

  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle>{editing ? 'Edit job' : 'Post a job'}</PageTitle>
      <form onSubmit={submit} className="card space-y-6 p-6 sm:p-8">
        <Field label="Job title" hint="Be specific, e.g. “Build a Shopify store for a clothing brand”.">
          <input className="input" required minLength={10} maxLength={150} value={form.title} onChange={set('title')} />
        </Field>
        <Field label="Describe the work" hint="What needs to be done, what you already have, and what a great result looks like. Minimum 30 characters.">
          <textarea className="input min-h-[200px]" required minLength={30} value={form.description} onChange={set('description')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category">
            <select className="input" required value={form.category} onChange={set('category')}>
              <option value="">Choose a category</option>
              {meta.categories.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Skills needed" hint="Separate with commas.">
            <input className="input" placeholder="e.g. React, Figma, SEO" value={form.skills} onChange={set('skills')} />
          </Field>
        </div>

        <div>
          <p className="label">How do you want to pay?</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {[['fixed', 'Fixed price', 'Pay by milestone for a defined project.'], ['hourly', 'Hourly', 'Pay for hours worked, good for ongoing work.']].map(([v, t, d]) => (
              <button type="button" key={v} onClick={() => setForm({ ...form, budget_type: v })}
                className={`rounded-xl border-2 p-4 text-left ${form.budget_type === v ? 'border-brand-600 bg-brand-50' : 'border-slate-200'}`}>
                <p className="font-semibold">{t}</p>
                <p className="text-xs text-slate-500">{d}</p>
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={hourly ? 'Minimum hourly rate (USD)' : 'Budget from (USD)'}>
            <input className="input" type="number" min="1" step="0.01" required value={form.budget_min} onChange={set('budget_min')} />
          </Field>
          <Field label={hourly ? 'Maximum hourly rate (USD)' : 'Budget up to (USD)'} hint="Optional.">
            <input className="input" type="number" min="1" step="0.01" value={form.budget_max} onChange={set('budget_max')} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Experience level">
            <select className="input" value={form.experience_level} onChange={set('experience_level')}>
              <option value="entry">Entry — looking for low rates</option>
              <option value="intermediate">Intermediate — good mix of value and skill</option>
              <option value="expert">Expert — deep experience</option>
            </select>
          </Field>
          <Field label="Expected duration">
            <select className="input" value={form.duration} onChange={set('duration')}>
              <option value="">Not sure</option>
              {['Less than 1 month', '1 to 3 months', '3 to 6 months', 'More than 6 months'].map((o) => <option key={o}>{o}</option>)}
            </select>
          </Field>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-6">
          <button type="button" className="btn-ghost" onClick={() => window.history.back()}>Cancel</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Post job'}</button>
        </div>
      </form>
    </div>
  );
}
