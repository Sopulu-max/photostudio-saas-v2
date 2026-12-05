export function PersonAvatar({ name, url, large = false }: {
  name: string;
  url: string | null;
  large?: boolean;
}) {
  return (
    <span className={large ? 'q-face q-face-lg' : 'q-face'} aria-hidden="true">
      {url
        /* eslint-disable-next-line @next/next/no-img-element */
        ? <img src={url} alt="" />
        : <span className="q-face-bare">{Array.from(name)[0]}</span>}
    </span>
  );
}
