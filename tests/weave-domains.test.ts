import { afterAll, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { weave as db } from '@/weave/db';
import { whoIsAsking } from '@/weave/studio';
import {
  capabilities, createCapability, createDomain, createServiceCategory, domains,
  domainReadings, packageClassification, packageDomainNames, productDomainIds,
  removeServiceCategory, serviceCategories, setDomainStatus, setPackageClassification,
  setProductClassification,
} from '@/weave/domains/actions';
import { remainingSuggestions } from '@/weave/domains/shape';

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

it('domains, categories and capabilities in Settings, classification on packages and products', async () => {
  const { data: studio } = await db.from('studios').insert({ name: 'Domains test', slug: 'domains-test' })
    .select('id').single().throwOnError();
  studios.push(studio.id);

  const { data: owner } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Owner', email: 'owner@example.com',
    joined_at: '2026-01-01T00:00:00Z', system_role: 'owner', employee_code: 'EMP-001',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();

  const { data: staff } = await db.from('people').insert({
    studio_id: studio.id, name: 'Studio Staff', email: 'staff@example.com',
    joined_at: '2026-02-01T00:00:00Z', system_role: 'staff', employee_code: 'EMP-002',
    auth_user_id: randomUUID(),
  }).select('id').single().throwOnError();

  const as = (personId: string, systemRole: string) =>
    vi.mocked(whoIsAsking).mockResolvedValue({
      studioId: studio.id, userId: 'test', personId,
      studioName: 'Domains test', systemRole: systemRole as never,
    });
  as(owner.id, 'owner');

  /* Nothing is seeded — a new organisation starts with no domains at all. */
  expect(await domains()).toEqual([]);
  expect((await domainReadings()).totalDomains).toBe(0);

  /* Domains are the studio's own words; a duplicate name, in any case, refuses. */
  const { id: photographyId } = await createDomain({ name: 'Photography', description: 'Core work' });
  const { id: videographyId } = await createDomain({ name: 'Videography' });
  await expect(createDomain({ name: 'photography' })).rejects.toThrow('already exists');
  await expect(createDomain({ name: '   ' })).rejects.toThrow('needs a name');

  /* Suggestions stop offering what the studio already has, in any case. */
  expect(remainingSuggestions(['Photography', 'VIDEOGRAPHY'])).not.toContain('Photography');
  expect(remainingSuggestions([])).toContain('Photography');

  /* A category is unique inside its domain, and free to repeat under another. */
  const { id: portraitsId } = await createServiceCategory({ domainId: photographyId, name: 'Portraits' });
  await expect(createServiceCategory({ domainId: photographyId, name: 'portraits' }))
    .rejects.toThrow('already has a category');
  await createServiceCategory({ domainId: videographyId, name: 'Portraits' });
  expect((await serviceCategories()).map((c) => c.name).sort()).toEqual(['Portraits', 'Portraits']);

  /* Capabilities carry an optional domain. */
  await createCapability({ name: 'Drone filming', domainId: videographyId });
  await expect(createCapability({ name: 'Drone filming' })).rejects.toThrow('already exists');
  expect(await capabilities()).toMatchObject([{ name: 'Drone filming', domainName: 'Videography' }]);

  /* Offerings to classify: one package, one priced product. */
  const { data: pack } = await db.from('packages').insert({
    studio_id: studio.id, name: 'Wedding package',
  }).select('id').single().throwOnError();
  const { data: priceList } = await db.from('price_lists').insert({
    studio_id: studio.id, name: 'Test list',
  }).select('id').single().throwOnError();
  const { data: product } = await db.from('products').insert({
    studio_id: studio.id, price_list_id: priceList.id, name: 'Test print', price: 5000,
  }).select('id').single().throwOnError();

  /* A category puts its package in the category's domain by construction,
   * and a package may stand in several domains at once. */
  await setPackageClassification({
    packageId: pack.id, domainIds: [videographyId], serviceCategoryId: portraitsId,
  });
  const classification = await packageClassification(pack.id);
  expect(classification.serviceCategoryId).toBe(portraitsId);
  expect(classification.domainIds.sort()).toEqual([photographyId, videographyId].sort());
  expect((await packageDomainNames())[pack.id].sort()).toEqual(['Photography', 'Videography']);
  expect((await domains()).find((d) => d.id === photographyId)?.packageCount).toBe(1);

  /* Products classify the same way. */
  await setProductClassification({ productId: product.id, domainIds: [photographyId] });
  expect((await productDomainIds())[product.id]).toEqual([photographyId]);
  expect((await domainReadings()).packagesClassified).toBe(1);

  /* Configuration is owner/administrator work; classification is package work. */
  as(staff.id, 'staff');
  await expect(createDomain({ name: 'Staff domain' })).rejects.toThrow('Not permitted');
  await setPackageClassification({ packageId: pack.id, domainIds: [], serviceCategoryId: null });
  expect((await packageClassification(pack.id)).domainIds).toEqual([]);

  /* Deactivation hides a domain from readings without erasing anything. */
  as(owner.id, 'owner');
  await setPackageClassification({
    packageId: pack.id, domainIds: [photographyId], serviceCategoryId: portraitsId,
  });
  await setDomainStatus({ id: photographyId, status: 'inactive' });
  const afterDeactivate = await domainReadings();
  expect(afterDeactivate.activeDomains).toBe(1);
  expect(afterDeactivate.totalDomains).toBe(2);
  expect((await packageClassification(pack.id)).domainIds).toContain(photographyId);

  /* Removing a category unclassifies the package's finer grouping only. */
  await removeServiceCategory({ id: portraitsId });
  const afterRemoval = await packageClassification(pack.id);
  expect(afterRemoval.serviceCategoryId).toBeNull();
  expect(afterRemoval.domainIds).toEqual([photographyId]);
});
