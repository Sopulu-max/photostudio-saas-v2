'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, Image as ImageIcon, Minus, Plus, ShoppingBag } from 'lucide-react';
import { useState, useTransition, type FormEvent } from 'react';
import { RoomView } from '@/components/RoomView';
import type { PublicGallery, PublicGalleryFile } from '@/weave/galleries/shape';
import { placeOrder } from '@/weave/store/actions';
import {
  money, orderTotal, saleOptions, salePrice, saySize, sizeOf, storeAcceptsFile,
  type BasketLine, type Product, type RoomScene,
} from '@/weave/store/shape';

const productTypes = [
  { key: 'print', name: 'Prints', singular: 'Print' },
  { key: 'framed', name: 'Framed prints', singular: 'Framed print' },
  { key: 'canvas', name: 'Canvas', singular: 'Canvas' },
  { key: 'digital', name: 'Digital files', singular: 'Digital file' },
  { key: 'other', name: 'Other products', singular: 'Physical item' },
] as const;

const productType = (product: Product) => product.kind === 'digital' ? 'digital' : product.shownAs ?? 'other';
const lineKey = (line: BasketLine) => `${line.productId}:${line.variantId ?? ''}:${line.fileId ?? ''}`;

export function PrintStore({ gallery, files, products, scenes, initialFileId }: {
  gallery: Pick<PublicGallery, 'token' | 'studioName' | 'name' | 'design' | 'coverFileId'>;
  files: PublicGalleryFile[];
  products: Product[];
  scenes: RoomScene[];
  initialFileId?: string;
}) {
  const [fileId, setFileId] = useState(initialFileId ?? gallery.coverFileId);
  const [productId, setProductId] = useState<string | null>(null);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [inRoom, setInRoom] = useState(false);
  const [basket, setBasket] = useState<BasketLine[]>([]);
  const [added, setAdded] = useState('');
  const [problem, setProblem] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [pending, start] = useTransition();

  const selected = files.find((file) => file.id === fileId)
    ?? files.find((file) => products.some((item) => storeAcceptsFile(item.kind, file.mimeType))) ?? files[0];
  const matchingProducts = selected ? products.filter((item) => storeAcceptsFile(item.kind, selected.mimeType)) : [];
  const product = matchingProducts.find((item) => item.id === productId) ?? matchingProducts[0];
  const options = product ? saleOptions(product) : [];
  const variant = options.find((item) => item?.id === variantId) ?? options[0] ?? null;
  const size = product?.shownAs && product.kind === 'physical' ? sizeOf(product, variant) : null;
  const showRoom = Boolean(size && scenes.some((scene) => scene.url && scene.hangs));
  const galleryPath = `/g/${gallery.token}`;

  const lines = basket.flatMap((line) => {
    const item = products.find((entry) => entry.id === line.productId);
    const file = files.find((entry) => entry.id === line.fileId);
    const option = item?.variants.find((entry) => entry.id === line.variantId) ?? null;
    if (!item || !file || (line.variantId && !option)) return [];
    return [{ line, file, item, option, unitPrice: salePrice(item, option), quantity: line.quantity }];
  });
  const currency = lines[0]?.item.currency;
  const pieces = lines.reduce((total, line) => total + line.quantity, 0);

  function changeLine(key: string, delta: number) {
    setBasket((current) => current.map((line) => lineKey(line) === key
      ? { ...line, quantity: line.quantity + delta } : line).filter((line) => line.quantity > 0));
    setProblem('');
  }

  function addSelection() {
    if (!product || !selected || pending) return;
    if (currency && currency !== product.currency) {
      setProblem('Place a separate order for products in a different currency.');
      return;
    }
    const line: BasketLine = { productId: product.id, variantId: variant?.id ?? null, fileId: selected.id, quantity: 1 };
    const key = lineKey(line);
    setBasket((current) => current.some((item) => lineKey(item) === key)
      ? current.map((item) => lineKey(item) === key ? { ...item, quantity: item.quantity + 1 } : item)
      : [...current, line]);
    setAdded(`${product.name} added`);
    setSubmitted(false);
    setProblem('');
  }

  function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setProblem('');
    start(async () => {
      try {
        await placeOrder({
          token: gallery.token, lines: lines.map(({ line }) => line),
          email: String(form.get('email') ?? ''), name: String(form.get('name') ?? ''),
          shipTo: String(form.get('shipTo') ?? ''), note: String(form.get('note') ?? ''),
        });
        setBasket([]);
        setAdded('');
        setSubmitted(true);
        document.getElementById('print-order')?.scrollIntoView({ block: 'start' });
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not place the order.');
      }
    });
  }

  return (
    <div className={`q-print-store q-gal-theme-${gallery.design.theme} q-gal-font-${gallery.design.font}`}>
      <header className="q-print-masthead">
        <Link className="q-print-link" href={galleryPath}><ArrowLeft aria-hidden="true" /> Gallery</Link>
        <span className="q-print-studio">{gallery.studioName}</span>
        <a className="q-print-link" href="#print-order"><ShoppingBag aria-hidden="true" /> Order {pieces > 0 && `(${pieces})`}</a>
      </header>
      <main className="q-print-main">
        <header className="q-print-heading">
          <h1>Print Store</h1>
          <p>{gallery.name}</p>
        </header>

        {selected && product ? (
          <div className="q-print-layout">
            <section className="q-print-visual" aria-label="Product preview">
              <div className="q-print-stage">
                {showRoom && inRoom && size ? (
                  <RoomView photoUrl={selected.url} scenes={scenes} currency={product.currency}
                    products={[{ ...product, variants: variant ? [variant] : [] }]} previewOnly />
                ) : (
                  <div className="q-print-object" data-material={productType(product)}>
                    <div className="q-print-face" data-sized={Boolean(size)}>
                      {size && <canvas aria-hidden="true" width={size.widthMm} height={size.heightMm} />}
                      <PrintMedia file={selected} />
                    </div>
                  </div>
                )}
              </div>
              <div className="q-print-caption">
                <p>{selected.name}</p>
                {showRoom && <div className="q-print-preview-switch" role="group" aria-label="Preview view">
                  <button type="button" aria-pressed={!inRoom} onClick={() => setInRoom(false)}>Product</button>
                  <button type="button" aria-pressed={inRoom} onClick={() => setInRoom(true)}>In a room</button>
                </div>}
              </div>
              {files.length > 1 && (
                <div className="q-print-photos" role="group" aria-label="Gallery photos">
                  {files.map((file) => (
                    <button type="button" key={file.id} aria-label={file.name} aria-pressed={file.id === selected.id}
                      onClick={() => {
                        setFileId(file.id);
                        setAdded('');
                        setProblem('');
                      }}>
                      <PrintMedia file={file} thumbnail />
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="q-print-config" aria-label="Product options">
              <div className="q-print-product-head">
                <p>{productTypes.find((type) => type.key === productType(product))?.singular}</p>
                <h2>{product.name}</h2>
                <strong>{money(salePrice(product, variant), product.currency)}</strong>
              </div>
              <div className="q-print-categories" role="group" aria-label="Product categories">
                {productTypes.map((type) => {
                  const available = matchingProducts.find((item) => productType(item) === type.key);
                  return available && <button key={type.key} type="button" aria-pressed={productType(product) === type.key}
                    onClick={() => { setProductId(available.id); setVariantId(null); }}>{type.name}</button>;
                })}
              </div>
              <div className="q-print-products" role="group" aria-label="Products">
                {matchingProducts.filter((item) => productType(item) === productType(product)).map((item) => (
                  <button type="button" className="q-print-option" key={item.id} aria-pressed={item.id === product.id}
                    onClick={() => { setProductId(item.id); setVariantId(null); }}>
                    <span>{item.name}{item.size && <small>{saySize(item.size)}</small>}</span>
                    {item.id === product.id && <Check aria-hidden="true" />}
                  </button>
                ))}
              </div>
              {product.variants.length > 0 && (
                <div className="q-print-products" role="group" aria-label="Options">
                  {options.map((option) => option && (
                    <button type="button" className="q-print-option" key={option.id} aria-pressed={variant?.id === option.id}
                      onClick={() => { setVariantId(option.id); setAdded(''); }}>
                      <span>{option.name}{option.size && <small>{saySize(option.size)}</small>}</span>
                      <span>{money(salePrice(product, option), product.currency)}</span>
                    </button>
                  ))}
                </div>
              )}
              <button type="button" className="q-print-primary" onClick={addSelection} disabled={pending}>
                Add to order <ArrowRight aria-hidden="true" />
              </button>
              <p className="q-print-feedback" role="status">{added}</p>
              {problem && currency && currency !== product.currency && <p className="q-print-error" role="alert">{problem}</p>}
            </section>
          </div>
        ) : (
          <section className="q-print-empty">
            <ImageIcon aria-hidden="true" />
            <p>{files.length ? 'No products available for the selected file.' : 'No photos available to order.'}</p>
            {selected && files.length > 1 && <div className="q-print-photos" role="group" aria-label="Gallery photos">
              {files.map((file) => <button type="button" key={file.id} aria-label={file.name}
                aria-pressed={file.id === selected.id} onClick={() => setFileId(file.id)}><PrintMedia file={file} thumbnail /></button>)}
            </div>}
          </section>
        )}

        <section id="print-order" className="q-print-order" aria-labelledby="print-order-heading">
          <h2 id="print-order-heading">Order</h2>
          {submitted ? <p className="q-print-confirmed" role="status"><Check aria-hidden="true" /> Order received. Payment is arranged with the studio.</p>
            : !lines.length ? <p>No items in the order.</p>
              : <div className="q-print-checkout">
                <div>
                  <ul className="q-print-lines">
                    {lines.map(({ line, item, option, file, unitPrice }) => {
                      const key = lineKey(line);
                      return <li key={key} className="q-print-line">
                        <span className="q-print-line-media"><PrintMedia file={file} thumbnail /></span>
                        <div><strong>{item.name}</strong><small>{option && `${option.name} · `}{file.name}</small>
                          <div className="q-print-quantity">
                            <button type="button" aria-label={`Remove one ${item.name}`} onClick={() => changeLine(key, -1)} disabled={pending}><Minus aria-hidden="true" /></button>
                            <span>{line.quantity}</span>
                            <button type="button" aria-label={`Add one ${item.name}`} onClick={() => changeLine(key, 1)} disabled={pending}><Plus aria-hidden="true" /></button>
                          </div>
                        </div>
                        <strong>{money(unitPrice * line.quantity, item.currency)}</strong>
                      </li>;
                    })}
                  </ul>
                  {currency && <p className="q-print-total"><span>Total</span><strong>{money(orderTotal(lines), currency)}</strong></p>}
                </div>
                <form className="q-print-form" onSubmit={submitOrder}>
                  <label>Name<input type="text" name="name" autoComplete="name" required disabled={pending} /></label>
                  <label>Email<input type="email" name="email" autoComplete="email" required disabled={pending} /></label>
                  {lines.some(({ item }) => item.kind === 'physical') && (
                    <label>Delivery address<textarea name="shipTo" autoComplete="street-address" required disabled={pending} /></label>
                  )}
                  <label>Order notes <span>(optional)</span><textarea name="note" disabled={pending} /></label>
                  <p>Payment is arranged with the studio.</p>
                  {problem && <p className="q-print-error" role="alert">{problem}</p>}
                  <button className="q-print-primary" type="submit" disabled={pending}>{pending ? 'Placing order…' : 'Place order'} <ArrowRight aria-hidden="true" /></button>
                </form>
              </div>}
        </section>
      </main>
    </div>
  );
}

function PrintMedia({ file, thumbnail = false }: { file: PublicGalleryFile; thumbnail?: boolean }) {
  if (file.mimeType?.startsWith('video/')) {
    return <video src={file.url ?? undefined} controls={!thumbnail} muted={thumbnail} playsInline preload="metadata" aria-label={thumbnail ? undefined : file.name} />;
  }
  /* eslint-disable-next-line @next/next/no-img-element */
  return <img src={file.url ?? undefined} alt={thumbnail ? '' : file.name} loading={thumbnail ? 'lazy' : 'eager'} />;
}
