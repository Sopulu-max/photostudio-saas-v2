import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { studioBookingForm } from '@/weave/bookings/forms';
import { bookingPackageChoices } from '@/weave/bookings/packageQueries';
import { domains, serviceCategories } from '@/weave/domains/actions';
import { whoIsAsking } from '@/weave/studio';
import { BookingFormEditor } from './BookingFormEditor';

export const dynamic = 'force-dynamic';

export default async function BookingFormEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const who = await whoIsAsking();
  if (!who) redirect('/login');
  const { id } = await params;
  const [form, request, catalogue, domainList, categoryList] = await Promise.all([
    studioBookingForm(id), headers(), bookingPackageChoices(who.studioId, true), domains(), serviceCategories(),
  ]);
  if (!form) notFound();
  const host = request.get('x-forwarded-host') ?? request.get('host') ?? 'localhost:3000';
  const protocol = request.get('x-forwarded-proto') ?? (/(^|\.)localhost(?::\d+)?$/.test(host) ? 'http' : 'https');
  return (
    <BookingFormEditor
      form={form} studioName={who.studioName} origin={`${protocol}://${host}`} catalogue={catalogue}
      domainsList={domainList} categories={categoryList}
    />
  );
}
