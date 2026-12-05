import 'server-only';

import { weave as db } from '@/weave/db';

const OCCASIONS = [
  'Wedding', 'Headshots', 'Birthday', 'Naming Ceremony', 'Family Portraits',
  'Graduation', 'Engagement', 'Corporate Event', 'Maternity', 'Newborn',
  'Anniversary', 'Product Photography',
];

const ROLES = [
  'Photographer', 'Second Shooter', 'Videographer', 'Retoucher',
  'Photography Assistant', 'Video Editor', 'Producer', 'Studio Manager',
  'Lighting Technician', 'Digital Technician',
];

const HISTORY_LIMIT = 250;

function withHistory(defaults: string[], history: (string | null)[]): string[] {
  const labels = new Map<string, string>();
  for (const value of [...history, ...defaults]) {
    const label = value?.trim();
    if (label && !labels.has(label.toLowerCase())) labels.set(label.toLowerCase(), label);
  }
  return [...labels.values()];
}

export async function occasionSuggestions(studioId: string): Promise<string[]> {
  const { data, error } = await db.from('bookings')
    .select('occasion')
    .eq('studio_id', studioId)
    .not('occasion', 'is', null)
    .order('updated_at', { ascending: false })
    .order('id')
    .limit(HISTORY_LIMIT);

  if (error) console.error('Could not read recent occasions:', error.code);
  return withHistory(OCCASIONS, data?.map(({ occasion }) => occasion) ?? []);
}

export async function roleSuggestions(studioId: string): Promise<string[]> {
  const { data, error } = await db.from('people')
    .select('role')
    .eq('studio_id', studioId)
    .not('joined_at', 'is', null)
    .not('role', 'is', null)
    .order('updated_at', { ascending: false })
    .order('id')
    .limit(HISTORY_LIMIT);

  if (error) console.error('Could not read recent team roles:', error.code);
  return withHistory(ROLES, data?.map(({ role }) => role) ?? []);
}
