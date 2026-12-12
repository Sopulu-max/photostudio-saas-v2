'use client';
/* The selected customer photo is a local blob preview before upload completes. */
/* eslint-disable @next/next/no-img-element */

import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, ImagePlus, Minus, Plus } from 'lucide-react';
import { useMemo, useState, useTransition, type ChangeEvent, type FormEvent } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  finishPublicPrintUpload, placePublicStoreOrder, preparePublicPrintUpload,
} from '@/weave/store/actions';
import { money, orderTotal, saleOptions, salePrice, saySize, type BasketLine, type PriceList, type Product, type ProductVariant } from '@/weave/store/shape';

type PublicStore = { studioId: string; studioName: string; slug: string; list: PriceList | null };
type UploadedImage = { id: string; name: string; url: string };
const EMPTY_PRODUCTS: Product[] = [];

export function IndependentPrintStore({ studioName, slug, list, demo = false }: PublicStore & { demo?: boolean }) {
  const products = list?.products ?? EMPTY_PRODUCTS;
  const [image, setImage] = useState<UploadedImage | null>(null);
  const previewImage: UploadedImage | null = demo
    ? { id: 'demo-image', name: 'Sample artwork', url: '/print-store-demo-art.svg' }
    : image;
  const [variantByProduct, setVariantByProduct] = useState<Record<string, string>>({});
  const [basket, setBasket] = useState<BasketLine[]>([]);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [working, start] = useTransition();

  const lines = useMemo(() => basket.flatMap((line) => {
    const product = products.find((item) => item.id === line.productId);
    const variant = product?.variants.find((item) => item.id === line.variantId) ?? null;
    if (!product || !variant && line.variantId) return [];
    return [{ line, product, variant }];
  }), [basket, products]);
  const currency = lines[0]?.product.currency;

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    if (demo) return;
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    setProblem('');
    setMessage('Uploading image…');
    setImage(null);
    start(async () => {
      try {
        if (!file.type.startsWith('image/') || file.size > 100 * 1024 * 1024) {
          throw new Error('Choose an image under 100 MB.');
        }
        const target = await preparePublicPrintUpload({ slug, name: file.name });
        const { error } = await createClient().storage.from('weave-files').uploadToSignedUrl(target.path, target.token, file);
        if (error) throw new Error('Could not upload the image. Try again.');
        const saved = await finishPublicPrintUpload({ slug, path: target.path, name: file.name });
        setImage({ ...saved, url: URL.createObjectURL(file) });
        setBasket((current) => current.map((line) => ({ ...line, fileId: saved.id })));
        setMessage('Image ready');
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not upload the image.');
        setMessage('');
      }
    });
    event.currentTarget.value = '';
  }

  function add(product: Product, option: ProductVariant | null) {
    if (!previewImage) { setProblem('Choose an image for the print first.'); return; }
    const variantId = option?.id ?? null;
    const key = `${product.id}:${variantId ?? ''}:${previewImage.id}`;
    setBasket((current) => current.some((item) => `${item.productId}:${item.variantId ?? ''}:${item.fileId ?? ''}` === key)
      ? current.map((item) => `${item.productId}:${item.variantId ?? ''}:${item.fileId ?? ''}` === key
        ? { ...item, quantity: item.quantity + 1 } : item)
      : [...current, { productId: product.id, variantId, fileId: previewImage.id, quantity: 1 }]);
    setMessage(`${product.name} added`);
    setSubmitted(false);
    setProblem('');
  }

  function change(line: BasketLine, amount: number) {
    const key = `${line.productId}:${line.variantId ?? ''}:${line.fileId ?? ''}`;
    setBasket((current) => current.map((item) => `${item.productId}:${item.variantId ?? ''}:${item.fileId ?? ''}` === key
      ? { ...item, quantity: item.quantity + amount } : item).filter((item) => item.quantity > 0));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (demo) return;
    const form = new FormData(event.currentTarget);
    setProblem('');
    start(async () => {
      try {
        await placePublicStoreOrder({
          slug, lines: basket,
          name: String(form.get('name') ?? ''), email: String(form.get('email') ?? ''),
          shipTo: String(form.get('shipTo') ?? ''), note: String(form.get('note') ?? ''),
        });
        setBasket([]);
        setSubmitted(true);
        setMessage('');
        document.getElementById('print-order')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not place the order.');
      }
    });
  }

  return <div className="q-print-store q-print-store-public">
    <header className="q-print-masthead">
      <Link className="q-print-link" href={`/s/${slug}`}><ArrowLeft aria-hidden="true" /> {studioName}</Link>
      <span className="q-print-studio">{studioName}</span>
      {products.length > 0 && <a className="q-print-link" href="#print-order">Order {lines.reduce((n, row) => n + row.line.quantity, 0) || ''}</a>}
    </header>
    <main className="q-print-main q-public-print-main">
      <header className="q-print-heading">
        <p className="q-public-print-kicker">Prints from {studioName}</p>
        <h1>Print Store</h1>
        <p>{demo ? 'Preview framed print sizes and an order summary. Sample products only; ordering is disabled.' : 'Choose a print, upload a photograph, and place an order directly with the studio.'}</p>
      </header>

      {demo && <p className="q-public-demo-banner">Demo preview · sample products and prices · orders disabled</p>}

      {products.length > 0 && <section className="q-public-print-upload" aria-labelledby="print-image-heading">
        <div>
          <p className="q-label">{demo ? 'Sample artwork' : 'Photograph'}</p>
          <h2 id="print-image-heading">{demo ? 'A graphic in the frame' : 'Choose the image to print'}</h2>
          <p className="q-meta">{demo ? 'Original vector artwork, used to show the framed print at two sizes.' : 'Upload a high-resolution image. The studio will confirm payment and production.'}</p>
        </div>
        {!demo && <label className="q-btn q-btn-secondary q-btn-sm q-public-print-pick">
          <ImagePlus aria-hidden="true" /> {image ? 'Replace image' : 'Upload image'}
          <input className="q-sr-file" type="file" accept="image/*" onChange={upload} disabled={working} />
        </label>}
        {message && <p className="q-public-print-status" role="status">{message}</p>}
      </section>}

      {products.length ? <section className="q-public-print-catalogue" aria-label="Print catalogue">
        {products.map((product) => {
          const options = saleOptions(product);
          const selected = options.find((option) => option?.id === variantByProduct[product.id]) ?? options[0] ?? null;
          return <article className="q-public-print-item" key={product.id}>
            <div className={`q-public-print-object q-public-print-${product.shownAs ?? 'print'}`} data-demo-scale={demo ? (product.size?.widthMm && product.size.widthMm < 250 ? 'small' : 'large') : undefined}>
              <div className="q-public-print-face">{previewImage ? <img src={previewImage.url} alt="Print preview" /> : <span>Image preview</span>}</div>
            </div>
            <div className="q-public-print-item-info">
              <div><h2>{product.name}</h2>{product.size && <p>{saySize(product.size)}</p>}</div>
              <strong>{money(salePrice(product, selected), product.currency)}</strong>
            </div>
            {options.length > 1 && <label className="q-public-print-option-label">Size or finish
              <select value={selected?.id ?? ''} onChange={(event) => setVariantByProduct((current) => ({ ...current, [product.id]: event.target.value }))}>
                {options.map((option) => option && <option key={option.id} value={option.id}>{option.name}{option.size ? ` · ${saySize(option.size)}` : ''} · ${money(salePrice(product, option), product.currency)}</option>)}
              </select>
            </label>}
            <button type="button" className="q-public-print-add" onClick={() => add(product, selected)} disabled={working}>
              {demo ? 'Add to preview' : 'Add print'} <Plus aria-hidden="true" />
            </button>
          </article>;
        })}
      </section> : <p className="q-public-print-empty">No prints listed.</p>}

      {products.length > 0 && <section className="q-print-order" id="print-order" aria-labelledby="public-print-order-heading">
        <h2 id="public-print-order-heading">Order</h2>
        {submitted ? <p className="q-print-confirmed" role="status"><Check aria-hidden="true" /> Order received. The studio will contact you about payment and delivery.</p>
          : !lines.length ? <p>No items in the order.</p> : <div className="q-print-checkout">
            <div>
              <ul className="q-print-lines">
                {lines.map(({ line, product, variant }) => <li className="q-print-line" key={`${line.productId}:${line.variantId ?? ''}:${line.fileId ?? ''}`}>
                  <span className="q-print-line-media">{previewImage && <img src={previewImage.url} alt="" />}</span>
                  <div><strong>{product.name}</strong><small>{variant?.name ?? previewImage?.name}</small>
                    <div className="q-print-quantity">
                      <button type="button" aria-label={`Remove one ${product.name}`} onClick={() => change(line, -1)}><Minus aria-hidden="true" /></button>
                      <span>{line.quantity}</span>
                      <button type="button" aria-label={`Add one ${product.name}`} onClick={() => change(line, 1)}><Plus aria-hidden="true" /></button>
                    </div>
                  </div>
                  <strong>{money(salePrice(product, variant) * line.quantity, product.currency)}</strong>
                </li>)}
              </ul>
              {currency && <p className="q-print-total"><span>Total</span><strong>{money(orderTotal(lines.map(({ line, product, variant }) => ({ unitPrice: salePrice(product, variant), quantity: line.quantity }))), currency)}</strong></p>}
            </div>
            <form className="q-print-form" onSubmit={submit}>
              <label>Name<input name="name" autoComplete="name" required disabled={working || demo} /></label>
              <label>Email<input name="email" type="email" autoComplete="email" required disabled={working || demo} /></label>
              <label>Delivery address<textarea name="shipTo" autoComplete="street-address" required disabled={working || demo} /></label>
              <label>Order notes <span>(optional)</span><textarea name="note" disabled={working || demo} /></label>
              <p>Payment is arranged with the studio after the order is received.</p>
              {problem && <p className="q-print-error" role="alert">{problem}</p>}
              {demo && <p className="q-print-error">This is a visual demo. No order will be sent.</p>}
              <button className="q-print-primary" type="submit" disabled={working || demo}>{demo ? 'Demo only' : working ? 'Placing order…' : 'Place order'} <ArrowRight aria-hidden="true" /></button>
            </form>
          </div>}
      </section>}
    </main>
  </div>;
}
