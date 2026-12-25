/**
 * Sending a published booking form to a client.
 *
 * The link is the whole product: a client opens it, fills the form, and the
 * request lands in the studio's Requests. These helpers only word that link
 * for the channels a studio actually sends through — pasted into a chat, or
 * dropped into an email — with no mail provider in between.
 */
export type BookingFormShare = {
  url: string;
  message: string;
  subject: string;
  whatsappUrl: string;
  emailUrl: string;
};

export function bookingFormShare(input: { studioName: string; title: string; url: string }): BookingFormShare {
  const studioName = input.studioName.trim();
  const title = input.title.trim();
  const lines = [
    studioName
      ? `${studioName}: please fill in this form to request a booking.`
      : 'Please fill in this form to request a booking.',
    input.url,
  ];
  const message = lines.join('\n');
  const subject = title && studioName ? `${title} — ${studioName}` : title || studioName || 'Booking form';

  return {
    url: input.url,
    message,
    subject,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(message)}`,
    emailUrl: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`,
  };
}
