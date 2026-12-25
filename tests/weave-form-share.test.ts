import { describe, it, expect } from 'vitest';
import { bookingFormShare } from '@/weave/bookings/shareForm';

describe('bookingFormShare', () => {
  const url = 'http://localhost:3000/f/abc-123';

  it('words the link for a chat with the studio named', () => {
    const share = bookingFormShare({ studioName: 'Glamour Studio', title: 'Wedding enquiries', url });
    expect(share.message).toBe(`Glamour Studio: please fill in this form to request a booking.\n${url}`);
    expect(share.subject).toBe('Wedding enquiries — Glamour Studio');
  });

  it('carries the message encoded into WhatsApp and email links', () => {
    const share = bookingFormShare({ studioName: 'Glamour Studio', title: 'Wedding enquiries', url });
    expect(share.whatsappUrl).toBe(`https://wa.me/?text=${encodeURIComponent(share.message)}`);
    expect(share.emailUrl).toBe(`mailto:?subject=${encodeURIComponent(share.subject)}&body=${encodeURIComponent(share.message)}`);
  });

  it('falls back plainly when a name is missing', () => {
    expect(bookingFormShare({ studioName: '', title: '', url }).message)
      .toBe(`Please fill in this form to request a booking.\n${url}`);
    expect(bookingFormShare({ studioName: 'Glamour Studio', title: '', url }).subject).toBe('Glamour Studio');
    expect(bookingFormShare({ studioName: '', title: 'Wedding enquiries', url }).subject).toBe('Wedding enquiries');
  });
});
