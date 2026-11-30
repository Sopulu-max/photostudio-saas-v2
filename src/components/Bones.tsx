/**
 * What a studio sees while a page is being read.
 *
 * Not a spinner. A spinner says something is happening somewhere; this says
 * what is coming, in the shape it will arrive in and in the place it will
 * arrive — a title, a line under it, then rows. When the real page lands it
 * occupies the same space, so nothing jumps.
 *
 * It renders inside the shell rather than instead of it, which is the whole
 * reason the sidebar lives in a layout. The chrome stays put; only this
 * region changes.
 *
 * Deliberately generic. A per-page skeleton that drifts from its page is a
 * lie about what is coming, and ten of them would drift. The parts every
 * studio page shares — a title, a subtitle, a stack of rows — are the parts
 * worth standing in for.
 *
 * IT IS A COMPONENT BECAUSE A BOUNDARY IS NOT INHERITED THE WAY IT LOOKS.
 * There was one `loading.tsx`, beside the studio layout, and it answered a
 * press on Clients in 168ms. Opening a package answered in 2,774ms — which is
 * to say not at all: the old page sat there frozen and was then replaced,
 * which is exactly what a website does and what this is not meant to be.
 *
 * A `loading.tsx` stands in for the segment it sits in and the segments it
 * REPLACES. Going from /packages to /packages/<id> replaces nothing — it adds
 * a segment underneath — so the boundary beside the studio layout was never
 * reached, and nothing stood in for the part that was actually arriving.
 * Every segment that can be opened into needs its own, and they all render
 * this, so there is still one answer to "what is coming".
 */
export function Bones({ rows = 4 }: {
  /** How many lines of content to stand in for. */
  rows?: number;
}) {
  return (
    <div className="q-page" aria-busy="true" aria-live="polite">
      <span className="q-sr">Loading</span>

      <header className="q-page-header">
        <div className="q-stack q-stack-sm">
          <span className="q-bone q-bone-title" />
          <span className="q-bone q-bone-line" />
        </div>
      </header>

      <div className="q-stack q-stack-sm">
        {Array.from({ length: rows }, (_, row) => (
          <span key={row} className="q-bone q-bone-row" />
        ))}
      </div>
    </div>
  );
}
