import { afterAll, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import { amendClient, readClient } from '@/weave/clients/actions';

vi.hoisted(async () => {
  if (!globalThis.WebSocket) {
    const { default: WebSocket } = await import('ws');
    vi.stubGlobal('WebSocket', WebSocket);
  }
});
vi.mock('@/weave/studio', () => ({ whoIsAsking: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const studios: string[] = [];

afterAll(async () => {
  vi.unstubAllGlobals();
  if (studios.length === 0) return;
  const { data } = await db.from('studios').delete().in('id', studios).select('id').throwOnError();
  expect(data).toHaveLength(studios.length);
});

it('a client’s details can be corrected from their own page — and only a client’s', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Client edit test' })
    .select('id').single().throwOnError();
  studios.push(studio.id);

  const { data: actor } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();

  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: studio.id, userId: 'test', personId: actor.id,
    studioName: 'Client edit test', systemRole: 'owner',
  });

  const { data: client } = await db.from('people').insert({
    studio_id: studio.id, name: 'Adaeze Okafor', email: 'ada@old.example.com', phone: '08010000001',
  }).select('id').single().throwOnError();
  await db.from('bookings').insert({
    studio_id: studio.id, client_id: client.id, accepted_at: '2026-12-01T00:00:00Z', occasion: 'Wedding',
  }).throwOnError();

  expect(await readClient(client.id)).toMatchObject({ name: 'Adaeze Okafor', phone: '08010000001' });

  await amendClient({
    personId: client.id,
    name: 'Adaeze Nwosu', email: 'ADA@NEW.example.com', phone: '08020000002',
  });
  expect(await readClient(client.id)).toMatchObject({
    name: 'Adaeze Nwosu', email: 'ada@new.example.com', phone: '08020000002',
  });

  /* Contact details may be emptied again; a name may not. */
  await amendClient({ personId: client.id, email: '', phone: '' });
  expect(await readClient(client.id)).toMatchObject({ email: null, phone: null });
  await expect(amendClient({ personId: client.id, name: '  ' })).rejects.toThrow('needs a name');
  await expect(amendClient({ personId: client.id, email: 'not-an-email' }))
    .rejects.toThrow('not an email address');

  /* The client door never rewrites somebody who works here. */
  await expect(amendClient({ personId: actor.id, name: 'Renamed Owner' })).rejects.toThrow('not found');
  const { data: actorAfter } = await db.from('people').select('name').eq('id', actor.id).single().throwOnError();
  expect(actorAfter.name).toBe('Studio Owner');
});
