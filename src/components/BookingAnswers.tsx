import type { PackageAnswer } from '@/weave/bookings/shape';

const DATE_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function BookingAnswers({ answers }: { answers: PackageAnswer[] }) {
  return (
    <dl className="q-booking-answers">
      {answers.map(({ questionId, prompt, kind, value }) => (
        <div key={questionId}>
          <dt>{prompt}</dt>
          <dd>{kind === 'date' ? DATE_FORMAT.format(new Date(`${value}T00:00:00Z`)) : value}</dd>
        </div>
      ))}
    </dl>
  );
}
