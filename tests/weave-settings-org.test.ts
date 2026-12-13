import { afterAll, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import {
  createLocation, locations, members, organization, setMemberRole,
  updateBranding, updateBusinessConfiguration, updateOrganizationProfile,
} from '@/weave/settings/actions';
import { readMember } from '@/weave/team/actions';
import { priceForInvoice } from '@/weave/payments/shape';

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

it('completes the organisation in place: profile, configuration, locations, branding, members', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Org foundation test', slug: 'org-foundation-test' })
    .select('id').single().throwOnError();
  studios.push(studio.id);

  const { data: actor } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner', email: 'owner@example.com',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();

  const { data: member } = await db.from('people').insert({
    studio_id: studio.id, name: 'Second Member', email: 'second@example.com',
    joined_at: '2026-02-01T00:00:00Z', system_role: 'staff', employee_code: 'EMP-002',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();

  vi.mocked(whoIsAsking).mockResolvedValue({
    studioId: studio.id, userId: 'test', personId: actor.id,
    studioName: 'Org foundation test', systemRole: 'owner',
  });

  /* Identity starts empty apart from the name founded with. */
  const before = await organization();
  expect(before).toMatchObject({ name: 'Org foundation test', slug: 'org-foundation-test', currency: null, timezone: null });

  await updateOrganizationProfile({
    tradingName: 'GlamourXtra Studio',
    legalName: 'Glamour Studio Limited',
    city: 'Lagos',
    country: 'Nigeria',
    officialEmail: 'hello@example.com',
  });
  await expect(updateOrganizationProfile({ officialEmail: 'not-an-email' }))
    .rejects.toThrow('not an email address');

  const afterProfile = await organization();
  expect(afterProfile).toMatchObject({
    tradingName: 'GlamourXtra Studio',
    legalName: 'Glamour Studio Limited',
    city: 'Lagos',
    country: 'Nigeria',
    officialEmail: 'hello@example.com',
  });

  /* Configuration validates and normalises. */
  await updateBusinessConfiguration({
    currency: 'usd', timezone: 'Africa/Lagos', dateFormat: 'DD/MM/YYYY',
    timeFormat: '12h', defaultWorkingDays: [5, 1, 2, 3, 4], defaultStartTime: '08:00', defaultEndTime: '17:00',
  });
  await expect(updateBusinessConfiguration({ currency: 'XX' })).rejects.toThrow('valid currency');
  await expect(updateBusinessConfiguration({ timezone: 'Mars/Olympus' })).rejects.toThrow('valid timezone');

  const configured = await organization();
  expect(configured).toMatchObject({
    currency: 'USD', timezone: 'Africa/Lagos', dateFormat: 'DD/MM/YYYY',
    timeFormat: '12h', defaultWorkingDays: [1, 2, 3, 4, 5],
    defaultStartTime: '08:00', defaultEndTime: '17:00',
  });

  /* The configured currency is the invoice price fallback. */
  expect(priceForInvoice([], configured?.currency ?? null)).toMatchObject({ currency: 'USD', source: 'quote' });
  expect(priceForInvoice([])).toMatchObject({ currency: 'NGN' });

  /* Branding validates hex colours. */
  await expect(updateBranding({ brandPrimaryColor: 'green' })).rejects.toThrow('hex');
  await updateBranding({ brandPrimaryColor: '#2e5b4c', socialLinks: { Instagram: 'https://instagram.com/example' } });
  expect(await organization()).toMatchObject({
    brandPrimaryColor: '#2e5b4c',
    socialLinks: { Instagram: 'https://instagram.com/example' },
  });

  /* Locations: one primary, and making a second primary demotes the first. */
  const { id: firstId } = await createLocation({ name: 'Main studio', city: 'Lagos', isPrimary: true });
  const { id: secondId } = await createLocation({ name: 'Second studio', city: 'Abuja', isPrimary: true });
  const all = await locations();
  expect(all.find((l) => l.id === firstId)?.isPrimary).toBe(false);
  expect(all.find((l) => l.id === secondId)?.isPrimary).toBe(true);

  /* Members are account-linked people; roles change through the same guard as elsewhere. */
  const memberList = await members();
  expect(memberList.map((m) => m.personId).sort()).toEqual([actor.id, member.id].sort());
  expect(memberList.find((m) => m.personId === actor.id)?.systemRole).toBe('owner');

  await setMemberRole(member.id, 'manager');
  expect((await readMember(member.id))?.systemRole).toBe('manager');
});
