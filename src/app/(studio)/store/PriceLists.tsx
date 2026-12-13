'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import {
  addPriceList, addProduct, addProductVariant, removeProduct, removeProductVariant, setPublicPriceList,
} from '@/weave/store/actions';
import { Reveal } from '@/components/Reveal';
import { setProductClassification } from '@/weave/domains/actions';
import { sayDomainNames, type BusinessDomain } from '@/weave/domains/shape';
import { categoryLabel, type Deliverable } from '@/weave/deliverables/shape';
import { money, saySize, type PriceList } from '@/weave/store/shape';

/**
 * Price lists, and what is on them.
 *
 * The page reads as a price list — a name, a rule, a figure — and every form
 * that makes or changes one waits behind a line until it is wanted.
 */
export function PriceLists({ lists, catalogue, domainsList, productDomainIds }: {
  lists: PriceList[];
  catalogue: Deliverable[];
  domainsList: BusinessDomain[];
  productDomainIds: Record<string, string[]>;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [working, start] = useTransition();

  const run = (fn: () => Promise<unknown>) => {
    setProblem(null);
    start(async () => {
      try { await fn(); } catch (err) {
        setProblem(err instanceof Error ? err.message : 'That did not work');
      }
    });
  };

  const domainNameById = new Map(domainsList.map((d) => [d.id, d.name]));
  const namesOf = (productId: string): string[] =>
    (productDomainIds[productId] ?? []).flatMap((id) => {
      const name = domainNameById.get(id);
      return name ? [name] : [];
    });

  return (
    <div className="q-stack q-stack-lg">
      {lists.map((list) => (
        <section key={list.id} className="q-stack q-stack-sm">
          <header className="q-public-list-head">
            <h2 className="q-list-name">{list.name}</h2>
            {list.isDefault ? <div className="q-row q-row-sm"><span className="q-meta">Public store catalogue</span>
              <button type="button" className="q-btn q-btn-ghost q-btn-xs" disabled={working}
                onClick={() => run(() => setPublicPriceList({ priceListId: null }))}>Remove from public store</button>
            </div> : (
              <button type="button" className="q-btn q-btn-secondary q-btn-xs" disabled={working}
                onClick={() => run(() => setPublicPriceList({ priceListId: list.id }))}>
                Make public store catalogue
              </button>
            )}
          </header>

          {list.products.length === 0 ? (
            <p className="q-empty">No products on this list.</p>
          ) : (
            <div className="q-sheet">
              {list.products.map((p) => (
                <div key={p.id} className="q-ware">
                  <div className="q-ware-head">
                    {p.deliverableId ? (
                      <Link className="q-ware-name q-product-source" href={`/deliverables/${p.deliverableId}`}>{p.name}</Link>
                    ) : <span className="q-ware-name">{p.name}</span>}
                    <span className="q-ware-rule" aria-hidden="true" />
                    <span className="q-num q-ware-price">{money(p.price, p.currency)}</span>
                    <button
                      type="button" className="q-ware-drop" disabled={working}
                      onClick={() => run(() => removeProduct({ productId: p.id }))}
                      aria-label={`Remove ${p.name}`}
                    >
                      Remove
                    </button>
                  </div>

                  <span className="q-ware-kind">
                    {p.kind === 'digital' ? 'Digital file' : 'Physical item'}
                    {p.size && ` · ${saySize(p.size)}`}
                  </span>
                  {namesOf(p.id).length > 0 && (
                    <span className="q-ware-kind">{sayDomainNames(namesOf(p.id))}</span>
                  )}

                  {domainsList.length > 0 && (
                    <Reveal says="Domains">
                      {(done) => (
                        <form
                          className="q-stack q-stack-xs"
                          onSubmit={(event) => {
                            event.preventDefault();
                            const form = new FormData(event.currentTarget);
                            run(async () => {
                              await setProductClassification({
                                productId: p.id,
                                domainIds: form.getAll('domains').map(String),
                              });
                              done();
                            });
                          }}
                        >
                          <span className="q-row q-row-sm" role="group" aria-label={`Business domains for ${p.name}`}>
                            {domainsList.map((domain) => (
                              <label key={domain.id} className="q-meta">
                                <input
                                  type="checkbox" name="domains" value={domain.id} disabled={working}
                                  defaultChecked={(productDomainIds[p.id] ?? []).includes(domain.id)}
                                />{' '}
                                {domain.name}
                                {domain.status === 'inactive' ? ' (Inactive)' : ''}
                              </label>
                            ))}
                          </span>
                          <button className="q-btn q-btn-ghost q-btn-xs" type="submit" disabled={working}>
                            Save domains
                          </button>
                        </form>
                      )}
                    </Reveal>
                  )}

                  {p.variants.map((variant) => (
                    <div className="q-ware-head q-ware-option" key={variant.id}>
                      <span className="q-ware-name">{variant.name}</span>
                      {variant.size && <span className="q-ware-kind">{saySize(variant.size)}</span>}
                      <span className="q-ware-rule" aria-hidden="true" />
                      <span className="q-num q-ware-price">
                        {money(p.price + variant.priceDelta, p.currency)}
                      </span>
                      <button
                        type="button" className="q-ware-drop" disabled={working}
                        onClick={() => run(() => removeProductVariant({ variantId: variant.id }))}
                        aria-label={`Remove ${variant.name}`}
                      >
                        Remove
                      </button>
                    </div>
                  ))}

                  <Reveal says="Add option">
                    {(done) => (
                      <form
                        className="q-stack q-stack-xs"
                        onSubmit={(event) => {
                          event.preventDefault();
                          const form = new FormData(event.currentTarget);
                          const name = String(form.get('name') ?? '').trim();
                          const delta = Number(form.get('delta'));
                          const widthMm = Number(form.get('widthMm'));
                          const heightMm = Number(form.get('heightMm'));
                          if (!name) { setProblem('Enter an option name.'); return; }
                          if (!Number.isFinite(delta) || p.price + Math.round(delta * 100) < 0) {
                            setProblem('That option would make the price invalid.'); return;
                          }
                          if (Boolean(widthMm) !== Boolean(heightMm)) { setProblem('Enter both dimensions.'); return; }
                          run(async () => {
                            await addProductVariant({
                              productId: p.id, name, priceDelta: Math.round(delta * 100),
                              size: widthMm && heightMm ? { widthMm, heightMm } : null,
                            });
                            done();
                          });
                        }}
                      >
                        <div className="q-product-fields">
                          <label className="q-stack q-stack-xs"><span className="q-label">Option name</span>
                            <input className="q-input q-input-sm" name="name" autoFocus required disabled={working} />
                          </label>
                          <label className="q-stack q-stack-xs"><span className="q-label">Price adjustment ({p.currency})</span>
                            <input className="q-input q-input-sm" name="delta" type="number" step="0.01" defaultValue="0" disabled={working} />
                          </label>
                          {p.kind === 'physical' && (
                            <>
                              <label className="q-stack q-stack-xs"><span className="q-label">Width (mm)</span>
                                <input className="q-input q-input-sm" name="widthMm" type="number" min="10" max="10000" disabled={working} />
                              </label>
                              <label className="q-stack q-stack-xs"><span className="q-label">Height (mm)</span>
                                <input className="q-input q-input-sm" name="heightMm" type="number" min="10" max="10000" disabled={working} />
                              </label>
                            </>
                          )}
                        </div>
                        <button className="q-btn q-btn-ghost q-btn-xs" type="submit" disabled={working}>
                          Add
                        </button>
                      </form>
                    )}
                  </Reveal>
                </div>
              ))}
            </div>
          )}

          {catalogue.length === 0 ? (
            <Link className="q-btn q-btn-secondary q-btn-sm q-self-start" href="/deliverables">Add a deliverable</Link>
          ) : <Reveal says="Add product">
            {(done) => (
              <form
                className="q-row q-row-sm"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  const deliverableId = String(form.get('deliverableId') ?? '');
                  const major = Number(form.get('price'));
                  if (!deliverableId) { setProblem('Choose a deliverable.'); return; }
                  if (!Number.isFinite(major) || major < 0) {
                    setProblem('Enter a valid price.'); return;
                  }
                  run(async () => {
                    await addProduct({
                      priceListId: list.id, deliverableId, price: Math.round(major * 100),
                    });
                    done();
                  });
                }}
              >
                <select className="q-input" name="deliverableId" aria-label="Deliverable" required defaultValue="" disabled={working}>
                  <option value="" disabled>Choose a deliverable</option>
                  {catalogue.map((product) => (
                    <option key={product.id} value={product.id}>{product.name} · {categoryLabel(product.category)}</option>
                  ))}
                </select>
                <input
                  className="q-input q-input-sm" name="price" type="number" min="0" step="0.01"
                  aria-label="Price (NGN)" placeholder="Price (NGN)" required disabled={working}
                />
                <button className="q-btn q-btn-secondary q-btn-sm" type="submit" disabled={working}>
                  Add
                </button>
              </form>
            )}
          </Reveal>}
        </section>
      ))}

      <Reveal says="Add price list">
        {(done) => (
          <form
            className="q-row q-row-sm"
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
              if (!name) { setProblem('Enter a price list name.'); return; }
              run(async () => { await addPriceList({ name }); done(); });
            }}
          >
            <input
              className="q-input" name="name" autoFocus disabled={working}
              placeholder="Price list name"
            />
            <button className="q-btn q-btn-primary q-btn-sm" type="submit" disabled={working}>
              {working ? 'Adding' : 'Add'}
            </button>
          </form>
        )}
      </Reveal>

      {problem && <p className="q-note q-note-bad">{problem}</p>}
    </div>
  );
}
