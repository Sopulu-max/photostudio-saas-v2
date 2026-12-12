import Link from 'next/link';
import { redirect } from 'next/navigation';
import { whoIsAsking } from '@/weave/studio';
import { paymentsRegister } from '@/weave/payments/queries';
import { sayOwing } from '@/weave/payments/register';
import { PaymentsRegister } from './PaymentsRegister';

export const dynamic = 'force-dynamic';

/**
 * Booking invoices and what is owed on them.
 *
 * The subtitle is the reading, not a label: how many invoices stand open,
 * what they owe, and what came in this month. Below it, one register read
 * three ways — by issued month, as a table, and as a board by status.
 */
export default async function PaymentsPage() {
  if (!await whoIsAsking()) redirect('/login');

  const today = new Date().toLocaleDateString('en-CA');
  const data = await paymentsRegister(today);

  return (
    <div className="q-page q-payments-index">
      <header className="q-page-header q-payments-heading">
        <div>
          <h1 className="q-page-title">Payments</h1>
          <p className="q-page-subtitle">
            {data ? sayOwing(data.invoices, data.receivedThisMonth) : 'Booking invoices and balances'}
          </p>
        </div>
        <Link href="/bookings" className="q-btn q-btn-secondary q-btn-sm">View bookings</Link>
      </header>

      {data === null
        ? <p className="q-note q-note-bad">Booking invoices unavailable</p>
        : <PaymentsRegister invoices={data.invoices} />}
    </div>
  );
}
