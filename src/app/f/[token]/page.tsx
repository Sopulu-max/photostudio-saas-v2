import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { publicBookingFormPage } from '@/weave/bookings/forms';
import { PublicIntake } from './PublicIntake';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const resolved = await publicBookingFormPage(token);
  return { title: resolved ? `${resolved.form.title} · ${resolved.form.studioName}` : 'Booking form' };
}

export default async function PublicBookingFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const resolved = await publicBookingFormPage(token);
  if (!resolved) notFound();
  const { form, catalogue } = resolved;

  return (
    <main className="q-bookform-public" data-surface="client">
      <article className="q-bookform-document">
        <header className="q-bookform-document-header">
          <span className="q-label">{form.studioName}</span>
          <h1 className="q-page-title">{form.title}</h1>
          {form.introduction && <p>{form.introduction}</p>}
        </header>
        <PublicIntake form={form} catalogue={catalogue} />
      </article>
    </main>
  );
}
