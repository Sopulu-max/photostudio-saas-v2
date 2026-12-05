import { findBookingClients } from '@/weave/clients/search';
import { whoIsAsking } from '@/weave/studio';

export async function POST(request: Request) {
  const who = await whoIsAsking();
  if (!who) return new Response(null, { status: 401 });

  // Keep names and contact details out of the request URL and access logs.
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== 'string' || body.length > 200 || body.includes('\0')) {
    return new Response(null, { status: 400 });
  }

  const term = body.trim();
  const matches = term ? await findBookingClients(who.studioId, term) : [];
  if (!matches) return new Response(null, { status: 503 });

  return Response.json(matches, { headers: { 'Cache-Control': 'private, no-store' } });
}
