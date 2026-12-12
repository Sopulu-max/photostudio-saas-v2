export function PersonAvatar({ name, url, large = false }: {
  name: string;
  url: string | null;
  large?: boolean;
}) {
  /*
   * A bare initial takes a muted tint by name, so the same person is the
   * same colour on every line they appear on. Deterministic, from the name
   * itself — nothing stored, nothing to keep in step.
   */
  const tint = [...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 6;
  return (
    <span
      className={large ? 'q-face q-face-lg' : 'q-face'}
      data-tint={url ? undefined : tint}
      aria-hidden="true"
    >
      {url
        /* eslint-disable-next-line @next/next/no-img-element */
        ? <img src={url} alt="" />
        : <span className="q-face-bare">{Array.from(name)[0]}</span>}
    </span>
  );
}
