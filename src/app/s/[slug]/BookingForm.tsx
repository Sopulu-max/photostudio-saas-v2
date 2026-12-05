'use client';

import { useState, useTransition } from 'react';
import { requestBooking } from '@/weave/bookings/requests';
import { MAX_PACKAGE_ANSWER_LENGTH } from '@/weave/bookings/packageAnswers';
import type { PackageQuestion } from '@/weave/packages/elements';
import type { Package } from '@/weave/packages/shape';
import type { PackageMedia } from '@/weave/packages/media';


/**
 * Asking a studio for work.
 *
 * No account, no password, no ceremony — the same ruling as a gallery link.
 * Somebody who has just found this studio should be able to ask for a wedding
 * in under a minute, and be told clearly that a person, not a calendar, will
 * answer them.
 */
export function BookingForm({ slug, studioName, fixedPackageId, preview = false, packageQuestions = [] }: {
  slug: string;
  studioName: string;
  /** What the studio offers. Empty is fine — then it is a plain enquiry. */
  packages: Package[];
  /** What those packages look like, cover first. */
  media: PackageMedia[];
  /**
   * Already decided, because they are standing on that package's own page.
   * Asking again would be the software forgetting what the client just did.
   */
  fixedPackageId?: string;
  preview?: boolean;
  packageQuestions?: PackageQuestion[];
}) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  if (sentTo) {
    return (
      <div className="q-asked">
        <h2 className="q-asked-title">Request sent to {studioName}.</h2>
        <p className="q-auth-body">
          They will review it and respond. This is a request; nothing is confirmed
          until they accept it.
        </p>
        {/*
          * The link is given now rather than only emailed, because no mail is
          * sent yet and because a page they can return to is the thing that
          * makes the answer readable at all.
          */}
        <p className="q-auth-body">Save this link. Their response will appear here.</p>
        <a className="q-share" href={sentTo}>{sentTo}</a>
      </div>
    );
  }

  return (
    <form
      className="q-auth-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (preview) return;
        const form = new FormData(event.currentTarget);
        setProblem(null);
        start(async () => {
          try {
            const { token } = await requestBooking({
              slug,
              name: String(form.get('name') ?? ''),
              email: String(form.get('email') ?? ''),
              wants: String(form.get('wants') ?? ''),
              askedFor: String(form.get('askedFor') ?? '') || null,
              packageId: String(form.get('packageId') ?? '') || null,
              packageAnswers: packageQuestions.flatMap(({ id, prompt, kind }) => {
                const value = String(form.get(`question-${id}`) ?? '');
                return value.trim() ? [{ questionId: id, prompt, kind, value }] : [];
              }),
            });
            setSentTo(`${window.location.origin}/r/${token}`);
          } catch (err) {
            setProblem(err instanceof Error ? err.message : 'That did not send');
          }
        });
      }}
    >
      {problem && <p className="q-auth-problem" role="alert">{problem}</p>}

      <label className="q-auth-field">
        <span className="q-label">Name</span>
        <input className="q-input" name="name" required autoFocus={!fixedPackageId} autoComplete="name" />
      </label>

      <label className="q-auth-field">
        <span className="q-label">Email</span>
        <input className="q-input" name="email" type="email" required autoComplete="email" />
        <span className="q-auth-hint">Used to send you a response.</span>
      </label>

      {/*
        * Shown only when the studio has published something. A studio that
        * works case by case gets a plain enquiry, which is what it had.
        */}
      {fixedPackageId && (
        <input type="hidden" name="packageId" value={fixedPackageId} />
      )}

      <label className="q-auth-field">
        <span className="q-label">Details</span>
        <textarea
          className="q-input" name="wants" rows={4} required
          placeholder="Describe what you are looking for."
        />
      </label>

      <label className="q-auth-field">
        <span className="q-label">Preferred date</span>
        <input className="q-input" name="askedFor" type="date" />
        <span className="q-auth-hint">Optional.</span>
      </label>

      {packageQuestions.length > 0 && (
        <fieldset className="q-booking-questions">
          <legend className="q-label">Package questions</legend>
          <p className="q-auth-hint">Optional</p>
          {packageQuestions.map(({ id, prompt, kind }) => (
            <label className="q-auth-field" key={id}>
              <span className="q-booking-question">{prompt}</span>
              {kind === 'text'
                ? <textarea className="q-input" name={`question-${id}`} rows={2} maxLength={MAX_PACKAGE_ANSWER_LENGTH} />
                : <input className="q-input" name={`question-${id}`} type={kind} step={kind === 'number' ? 'any' : undefined} />}
            </label>
          ))}
        </fieldset>
      )}

      <button type="submit" className="q-btn q-btn-primary q-auth-go" disabled={working} aria-disabled={preview || undefined}>
        {working ? 'Sending' : 'Send request'}
      </button>
    </form>
  );
}
