import { amountsOf } from '@/weave/payments/register';
import type { InvoiceSummary } from '@/weave/payments/shape';

/** The invoice's standing as a coloured tag. The word stays on the tag, so colour is never a key. */
export function InvoiceStatusTag({ invoice }: { invoice: InvoiceSummary }) {
  const { status, statusLabel } = amountsOf(invoice);
  return (
    <span className="q-invoice-status" data-status={status}>
      {statusLabel}
    </span>
  );
}
