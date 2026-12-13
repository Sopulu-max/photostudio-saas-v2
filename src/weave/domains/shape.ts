/**
 * Business domains: what an organisation does, in its own words.
 *
 * A domain is a broad area of activity — Photography, Videography, Printing,
 * or a name no other business would use. Domains live in
 * Business Configuration (Settings), beside currency and working hours:
 * they are configuration, not identity and not permission. Activating a
 * domain grants nothing, switches no module on, and changes no system role.
 * A domain only classifies what the studio already sells.
 *
 * A SERVICE CATEGORY groups offerings inside one domain. A category belongs
 * to exactly one domain; a package may stand in several domains at once and
 * carry at most one category.
 *
 * A CAPABILITY is a named ability the organisation offers — drone filming,
 * studio rental — linked to the domain it belongs to, when it has one.
 *
 * Packages remain the offering. Nothing here duplicates them: domains and
 * categories classify packages and print products through join rows, and
 * the packages and store pages stay the only places those things are
 * edited. Records are never deleted to make a point — a domain, category or
 * capability is deactivated instead, and its classifications remain as the
 * history they are.
 */

export type DomainStatus = 'active' | 'inactive';

export type BusinessDomain = {
  id: string;
  name: string;
  description: string | null;
  status: DomainStatus;
  categoryCount: number;
  packageCount: number;
  productCount: number;
};

export type ServiceCategory = {
  id: string;
  domainId: string;
  domainName: string;
  name: string;
  status: DomainStatus;
};

export type BusinessCapability = {
  id: string;
  name: string;
  domainId: string | null;
  domainName: string | null;
  status: DomainStatus;
};

export type DomainReadings = {
  activeDomains: number;
  totalDomains: number;
  /** Active categories belonging to active domains — what a picker can offer. */
  activeCategories: number;
  packagesClassified: number;
  packagesTotal: number;
  capabilities: number;
};

/**
 * Starting points, offered one click at a time and nothing more. These are
 * suggestions in the interface, never seeded rows and never an exhaustive
 * list: a studio working in none of these areas types its own domain and
 * that row is exactly as first-class as any suggested one. The list leans
 * photographic because Weave's studios are photographic — it is a courtesy,
 * not an architecture, and no code path requires a domain to be on it.
 */
export const SUGGESTED_DOMAINS = [
  'Photography',
  'Videography',
  'Printing',
  'Graphic Design',
  'Film Production',
  'Audio Production',
  'Publishing',
  'Consulting',
  'Events',
] as const;

/** Suggestions a studio has not taken yet, compared the way a person compares — case-insensitively, trimmed. */
export function remainingSuggestions(existingNames: readonly string[]): string[] {
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  return SUGGESTED_DOMAINS.filter((name) => !taken.has(name.toLowerCase()));
}

/** The words a domain is shown by. Its own name, exactly as typed, always. */
export function sayDomainNames(names: readonly string[]): string {
  return names.join(' · ');
}
