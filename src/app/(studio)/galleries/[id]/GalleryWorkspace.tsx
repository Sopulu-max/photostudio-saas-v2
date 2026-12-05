'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Check, Copy, Image as ImageIcon, Images, Link2, Palette, Activity } from 'lucide-react';
import { useState, useTransition } from 'react';
import { GalleryDesignChoices } from '@/components/GalleryDesignChoices';
import { setGalleryCover, setGalleryDesign, shareGallery } from '@/weave/galleries/actions';
import { renameGallery } from '@/weave/galleries/workspace';
import { GALLERY_COVER_COUNTS, type GalleryActivity, type GallerySummary, type PublicGalleryFile } from '@/weave/galleries/shape';
import type { PriceList } from '@/weave/store/shape';
import { GalleryControls, type Run } from '../GalleryControls';
import { GalleryMedia } from './GalleryMedia';

const panels = [
  { id: 'media', title: 'Media', icon: Images },
  { id: 'design', title: 'Design', icon: Palette },
  { id: 'sharing', title: 'Sharing', icon: Link2 },
  { id: 'activity', title: 'Activity', icon: Activity },
] as const;

export function GalleryWorkspace({ gallery, media, activity, lists, studioName, origin, today, initialPanel }: {
  gallery: GallerySummary; media: PublicGalleryFile[]; activity?: GalleryActivity; lists: PriceList[];
  studioName: string; origin: string; today: string; initialPanel: (typeof panels)[number]['id'];
}) {
  const [panel, setPanel] = useState(initialPanel);
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [working, start] = useTransition();
  const target = { galleryId: gallery.id, bookingId: gallery.bookingId };
  const expired = !!gallery.expiresOn && gallery.expiresOn < today;
  const status = !gallery.sharedAt ? 'Draft' : expired ? 'Expired' : 'Published';
  const path = `/g/${gallery.token}`;

  const run: Run = (fn) => {
    setProblem('');
    start(async () => {
      try { await fn(); }
      catch (error) { setProblem(error instanceof Error ? error.message : 'Could not update the gallery'); }
    });
  };

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(`${origin}/g/${token}`);
      setCopied(token);
    } catch {
      setProblem('Could not copy the gallery link');
    }
  }

  const controls = { gallery, activity, lists, origin, copied, copy, working, run, bookingId: gallery.bookingId };
  const visibleSections = gallery.sections.filter((section) => section.visibleToClients && !section.audienceRole);
  const sectionByFile = new Map(gallery.members.map((member) => [member.fileId, member.sectionId]));
  const previewSections = visibleSections.map((section) => ({
    ...section, files: media.filter((file) => sectionByFile.get(file.id) === section.id),
  })).filter((section) => section.files.length > 0);

  return (
    <div className="q-page q-page-wide q-studio-gallery">
      <Link className="q-gallery-back q-plain-link" href="/galleries"><ArrowLeft size={15} aria-hidden="true" /> Galleries</Link>
      <header className="q-page-header q-studio-gallery-heading">
        <div className="q-stack q-stack-xs">
          <div className="q-row q-row-sm">
            <h1 className="q-page-title">{gallery.name}</h1>
            <span className="q-gallery-status" data-state={status}>{status}</span>
          </div>
          <div className="q-row q-row-sm q-meta-sm">
            <span>{gallery.howMany} {gallery.howMany === 1 ? 'file' : 'files'}</span>
            {gallery.bookingId && <Link href={`/bookings/${gallery.bookingId}`}>Booking</Link>}
            <button className="q-gallery-text-button" type="button" onClick={() => setEditingName(!editingName)} disabled={working}>Rename</button>
          </div>
        </div>
        <div className="q-row q-row-sm">
          {gallery.sharedAt && !expired && (
            <a href={path} target="_blank" rel="noreferrer" className="q-btn q-btn-ghost">
              Open gallery <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          )}
          <button className={`q-btn ${gallery.sharedAt ? 'q-btn-ghost' : 'q-btn-primary'}`} type="button"
            disabled={working} onClick={() => run(() => shareGallery({ ...target, shared: !gallery.sharedAt }))}>
            {gallery.sharedAt ? 'Unpublish' : 'Publish gallery'}
          </button>
        </div>
      </header>

      {editingName && <form className="q-gallery-rename q-row q-row-sm" onSubmit={(event) => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get('name'));
        run(async () => { await renameGallery({ galleryId: gallery.id, name }); setEditingName(false); });
      }}>
        <label className="q-auth-field">
          <span className="q-label">Gallery name</span>
          <input name="name" className="q-input" defaultValue={gallery.name} required autoFocus disabled={working} />
        </label>
        <button className="q-btn q-btn-primary q-btn-sm" type="submit" disabled={working}>Save name</button>
        <button className="q-btn q-btn-ghost q-btn-sm" type="button" onClick={() => setEditingName(false)} disabled={working}>Cancel</button>
      </form>}

      <nav className="q-gallery-nav" aria-label="Gallery workspace">
        {panels.map(({ id, title, icon: Icon }) => (
          <button type="button" key={id} aria-pressed={panel === id} onClick={() => setPanel(id)}>
            <Icon size={16} aria-hidden="true" /> {title}
          </button>
        ))}
        <span className="q-gallery-work-status" role="status">{working ? 'Saving…' : ''}</span>
      </nav>
      {problem && <p className="q-gallery-problem" role="alert">{problem}</p>}

      <div hidden={panel !== 'media'}>
        <GalleryMedia gallery={gallery} media={media} working={working} run={run} />
      </div>

      {panel === 'design' && <div className="q-gallery-workspace-split">
        <div className="q-gallery-inspector q-stack q-stack-md">
          <h2 className="q-section-title">Gallery design</h2>
          <fieldset className="q-gallery-design-fields q-stack q-stack-md" disabled={working}>
            <GalleryDesignChoices design={gallery.design}
              onDesign={(patch) => run(() => setGalleryDesign({ ...target, design: { ...gallery.design, ...patch } }))} />
            <label className="q-auth-field">
              <span className="q-label">Cover photo</span>
              <select className="q-input q-input-sm" value={gallery.coverFileId ?? ''} onChange={(event) => {
                const fileId = event.target.value || null;
                run(() => setGalleryCover({ ...target, fileId }));
              }}>
                <option value="">First visible photo</option>
                {media.filter((file) => file.mimeType?.startsWith('image/')).map((file) => (
                  <option key={file.id} value={file.id}>{file.name}</option>
                ))}
              </select>
            </label>
          </fieldset>
        </div>
        <section className="q-gallery-design-preview">
          <h2 className="q-section-title">Client preview</h2>
          <GalleryPreview gallery={gallery} studioName={studioName} sections={previewSections} />
        </section>
      </div>}

      {panel === 'sharing' && <div className="q-gallery-management q-stack q-stack-md">
        <section className="q-gallery-settings-block q-stack q-stack-sm">
          <h2 className="q-section-title">Gallery link</h2>
          <div className="q-gallery-link-row">
            <input className="q-input" readOnly aria-label="Gallery link" value={`${origin}${path}`} onFocus={(event) => event.currentTarget.select()} />
            <button type="button" className="q-btn q-btn-ghost" disabled={!gallery.sharedAt || expired} onClick={() => void copy(gallery.token)}>
              {copied === gallery.token ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied === gallery.token ? 'Copied' : 'Copy link'}
            </button>
          </div>
          {!gallery.sharedAt && <p className="q-meta-sm">The link becomes available when the gallery is published.</p>}
          {expired && <p className="q-meta-sm">Access expired {gallery.expiresOn}.</p>}
        </section>
        <section className="q-gallery-settings-block q-stack q-stack-sm">
          <h2 className="q-section-title">Access and delivery</h2>
          <GalleryControls {...controls} panel="sharing" />
        </section>
      </div>}

      {panel === 'activity' && <section className="q-gallery-management q-gallery-settings-block q-stack q-stack-sm">
        <h2 className="q-section-title">Activity and client work</h2>
        <GalleryControls {...controls} panel="activity" />
      </section>}
    </div>
  );
}

