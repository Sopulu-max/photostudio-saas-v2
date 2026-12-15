import { sayWorkingDays, type EmploymentStatus, type StudioDayHours, type SystemRole } from '@/weave/team/shape';

export type { StudioDayHours };

/**
 * The organisation: weave.studios, completed.
 *
 * One entity, not a second one beside it. Identity says who the business
 * is; configuration says how it runs (currency, timezone, formats,
 * default working hours); branding says how it presents publicly. All of
 * it is nullable by design — a studio starts with a name and fills the
 * rest in when it chooses, and nothing here is invented for it.
 */

export type Organization = {
  id: string;
  name: string;
  slug: string | null;
  tradingName: string | null;
  legalName: string | null;
  organizationType: string | null;
  description: string | null;
  officialEmail: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  registrationNumber: string | null;
  taxId: string | null;
  logoPath: string | null;
  secondaryLogoPath: string | null;
  brandPrimaryColor: string | null;
  brandSecondaryColor: string | null;
  brandDescription: string | null;
  socialLinks: Record<string, string>;
  currency: string | null;
  timezone: string | null;
  dateFormat: string | null;
  timeFormat: string | null;
  /** Opening hours by weekday. A weekday with no entry is closed. */
  openingHours: StudioDayHours[];
};

/** The studio's week of hours, grouped — "Mon–Fri 08:30–20:00 · Sat 10:00–14:00", or "Closed every day". */
export function studioHoursSummary(hours: readonly StudioDayHours[]): string {
  const entries = [...hours].sort((a, b) => a.day - b.day);
  if (entries.length === 0) return 'Closed every day';
  const parts: string[] = [];
  let run = [entries[0]];
  const flush = () => {
    parts.push(`${sayWorkingDays(run.map((e) => e.day))} ${run[0].open}–${run[0].close}`);
  };
  for (const entry of entries.slice(1)) {
    const last = run[run.length - 1];
    if (entry.day === last.day + 1 && entry.open === last.open && entry.close === last.close) {
      run.push(entry);
    } else {
      flush();
      run = [entry];
    }
  }
  flush();
  return parts.join(' · ');
}

export type OrganizationLocation = {
  id: string;
  name: string;
  type: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
  status: 'active' | 'inactive';
};

/** Somebody with application access to this organisation. */
export type OrgMember = {
  personId: string;
  name: string;
  email: string | null;
  phone: string | null;
  systemRole: SystemRole;
  employmentStatus: EmploymentStatus;
  departmentName: string | null;
  positionTitle: string | null;
  joinedAt: string;
};

export const DATE_FORMATS: { value: string; label: string }[] = [
  { value: 'YYYY-MM-DD', label: '2026-12-13' },
  { value: 'DD/MM/YYYY', label: '13/12/2026' },
  { value: 'MM/DD/YYYY', label: '12/13/2026' },
];

export const TIME_FORMATS: { value: string; label: string }[] = [
  { value: '12h', label: '12-hour (8:05 am)' },
  { value: '24h', label: '24-hour (08:05)' },
];

export const SOCIAL_PLATFORMS = ['Instagram', 'Facebook', 'X', 'TikTok', 'LinkedIn', 'YouTube'] as const;

/**
 * What each system role may do, stated once. This is the Roles &
 * Permissions page's single source, and the limits below are what the
 * server actions actually enforce — the page documents the code, it
 * does not wish for a finer matrix than exists.
 */
export const ROLE_CAPABILITIES: { role: SystemRole; label: string; capabilities: string[] }[] = [
  {
    role: 'owner',
    label: 'Owner',
    capabilities: [
      'Manage organisation profile, branding and configuration',
      'Manage service domains, service categories and capabilities',
      'Manage people, departments and positions',
      'Assign system roles',
      'Record and correct attendance',
    ],
  },
  {
    role: 'admin',
    label: 'Administrator',
    capabilities: [
      'Manage organisation profile, branding and configuration',
      'Manage service domains, service categories and capabilities',
      'Manage people, departments and positions',
      'Record and correct attendance',
    ],
  },
  {
    role: 'manager',
    label: 'Manager',
    capabilities: [
      'Record and correct attendance',
      'View people and organisation settings',
    ],
  },
  {
    role: 'staff',
    label: 'Staff',
    capabilities: [
      'View permitted information',
      'Check in and out for themselves',
    ],
  },
];
