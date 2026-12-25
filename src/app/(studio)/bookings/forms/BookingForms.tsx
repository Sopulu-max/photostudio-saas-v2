'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Check, Copy, ListChecks, Mail, MessageCircle, Plus } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { createBookingForm, saveBookingForm, setDefaultBookingForm } from '@/weave/bookings/forms';
import { selectedBookingForm, type StudioBookingForm } from '@/weave/bookings/formShape';
import { bookingFormShare } from '@/weave/bookings/shareForm';
import { BookingFormSelect } from '../BookingFormSelect';

export function BookingForms({ forms, defaultFormId, studioName }: {
  forms: (StudioBookingForm & { submissions: number })[] | null;
  defaultFormId: string | null;
  studioName: string;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState('');
  const [pending, start] = useTransition();
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [shareProblem, setShareProblem] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const defaultForm = forms && selectedBookingForm(forms, defaultFormId);

  function shareFor(form: StudioBookingForm) {
    return bookingFormShare({
      studioName, title: form.title,
      url: `${window.location.origin}/f/${form.token}`,
    });
  }

  async function copyLink(form: StudioBookingForm) {
    setShareProblem('');
    try {
      await navigator.clipboard.writeText(shareFor(form).url);
      setCopiedId(form.id);
      window.setTimeout(() => setCopiedId((current) => (current === form.id ? null : current)), 2500);
    } catch {
      setShareProblem(`Could not copy the link for “${form.title}”. Open the form to copy it there.`);
    }
  }

  function publish(form: StudioBookingForm) {
    setShareProblem('');
    setPublishingId(form.id);
    start(async () => {
      try {
        const { title, introduction, askDate, askDetails, askPackages, fields } = form;
        await saveBookingForm({
          id: form.id, revisedAt: form.revisedAt, publication: 'publish',
          design: { title, introduction, askDate, askDetails, askPackages, fields },
        });
        router.refresh();
      } catch (error) {
        setShareProblem(error instanceof Error ? error.message : `Could not publish “${form.title}”.`);
      } finally {
        setPublishingId(null);
      }
    });
  }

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
            {forms.map((form) => {
              return <li key={form.id}>
                <Link href={`/bookings/forms/${form.id}`} className="q-bookform-list-row q-plain-link">
                  <span className="q-bookform-list-icon"><ListChecks size={20} aria-hidden="true" /></span>
                  <span className="q-bookform-list-name">
                    <strong>{form.title}</strong>
                    <span className="q-meta-sm">{form.submissions} {form.submissions === 1 ? 'submission' : 'submissions'}</span>
                  </span>
                  <span className="q-bookform-status" data-live={!!form.publishedAt || undefined}>{form.publishedAt ? 'Published' : 'Draft'}</span>
                  <ArrowUpRight className="q-bookform-open" size={17} aria-hidden="true" />
                </Link>
                <div className="q-bookform-row-actions">
                  {form.publishedAt ? <>
                    <button type="button" className="q-btn q-btn-secondary q-btn-sm" onClick={() => void copyLink(form)}>
                      {copiedId === form.id
                        ? <><Check size={14} aria-hidden="true" /> Link copied</>
                        : <><Copy size={14} aria-hidden="true" /> Copy link</>}
                    </button>
                    <button type="button" className="q-btn q-btn-secondary q-btn-sm"
                      onClick={() => window.open(shareFor(form).whatsappUrl, '_blank', 'noopener,noreferrer')}>
                      <MessageCircle size={14} aria-hidden="true" /> WhatsApp
                    </button>
                    <button type="button" className="q-btn q-btn-secondary q-btn-sm"
                      onClick={() => { window.location.href = shareFor(form).emailUrl; }}>
                      <Mail size={14} aria-hidden="true" /> Email
                    </button>
                    <a className="q-btn q-btn-ghost q-btn-sm" href={`/f/${form.token}`} target="_blank" rel="noreferrer">
                      Open form <ArrowUpRight size={14} aria-hidden="true" />
                    </a>
                  </> : <>
                    <span className="q-meta-sm">Publish to get a link clients can fill in.</span>
                    <button type="button" className="q-btn q-btn-primary q-btn-sm"
                      disabled={publishingId === form.id} onClick={() => publish(form)}>
                      {publishingId === form.id ? 'Publishing…' : 'Publish form'}
                    </button>
                  </>}
                </div>
              </li>;
            })}
          </ul>}
      {shareProblem && <p className="q-auth-problem" role="alert">{shareProblem}</p>}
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
