import 'server-only';

import { weave as db } from '@/weave/db';

const OCCASIONS = [
  'Wedding', 'Headshots', 'Birthday', 'Naming Ceremony', 'Family Portraits',
  'Graduation', 'Engagement', 'Corporate Event', 'Maternity', 'Newborn',
  'Anniversary', 'Product Photography',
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
  const { data, error } = await db.from('booking_occasions')
    .select('occasion')
    .eq('studio_id', studioId)
    .not('occasion', 'is', null)
    .order('created_at', { ascending: false })
    .order('position', { ascending: true })
    .limit(HISTORY_LIMIT);

  if (error) console.error('Could not read recent occasions:', error.code);
  return withHistory(OCCASIONS, data?.map(({ occasion }) => occasion) ?? []);
}

