'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, ListChecks, Plus } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { createBookingForm, setDefaultBookingForm } from '@/weave/bookings/forms';
import { selectedBookingForm, type StudioBookingForm } from '@/weave/bookings/formShape';
import { BookingFormSelect } from '../BookingFormSelect';

export function BookingForms({ forms, defaultFormId }: {
  forms: (StudioBookingForm & { submissions: number })[] | null;
  defaultFormId: string | null;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState('');
  const [pending, start] = useTransition();
  const defaultForm = forms && selectedBookingForm(forms, defaultFormId);

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get('title') ?? '');
    setProblem('');
    start(async () => {
      try {
        const { id } = await createBookingForm(title);
        router.push(`/bookings/forms/${id}`);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not create the booking form.');
      }
    });
  }

  return (
    <div className="q-page q-bookings-index">
      <header className="q-page-header q-bookings-heading">
        <h1 className="q-page-title">Booking forms</h1>
        {!creating && <button className="q-btn q-btn-primary" type="button" onClick={() => setCreating(true)}>
          <Plus size={17} aria-hidden="true" /> New form
        </button>}
      </header>
      {forms && defaultForm && <DefaultBookingFormSetting key={defaultForm.id} forms={forms} defaultFormId={defaultForm.id} />}
      {creating && <form className="q-card q-bookform-create q-stack q-stack-sm" onSubmit={create}>
        <h2 className="q-reading">New booking form</h2>
        <label className="q-auth-field">
          <span className="q-label">Form name</span>
          <input name="title" className="q-input" placeholder="e.g. Wedding enquiries" autoFocus required maxLength={120} disabled={pending} />
        </label>
        {problem && <p className="q-auth-problem" role="alert">{problem}</p>}
        <div className="q-row q-row-sm">
          <button type="submit" className="q-btn q-btn-primary q-btn-sm" disabled={pending}>{pending ? 'Creating…' : 'Create form'}</button>
          <button type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={pending} onClick={() => { setCreating(false); setProblem(''); }}>Cancel</button>
        </div>
      </form>}
      {forms === null ? <p className="q-auth-problem" role="alert">Booking forms unavailable.</p>
        : forms.length === 0 ? <section className="q-bookings-register q-bookings-empty">
          <ListChecks size={28} strokeWidth={1.4} aria-hidden="true" />
          <h2 className="q-reading">No booking forms</h2>
          <span className="q-note">A published form gives clients a link to submit a booking request.</span>
        </section>
          : <ul className="q-bookforms-list" aria-label="Studio booking forms">
            {forms.map((form) => <li key={form.id}>
              <Link href={`/bookings/forms/${form.id}`} className="q-bookform-list-row q-plain-link">
                <span className="q-bookform-list-icon"><ListChecks size={20} aria-hidden="true" /></span>
                <span className="q-bookform-list-name">
                  <strong>{form.title}</strong>
                  <span className="q-meta-sm">{form.submissions} {form.submissions === 1 ? 'submission' : 'submissions'}</span>
                </span>
                <span className="q-bookform-status" data-live={!!form.publishedAt || undefined}>{form.publishedAt ? 'Published' : 'Draft'}</span>
                <ArrowUpRight className="q-bookform-open" size={17} aria-hidden="true" />
              </Link>
            </li>)}
          </ul>}
    </div>
  );
}

function DefaultBookingFormSetting({ forms, defaultFormId }: {
  forms: StudioBookingForm[];
  defaultFormId: string;
}) {
  const [choice, setChoice] = useState(defaultFormId);
  const [problem, setProblem] = useState('');
  const [saving, startSaving] = useTransition();

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || choice === defaultFormId) return;
    setProblem('');
    startSaving(async () => {
      try {
        const result = await setDefaultBookingForm(choice);
        if (result.problem) setProblem(result.problem);
      } catch {
        setProblem('Could not save the default booking form.');
      }
    });
  }

  return (
    <form className="q-card q-bookform-default" onSubmit={save}>
      <BookingFormSelect label="Default for new bookings" forms={forms} value={choice}
        onChange={(event) => { setChoice(event.target.value); setProblem(''); }} disabled={saving} />
      <button type="submit" className="q-btn q-btn-secondary q-btn-sm"
        disabled={saving || choice === defaultFormId}>
        {saving ? 'Saving…' : 'Save default'}
      </button>
      <span className="q-meta-sm" role="status">{!saving && choice === defaultFormId && 'Current default'}</span>
      {problem && <p className="q-auth-problem" role="alert">{problem}</p>}
    </form>
  );
}