function GalleryPreview({ gallery, studioName, sections }: {
  gallery: GallerySummary; studioName: string;
  sections: { id: string; name: string; files: PublicGalleryFile[] }[];
}) {
  const { design } = gallery;
  const pictures = sections.flatMap((section) => section.files).filter((file) => file.url && file.mimeType?.startsWith('image/'));
  const selected = pictures.findIndex((file) => file.id === gallery.coverFileId);
  if (selected > 0) pictures.unshift(...pictures.splice(selected, 1));
  const cover = pictures.slice(0, GALLERY_COVER_COUNTS[design.coverStyle]);
  return (
    <div data-surface="client" className={`q-gallery q-gallery-preview-surface q-gal-theme-${design.theme} q-gal-font-${design.font}`}>
      <header className={`q-gal-head-plain q-stack q-stack-xs q-gal-cover-${design.coverStyle}`}>
        {cover.length > 0 ? <div className="q-gal-cover-set">
          {cover.map((file) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="q-gal-cover-image" key={file.id} src={file.url ?? undefined} alt="" />
          ))}
        </div> : <div className="q-gallery-preview-empty"><ImageIcon size={30} strokeWidth={1.2} aria-hidden="true" /></div>}
        <span className="q-gal-studio">{studioName}</span>
        <h3 className="q-gal-title">{gallery.name}</h3>
      </header>
      {sections.length > 0 ? (
        <div className="q-gal-main q-stack q-stack-md">
          {sections.map((section) => (
            <section key={section.id} className="q-stack q-stack-xs">
              {sections.length > 1 && <h4 className="q-gal-section-title">{section.name}</h4>}
              <div className={`q-gal-grid q-gal-grid-${design.grid}`}>
                {section.files.map((file) => <div className="q-gal-cell" key={file.id}>
                  <div className="q-gal-tile">
                    {file.mimeType?.startsWith('video/') ? <video src={file.url ?? undefined} muted preload="metadata" /> : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={file.url ?? undefined} alt={file.name} loading="lazy" />
                    )}
                  </div>
                </div>)}
              </div>
            </section>
          ))}
        </div>
      ) : <p className="q-gallery-preview-caption">No public media</p>}
    </div>
  );
}
