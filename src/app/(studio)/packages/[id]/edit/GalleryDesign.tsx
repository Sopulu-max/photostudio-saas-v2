import { CalendarCheck, CalendarPlus, Download, LockKeyhole, X } from 'lucide-react';
import { CoverFrames, GalleryDesignChoices, GalleryFrame, PhotoGrid, VisualChoices } from '@/components/GalleryDesignChoices';
import { type GalleryDesign } from '@/weave/galleries/shape';
import type { PackageMedia } from '@/weave/packages/media';
import type { PriceList } from '@/weave/store/shape';

const DELIVERY = [['automatic', 'Automatic'], ['manual', 'Manual']] as const;
const DOWNLOADS = [['yes', 'Allowed'], ['no', 'Not allowed']] as const;
export type PreviewView = 'gallery' | number;

export function GallerySettings({ design, automatic, mayDownload, lists, list, working, onDesign, onAutomatic, onDownload, onList }: {
  design: GalleryDesign;
  automatic: boolean;
  mayDownload: boolean;
  lists: PriceList[];
  list: string | null;
  working: boolean;
  onDesign: (value: Partial<GalleryDesign>) => void;
  onAutomatic: (value: boolean) => void;
  onDownload: (value: boolean) => void;
  onList: (value: string | null) => void;
}) {
  return (
    <fieldset className="q-gallery-settings" disabled={working} aria-label="Gallery settings">
      <VisualChoices label="Gallery on acceptance" name="gallery-delivery" options={DELIVERY}
        value={automatic ? 'automatic' : 'manual'} compact onChange={(choice) => onAutomatic(choice === 'automatic')}
        render={(choice) => choice === 'automatic' ? <CalendarCheck size={20} /> : <CalendarPlus size={20} />} />
      {automatic && (
        <>
          <GalleryDesignChoices design={design} onDesign={onDesign} />
          <VisualChoices label="Downloads" name="gallery-downloads" options={DOWNLOADS}
            value={mayDownload ? 'yes' : 'no'} compact onChange={(choice) => onDownload(choice === 'yes')}
            render={(choice) => choice === 'yes' ? <Download size={20} /> : <LockKeyhole size={20} />} />
          {lists.length > 0 && (
            <label className="q-auth-field">
              <span className="q-label">Price list</span>
              <select className="q-input q-input-sm" value={list ?? ''} onChange={(event) => onList(event.target.value || null)}>
                <option value="">Nothing for sale</option>
                {lists.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
              </select>
            </label>
          )}
        </>
      )}
    </fieldset>
  );
}

export function GalleryPreview({ design, automatic, mayDownload, priceList, studioName, name, media, view, setView, saving }: {
  design: GalleryDesign;
  automatic: boolean;
  mayDownload: boolean;
  priceList: PriceList | undefined;
  studioName: string;
  name: string;
  media: PackageMedia[];
  view: PreviewView;
  setView: (view: PreviewView) => void;
  saving: boolean;
}) {
  const images = media.filter((item) => item.kind === 'image').map((item) => item.url);
  const index = typeof view === 'number' ? view : 0;
  const lightbox = view !== 'gallery';

  return (
    <div className="q-gallery-builder-preview">
      <div className="q-o-save">
        <div className="q-builder-preview-title">
          <h2 className="q-reading">Gallery preview</h2>
          <span className="q-builder-save-status" role="status">{saving ? 'Saving…' : ''}</span>
        </div>
        {automatic && (
          <div className="q-gallery-preview-views" role="group" aria-label="Preview view">
            <button type="button" className="q-btn q-btn-ghost q-btn-sm" aria-pressed={!lightbox}
              onClick={() => setView('gallery')}>Gallery</button>
            <button type="button" className="q-btn q-btn-ghost q-btn-sm" aria-pressed={lightbox}
              onClick={() => setView(0)}>Photo view</button>
          </div>
        )}
      </div>
      {!automatic ? (
        <div className="q-gallery-manual-preview"><CalendarPlus size={28} aria-hidden="true" /> Manual gallery creation</div>
      ) : lightbox ? (
        <div className="q-gallery-photo-preview" data-surface="client" aria-label="Client photo preview">
          <div className="q-gallery-photo-bar">
            <span className="q-lb-count">Photo {index + 1}</span>
            <button type="button" className="q-lb-x" aria-label="Close photo preview" onClick={() => setView('gallery')}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <GalleryFrame index={index} source={images[index]} />
          <div className="q-gallery-photo-actions">
            {priceList && <span className="q-btn q-btn-secondary q-btn-sm">Buy</span>}
            {mayDownload && <span className="q-btn q-btn-ghost q-btn-sm"><Download size={16} aria-hidden="true" /> Download</span>}
          </div>
        </div>
      ) : (
        <div className={`q-gallery-page-preview q-gal-theme-${design.theme} q-gal-font-${design.font}`} data-surface="client">
          <CoverFrames style={design.coverStyle} images={images} />
          <header className="q-gallery-preview-title">
            <span className="q-gal-studio">{studioName}</span>
            <h3 className="q-gal-title">{name || 'Untitled package'}</h3>
          </header>
          <div className="q-gal-main">
            <div className="q-gallery-preview-caption">
              <span>Photos</span>
              {priceList && <span className="q-gallery-preview-shop">Order prints</span>}
            </div>
            <PhotoGrid grid={design.grid} images={images} onOpen={setView} />
          </div>
        </div>
      )}
    </div>
  );
}
