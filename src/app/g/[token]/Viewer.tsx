'use client';

import { useEffect, useState, useSyncExternalStore, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  collectionsForVisitor, commentOnGalleryFile, createVisitorCollection, favourite, picksOf,
  prepareGalleryDownload, recordGalleryView, submitGallerySelection, toggleCollectionFile,
} from '@/weave/galleries/actions';
import { GALLERY_COVER_COUNTS, type ClientGalleryCollection, type PublicGallery } from '@/weave/galleries/shape';
import { storeAcceptsFile, type ProductKind } from '@/weave/store/shape';
import { Lightbox } from './Lightbox';
import { ClientHub } from './ClientHub';
import { AlbumProofs } from './AlbumProofs';

const REMEMBERED = 'weave.visitor.email';

function subscribeToRememberedEmail(callback: () => void) {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

function readRememberedEmail() {
  try { return window.localStorage.getItem(REMEMBERED) ?? ''; } catch { return ''; }
}

function noRememberedEmail() { return ''; }

/**
 * The client's side of a gallery: keeping pictures, and buying them.
 *
 * KEEPING AND BUYING ARE SEPARATE MODES on purpose. A tap that sometimes
 * favourites and sometimes opens a shop is a tap nobody trusts, and the two
 * answer different questions - which ones do you like, and which ones do you
 * want made.
 */
export function Viewer({
  gallery, storeKinds,
}: {
  gallery: PublicGallery;
  storeKinds: ProductKind[];
}) {
  const router = useRouter();
  const storePath = `/g/${gallery.token}/store`;
  const hasStore = storeKinds.length > 0;
  const [email, setEmail] = useState('');
  const rememberedEmail = useSyncExternalStore(
    subscribeToRememberedEmail, readRememberedEmail, noRememberedEmail,
  );
  const visitorEmail = email || rememberedEmail;
  const [typed, setTyped] = useState('');
  const [picks, setPicks] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<'keep' | 'collect'>('keep');
  const [collections, setCollections] = useState<ClientGalleryCollection[]>([]);
  const [collectionName, setCollectionName] = useState('');
  const [collectingId, setCollectingId] = useState('');
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [slideshow, setSlideshow] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [commentFileId, setCommentFileId] = useState(gallery.files[0]?.id ?? '');
  const [commentBody, setCommentBody] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  useEffect(() => {
    if (!visitorEmail) return;
    let alive = true;
    Promise.all([
      picksOf({ token: gallery.token, email: visitorEmail }),
      collectionsForVisitor({ token: gallery.token, email: visitorEmail }),
    ])
      .then(([ids, foundCollections]) => {
        if (!alive) return;
        setPicks(new Set(ids));
        setCollections(foundCollections);
        setCollectingId((current) => current || foundCollections.find((collection) => !collection.submittedAt)?.id || '');
      })
      .catch(() => { /* no picks is the right fallback */ });
    void recordGalleryView({ token: gallery.token, email: visitorEmail });
    return () => { alive = false; };
  }, [visitorEmail, gallery.token]);

  useEffect(() => {
    if (!slideshow || gallery.files.length < 2) return;
    const timer = window.setInterval(() => {
      setSlideIndex((current) => (current + 1) % gallery.files.length);
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [slideshow, gallery.files.length]);

  const remember = (e: React.FormEvent) => {
    e.preventDefault();
    const value = typed.trim();
    if (!value.includes('@')) { setProblem('That does not look like an email.'); return; }
    setProblem(null);
    setEmail(value);
    try { window.localStorage.setItem(REMEMBERED, value); } catch { /* fine */ }
  };

  const toggle = (fileId: string) => {
    if (!visitorEmail) return;
    const on = !picks.has(fileId);
    // Answer the press, reconcile after. Four hundred frames on a phone cannot
    // wait on the network at every tap.
    setPicks((had) => {
      const next = new Set(had);
      if (on) next.add(fileId); else next.delete(fileId);
      return next;
    });
    setProblem(null);
    start(async () => {
      try {
        await favourite({ token: gallery.token, fileId, email: visitorEmail, on });
      } catch (err) {
        setPicks((had) => {
          const next = new Set(had);
          if (on) next.delete(fileId); else next.add(fileId);
          return next;
        });
        setProblem(err instanceof Error ? err.message : 'That pick did not save');
      }
    });
  };

  const activeCollection = collections.find((collection) => collection.id === collectingId) ?? null;
  const collectionFileIds = new Set(activeCollection?.fileIds ?? []);

  const createCollection = (event: React.FormEvent) => {
    event.preventDefault();
    if (!visitorEmail || !collectionName.trim()) return;
    setProblem(null);
    start(async () => {
      try {
        const collection = await createVisitorCollection({ token: gallery.token, email: visitorEmail, name: collectionName });
        setCollections((had) => [...had, collection]);
        setCollectingId(collection.id);
        setCollectionName('');
        setMode('collect');
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not make that collection');
      }
    });
  };

  const toggleCollected = (fileId: string) => {
    if (!visitorEmail || !activeCollection || activeCollection.submittedAt) return;
    const on = !collectionFileIds.has(fileId);
    setCollections((had) => had.map((collection) => collection.id !== activeCollection.id ? collection : {
      ...collection,
      fileIds: on ? [...collection.fileIds, fileId] : collection.fileIds.filter((id) => id !== fileId),
    }));
    setProblem(null);
    start(async () => {
      try {
        await toggleCollectionFile({
          token: gallery.token, email: visitorEmail, collectionId: activeCollection.id, fileId, on,
        });
      } catch (error) {
        setCollections((had) => had.map((collection) => collection.id !== activeCollection.id ? collection : {
          ...collection,
          fileIds: on ? collection.fileIds.filter((id) => id !== fileId) : [...collection.fileIds, fileId],
        }));
        setProblem(error instanceof Error ? error.message : 'That picture did not save');
      }
    });
  };

  const submitSelection = () => {
    if (!visitorEmail || !activeCollection || activeCollection.kind !== 'selection') return;
    setProblem(null);
    start(async () => {
      try {
        await submitGallerySelection({ token: gallery.token, email: visitorEmail, collectionId: activeCollection.id });
        setCollections((had) => had.map((collection) => collection.id === activeCollection.id
          ? { ...collection, submittedAt: new Date().toISOString() } : collection));
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not send your selection');
      }
    });
  };

  const download = (fileId: string) => {
    if (!visitorEmail) { setProblem('Your email is needed before a download can be prepared.'); return; }
    setProblem(null);
    setDownloadingFileId(fileId);
    start(async () => {
      try {
        const handoff = await prepareGalleryDownload({ token: gallery.token, email: visitorEmail, fileId });
        const link = document.createElement('a');
        link.href = handoff.url;
        link.download = handoff.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not prepare that download');
      } finally {
        setDownloadingFileId(null);
      }
    });
  };

  const comment = (event: React.FormEvent) => {
    event.preventDefault();
    if (!visitorEmail || !commentFileId || !commentBody.trim()) return;
    setProblem(null);
    start(async () => {
      try {
        await commentOnGalleryFile({
          token: gallery.token, email: visitorEmail, fileId: commentFileId, body: commentBody,
        });
        setCommentBody('');
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not save that comment');
      }
    });
  };

  const populatedSections = gallery.sections.filter((section) => section.files.length > 0);
  const allFiles = gallery.sections.length > 0
    ? gallery.sections.flatMap((section) => section.files)
    : gallery.files;

  const cover = gallery.coverFileId
    ? gallery.files.find((file) => file.id === gallery.coverFileId && (file.mimeType ?? '').startsWith('image/')) ?? null
    : null;
  const coverFrames = [cover, ...gallery.files.filter((file) => file.id !== cover?.id && (file.mimeType ?? '').startsWith('image/'))]
    .filter((file): file is NonNullable<typeof file> => !!file)
    .slice(0, GALLERY_COVER_COUNTS[gallery.design.coverStyle]);
  const activeSlide = gallery.files[slideIndex] ?? null;

  return (
    <div data-surface="client" className={`q-gallery q-gal-theme-${gallery.design.theme} q-gal-font-${gallery.design.font}`}>
      <header className={`q-gal-head-plain q-stack q-stack-xs q-gal-cover-${gallery.design.coverStyle}`}>
        {coverFrames.length > 0 && (
          <div className="q-gal-cover-set">
            {coverFrames.map((file) => (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img className="q-gal-cover-image" key={file.id} src={file.url ?? undefined} alt="" />
            ))}
          </div>
        )}
        <span className="q-gal-studio">{gallery.studioName}</span>
        <h1 className="q-gal-title">{gallery.name}</h1>
        <p className="q-gal-sub">
          {gallery.files.length === 0
            ? 'Nothing here yet.'
            : picks.size === 0
              ? `${gallery.files.length} ${gallery.files.length === 1 ? 'picture' : 'pictures'}.`
              : `${picks.size} of ${gallery.files.length} kept.`}
        </p>
      </header>

      <main className="q-gal-main q-stack q-stack-md">
        {!visitorEmail && (
          <form className="q-gal-ask" onSubmit={remember}>
            <input
              className="q-input" type="email"
              placeholder="Your email, to keep your picks"
              value={typed} onChange={(e) => setTyped(e.target.value)}
            />
            <button className="q-btn q-btn-primary" type="submit">Start</button>
          </form>
        )}

        {gallery.files.length > 0 && (hasStore || visitorEmail) && (
          <div className="q-gal-modes">
            <button
              type="button"
              className={mode === 'keep' ? 'q-btn q-btn-secondary q-btn-sm' : 'q-btn q-btn-ghost q-btn-sm'}
              onClick={() => setMode('keep')}
            >
              Keep the ones you like
            </button>
            {visitorEmail && (
              <button
                type="button"
                className={mode === 'collect' ? 'q-btn q-btn-secondary q-btn-sm' : 'q-btn q-btn-ghost q-btn-sm'}
                onClick={() => setMode('collect')}
              >
                Add to a collection
              </button>
            )}
            {hasStore && <Link className="q-btn q-btn-primary q-btn-sm" href={storePath}>Print Store</Link>}
            {/*
              * The slideshow belongs in this row, not in a second one below
              * it. Two rows of the same buttons with a band of nothing between
              * them read as a gap where something had failed to load.
              */}
            {!slideshow && (
              <button type="button" className="q-btn q-btn-ghost q-btn-sm" onClick={() => {
                setSlideIndex(0);
                setSlideshow(true);
              }}>
                Play slideshow
              </button>
            )}
          </div>
        )}

        {/* Before anyone has said who they are there is still a slideshow. */}
        {gallery.files.length > 0 && !slideshow && !(hasStore || visitorEmail) && (
          <div className="q-gal-modes">
            <button type="button" className="q-btn q-btn-ghost q-btn-sm" onClick={() => {
              setSlideIndex(0);
              setSlideshow(true);
            }}>
              Play slideshow
            </button>
          </div>
        )}

        {slideshow && activeSlide && (
          <section className="q-gal-slideshow" aria-label="Gallery slideshow">
            {(activeSlide.mimeType ?? '').startsWith('video/') ? (
              <video className="q-gal-slideshow-media" src={activeSlide.url ?? undefined} muted autoPlay playsInline loop />
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img className="q-gal-slideshow-media" src={activeSlide.url ?? undefined} alt={activeSlide.name} />
            )}
            <div className="q-gal-slideshow-bar">
              <span>{slideIndex + 1} / {gallery.files.length}</span>
              <span className="q-row q-row-sm">
                <button type="button" className="q-btn q-btn-ghost q-btn-xs"
                  onClick={() => setSlideIndex((current) => (current - 1 + gallery.files.length) % gallery.files.length)}>
                  Previous
                </button>
                <button type="button" className="q-btn q-btn-ghost q-btn-xs"
                  onClick={() => setSlideIndex((current) => (current + 1) % gallery.files.length)}>
                  Next
                </button>
                <button type="button" className="q-btn q-btn-ghost q-btn-xs" onClick={() => setSlideshow(false)}>
                  Close
                </button>
              </span>
            </div>
          </section>
        )}

        {visitorEmail && (
          <section className="q-card q-stack q-stack-xs">
            <div className="q-row q-row-between">
              <h2 className="q-section-title">Your collections</h2>
              {activeCollection && activeCollection.kind === 'selection' && !activeCollection.submittedAt && (
                <button type="button" className="q-btn q-btn-secondary q-btn-xs" disabled={working} onClick={submitSelection}>
                  Send selection
                </button>
              )}
            </div>
            {collections.length > 0 && (
              <select className="q-input q-input-sm" value={collectingId} onChange={(event) => setCollectingId(event.target.value)}>
                {collections.map((collection) => (
                  <option key={collection.id} value={collection.id}>
                    {collection.name} · {collection.fileIds.length}{collection.maxItems ? `/${collection.maxItems}` : ''}
                    {collection.submittedAt ? ' · sent' : ''}
                  </option>
                ))}
              </select>
            )}
            {activeCollection?.dueOn && <p className="q-meta">Selection due {activeCollection.dueOn}.</p>}
            <form className="q-row q-row-sm" onSubmit={createCollection}>
              <input className="q-input q-input-sm" placeholder="Name a new collection" value={collectionName}
                onChange={(event) => setCollectionName(event.target.value)} disabled={working} />
              <button className="q-btn q-btn-ghost q-btn-xs" type="submit" disabled={working || !collectionName.trim()}>
                New collection
              </button>
            </form>
          </section>
        )}

        {visitorEmail && <ClientHub token={gallery.token} email={visitorEmail} files={gallery.files} />}
        {visitorEmail && <AlbumProofs token={gallery.token} email={visitorEmail} albums={gallery.albums} files={gallery.files} />}

        {visitorEmail && gallery.files.length > 0 && (
          <form className="q-card q-stack q-stack-xs" onSubmit={comment}>
            <h2 className="q-section-title">Leave a comment</h2>
            <select className="q-input q-input-sm" value={commentFileId}
              onChange={(event) => setCommentFileId(event.target.value)} disabled={working}>
              {gallery.files.map((file) => <option key={file.id} value={file.id}>{file.name}</option>)}
            </select>
            <textarea className="q-textarea" placeholder="What would you like the studio to know?" value={commentBody}
              onChange={(event) => setCommentBody(event.target.value)} disabled={working} />
            <button className="q-btn q-btn-ghost q-btn-xs" type="submit" disabled={working || !commentBody.trim()}>
              Add comment
            </button>
          </form>
        )}

        {gallery.files.length === 0 ? (
          <p className="q-empty-lg">The studio has not put anything in here yet.</p>
        ) : (
          <div className="q-stack q-stack-lg">
            {populatedSections.map((section) => (
              <section key={section.id} className="q-stack q-stack-sm">
                {populatedSections.length > 1 && <h2 className="q-gal-section-title">{section.name}</h2>}
                <div className={`q-gal-grid q-gal-grid-${gallery.design.grid}`}>
                  {section.files.map((f) => {
              const kept = picks.has(f.id);
              const collected = collectionFileIds.has(f.id);
              return (
                <div key={f.id} className="q-gal-cell">
                  {/*
                    * Pressing the picture OPENS it. Keeping it is its own
                    * control, because a tap that sometimes views and sometimes
                    * marks is a tap nobody trusts - and looking is what a
                    * client came to do.
                    */}
                  <button
                    type="button"
                    className={(kept && mode === 'keep') || (collected && mode === 'collect')
                      ? 'q-gal-tile q-gal-tile-chosen' : 'q-gal-tile'}
                    title={f.name}
                    onClick={() => setViewing(allFiles.findIndex((x) => x.id === f.id))}
                  >
                    {f.url && (f.mimeType ?? '').startsWith('video/') ? (
                      <video className="q-gal-video" src={f.url} muted playsInline loop autoPlay preload="metadata" />
                    ) : f.url && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={f.url} alt={f.name} />
                    )}
                  </button>

                  <button
                    type="button"
                    className={(kept && mode === 'keep') || (collected && mode === 'collect')
                      ? 'q-gal-keep q-gal-keep-on' : 'q-gal-keep'}
                    disabled={mode === 'keep' ? (!visitorEmail || working)
                      : (!visitorEmail || !activeCollection || !!activeCollection.submittedAt || working)}
                    onClick={() => mode === 'keep' ? toggle(f.id) : toggleCollected(f.id)}
                  >
                    {mode === 'collect' ? (collected ? 'Added' : 'Add') : (kept ? 'Kept' : 'Keep')}
                  </button>
                </div>
              );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        {viewing !== null && (
          <Lightbox
            files={allFiles}
            index={viewing}
            kept={picks.has(allFiles[viewing]?.id ?? '')}
            canKeep={!!visitorEmail}
            canBuy={!!allFiles[viewing]?.url && storeKinds.some((kind) => storeAcceptsFile(kind, allFiles[viewing]?.mimeType ?? null))}
            canDownload={gallery.mayDownload}
            downloading={downloadingFileId === allFiles[viewing]?.id}
            onClose={() => setViewing(null)}
            onMove={setViewing}
            onToggleKeep={(id: string) => toggle(id)}
            onBuy={(id: string) => router.push(`${storePath}?photo=${encodeURIComponent(id)}`)}
            onDownload={(id: string) => download(id)}
          />
        )}

        {problem && <p className="q-meta">{problem}</p>}
      </main>
    </div>
  );
}
