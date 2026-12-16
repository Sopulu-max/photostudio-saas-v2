/**
 * A position as a coloured tag.
 *
 * Colour is assigned by first appearance in the list being drawn — the same
 * reading the calendar gives occasion types — from the status palette's own
 * token pairs, wrapping after eight. The word always stays on the tag, so
 * the colour tells types apart at a glance without becoming a key anyone
 * must learn. The studio's title is shown exactly as configured.
 */
export function positionTintMap(mates: readonly { positions: readonly string[] }[]): Map<string, number> {
  const tints = new Map<string, number>();
  for (const { positions } of mates) {
    for (const position of positions) {
      const key = position.trim().toLowerCase();
      if (!key || tints.has(key)) continue;
      tints.set(key, tints.size % 8);
    }
  }
  return tints;
}

export function tintForPosition(tints: ReadonlyMap<string, number>, position: string | null): number {
  const key = position?.trim().toLowerCase();
  return key ? tints.get(key) ?? 0 : 0;
}

export function PositionTag({ position, tint }: { position: string; tint: number }) {
  return (
    <span className="q-position-tag" data-tint={tint}>
      {position}
    </span>
  );
}
