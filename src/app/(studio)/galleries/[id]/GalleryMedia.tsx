'use client';

import { Film, Images, Plus, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { createClient } from '@/lib/supabase/client';
import { addGallerySection, fillGallery, moveGalleryFile, setGalleryCover, setSectionAudience, setSectionVisibility } from '@/weave/galleries/actions';
import { detachGalleryMedia, finishGalleryUpload, prepareGalleryUpload, renameGallerySection } from '@/weave/galleries/workspace';
import { GALLERY_UPLOAD_TYPES, isGalleryUploadType, type GallerySummary, type PublicGalleryFile } from '@/weave/galleries/shape';
import type { Run } from '../GalleryControls';

export function GalleryMedia({ gallery, media, working, run }: {
  gallery: GallerySummary; media: PublicGalleryFile[]; working: boolean; run: Run;
}) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [problem, setProblem] = useState('');
  const [sectionId, setSectionId] = useState(gallery.sections[0]?.id ?? '');
  const [editingSection, setEditingSection] = useState<'add' | 'rename' | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const section = gallery.sections.find((item) => item.id === sectionId) ?? gallery.sections[0];
  const sectionFiles = new Set(gallery.members.filter((member) => member.sectionId === section?.id).map((member) => member.fileId));
  const files = media.filter((file) => sectionFiles.has(file.id));
  const selected = files.find((file) => file.id === selectedId);
  const bookingId = gallery.bookingId;
  const target = { galleryId: gallery.id, bookingId };
  const busy = working || !!progress;

  function saveSection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name'));
    const edit = editingSection;
    run(async () => {
      if (edit === 'rename' && section) await renameGallerySection({ galleryId: gallery.id, sectionId: section.id, name });
      else await addGallerySection({ ...target, name });
      setEditingSection(null);
    });
  }

  async function upload(picked: FileList | null) {
    if (!section || !picked?.length || uploading.current) return;
    uploading.current = true;
    const files = Array.from(picked);
    const client = createClient();
    const failed: string[] = [];
    setProblem('');
    setProgress({ done: 0, total: files.length });
    try {
      for (const [index, file] of files.entries()) {
        try {
          if (!isGalleryUploadType(file.type)) throw new Error('Unsupported photo or video format');
          const input = { galleryId: gallery.id, sectionId: section.id, name: file.name };
          const { path, token } = await prepareGalleryUpload({ ...input, type: file.type });
          const { error } = await client.storage.from('weave-files')
            .uploadToSignedUrl(path, token, file, { contentType: file.type });
          if (error) throw error;
          await finishGalleryUpload({ ...input, path });
        } catch (error) {
          failed.push(`${file.name} · ${error instanceof Error ? error.message : 'Upload failed'}`);
        }
        setProgress({ done: index + 1, total: files.length });
      }
      if (failed.length) setProblem(failed.join('\n'));
      if (failed.length < files.length) router.refresh();
    } finally {
      uploading.current = false;
      setProgress(null);
      if (picker.current) picker.current.value = '';
    }
  }

  return (
    <div className="q-gallery-media-workspace">
      <aside className="q-gallery-inspector q-gallery-sections q-stack q-stack-sm" aria-label="Gallery sections">
        <div className="q-row q-row-between">
          <h2 className="q-section-title">Sections</h2>
          <button className="q-gallery-icon-button" type="button" aria-label="Add section" title="Add section"
            disabled={busy} onClick={() => setEditingSection('add')}><Plus size={19} aria-hidden="true" /></button>
        </div>
        <div className="q-gallery-section-list">
          {gallery.sections.map((item) => (
            <button type="button" aria-pressed={item.id === section?.id} key={item.id} disabled={busy}
              onClick={() => { setSectionId(item.id); setSelectedId(null); setEditingSection(null); }}>
              <span>{item.name}{!item.visibleToClients && <small>Hidden</small>}</span>
              <span className="q-meta-sm">{item.howMany}</span>
            </button>
          ))}
        </div>
        {editingSection && <form className="q-stack q-stack-xs" onSubmit={saveSection} key={editingSection}>
          <label className="q-auth-field">
            <span className="q-label">Section name</span>
            <input name="name" className="q-input" autoFocus required disabled={busy}
              defaultValue={editingSection === 'rename' ? section?.name : ''} />
          </label>
          <div className="q-row q-row-sm">
            <button className="q-btn q-btn-primary q-btn-xs" type="submit" disabled={busy}>
              {editingSection === 'rename' ? 'Save name' : 'Add section'}
            </button>
            <button className="q-btn q-btn-ghost q-btn-xs" type="button" onClick={() => setEditingSection(null)}>Cancel</button>
          </div>
        </form>}
        {section && <div className="q-gallery-section-tools q-stack q-stack-xs">
          <button className="q-gallery-text-button" type="button" disabled={busy} onClick={() => setEditingSection('rename')}>Rename section</button>
          <button className="q-gallery-text-button" type="button" disabled={busy} onClick={() => run(() => setSectionVisibility({
            ...target, sectionId: section.id, visible: !section.visibleToClients,
          }))}>{section.visibleToClients ? 'Hide section' : 'Show section'}</button>
          {gallery.accessMode === 'invite' && <label className="q-auth-field">
            <span className="q-label">Audience</span>
            <select className="q-input q-input-sm" disabled={busy} value={section.audienceRole ?? ''} onChange={(event) => {
              const audienceRole = (event.target.value || null) as typeof section.audienceRole;
              run(() => setSectionAudience({ ...target, sectionId: section.id, audienceRole }));
            }}>
              <option value="">All invitees</option><option value="main_client">Main client</option>
              <option value="guest">Guests</option><option value="vendor">Vendors</option>
            </select>
          </label>}
        </div>}
      </aside>

      <section className="q-gallery-media-stage q-stack q-stack-sm"
        data-dragging={dragging || undefined}
        onDragEnter={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          dragDepth.current++;
          if (!busy && section) setDragging(true);
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = busy || !section ? 'none' : 'copy';
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (!dragDepth.current) setDragging(false);
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          if (!busy) void upload(event.dataTransfer.files);
        }}>
        <div className="q-gallery-stage-toolbar">
          <div className="q-stack q-stack-xs">
            <h2 className="q-section-title">{section?.name ?? 'Media'}</h2>
            <span className="q-meta-sm">{files.length} {files.length === 1 ? 'file' : 'files'}</span>
          </div>
          <div className="q-row q-row-sm">
            {bookingId && section && <button type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={busy}
              onClick={() => run(() => fillGallery({ galleryId: gallery.id, bookingId, sectionId: section.id }))}>
              Add booking files
            </button>}
            <button className="q-btn q-btn-primary q-btn-sm" type="button" disabled={busy || !section} onClick={() => picker.current?.click()}>
              <Upload size={16} aria-hidden="true" /> Upload media
            </button>
          </div>
          <input ref={picker} type="file" multiple hidden aria-label="Choose gallery files" accept={GALLERY_UPLOAD_TYPES.join(',')}
            onChange={(event) => void upload(event.target.files)} />
        </div>
        {progress && <div className="q-gallery-upload-status" role="status">
          <progress value={progress.done} max={progress.total} aria-label="Upload progress" />
          <span>{progress.done} of {progress.total} files processed</span>
        </div>}
        {problem && <p className="q-gallery-problem q-gallery-upload-problem" role="alert">{problem}</p>}

        {files.length === 0 ? <div className="q-gallery-media-empty">
          <Images size={36} strokeWidth={1.1} aria-hidden="true" />
          <h3>No media in this section</h3>
          {section && <p>Drop photos and videos here or select Upload media.</p>}
        </div> : <div className="q-gallery-media-grid">
          {files.map((file) => <button type="button" className="q-gallery-media-tile" key={file.id}
            aria-pressed={selected?.id === file.id} onClick={() => { setSelectedId(file.id); setConfirmRemove(false); }}>
            <span className="q-gallery-photo">
              {file.mimeType?.startsWith('video/') ? <>
                <video src={file.url ?? undefined} muted preload="metadata" />
                <Film className="q-gallery-video-icon" size={18} aria-hidden="true" />
              </> : file.url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={file.url} alt="" loading="lazy" />
              )}
            </span>
            <span className="q-gallery-photo-name">{file.name}{gallery.coverFileId === file.id && <small>Cover</small>}</span>
          </button>)}
        </div>}

        {selected && <div className="q-gallery-file-inspector q-stack q-stack-xs">
          <strong>{selected.name}</strong>
          <div className="q-row q-row-sm">
            {selected.mimeType?.startsWith('image/') && <button className="q-btn q-btn-ghost q-btn-xs" type="button"
              disabled={busy || gallery.coverFileId === selected.id}
              onClick={() => run(() => setGalleryCover({ ...target, fileId: selected.id }))}>
              {gallery.coverFileId === selected.id ? 'Cover photo' : 'Set as cover'}
            </button>}
            {gallery.sections.length > 1 && <label className="q-row q-row-sm">
              <span className="q-meta-sm">Section</span>
              <select className="q-input q-input-sm" disabled={busy} value={section?.id} onChange={(event) => {
                const destination = event.target.value;
                run(async () => {
                  await moveGalleryFile({ ...target, fileId: selected.id, sectionId: destination });
                  setSectionId(destination);
                });
              }}>
                {gallery.sections.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>}
            {confirmRemove ? <div className="q-row q-row-sm">
              <button className="q-btn q-btn-ghost q-btn-xs" type="button" disabled={busy} onClick={() => run(async () => {
                await detachGalleryMedia({ galleryId: gallery.id, fileId: selected.id });
                setSelectedId(null);
                setConfirmRemove(false);
              })}>Confirm removal</button>
              <button className="q-btn q-btn-ghost q-btn-xs" type="button" onClick={() => setConfirmRemove(false)}>Cancel</button>
            </div> : <button className="q-btn q-btn-ghost q-btn-xs" type="button" disabled={busy} onClick={() => setConfirmRemove(true)}>
              Remove from gallery
            </button>}
          </div>
        </div>}
      </section>
    </div>
  );
}
