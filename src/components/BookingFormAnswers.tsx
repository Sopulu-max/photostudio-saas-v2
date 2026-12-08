import { BookingAnswers } from '@/components/BookingAnswers';
import type { BookingFormSubmission } from '@/weave/bookings/formShape';

export function BookingFormAnswers({ submission }: { submission: BookingFormSubmission }) {
  return (
    <BookingAnswers answers={submission.answers.map(({ id, label, type, value }) => ({
      questionId: id, prompt: label, kind: type === 'date' || type === 'number' ? type : 'text', value,
    }))} />
  );
}
