'use client';

import Link from 'next/link';
import { ArrowDown, ArrowLeft, ArrowUp, ArrowUpRight, Copy, Mail, MessageCircle, Plus, Trash2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { BookingIntakeFields } from '@/components/BookingIntakeFields';
import { BookingOccasionFields, blankOccasion } from '@/components/BookingOccasionFields';
import { PickPackage } from '@/components/PickPackage';
import { saveBookingForm } from '@/weave/bookings/forms';
import { bookingFormShare } from '@/weave/bookings/shareForm';
import { adjustPackageQuantity, selectedPackageLines, type PackageChoice } from '@/weave/bookings/packageSelection';
import type { PackageQuantity } from '@/weave/bookings/shape';
import {
  BOOKING_FORM_FIELD_TYPES, BOOKING_FORM_STANDARD_FIELDS, MAX_BOOKING_FORM_FIELDS, bookingFormBlockOrder,
  type BookingFormDesign, type BookingFormField, type BookingFormFieldType, type BookingFormStandardField, type StudioBookingForm,
} from '@/weave/bookings/formShape';
import type { ServiceDomain, ServiceCategory } from '@/weave/domains/shape';

function designOf(form: StudioBookingForm): BookingFormDesign {
  const {
    title, introduction, askDate, askDetails, askPackages, fields,
    askPhone, askScheduled, askDelivery, askOccasions, askOutfits, askPictures,
  } = form;
  return {
    title, introduction, askDate, askDetails, askPackages, fields,
    askPhone, askScheduled, askDelivery, askOccasions, askOutfits, askPictures,
  };
}

type Publication = 'publish' | 'unpublish';

export function BookingFormEditor({ form, studioName, origin, catalogue, domainsList, categories }: {
  form: StudioBookingForm; studioName: string; origin: string; catalogue: PackageChoice[];
  domainsList: ServiceDomain[]; categories: ServiceCategory[];
}) {
  const [saved, setSaved] = useState(form);
  const [draft, setDraft] = useState(() => designOf(form));
  const [bindingDomainIds, setBindingDomainIds] = useState<string[]>(form.domainIds);
  const [bindingCategoryId, setBindingCategoryId] = useState(form.serviceCategoryId ?? '');
  const activeDomains = domainsList.filter((d) => d.status === 'active');
  const activeCategories = categories.filter(
    (c) => c.status === 'active' && activeDomains.some((d) => d.id === c.domainId),
  );
  const [fieldType, setFieldType] = useState<BookingFormFieldType>('text');
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, start] = useTransition();
  const [previewPackages, setPreviewPackages] = useState<PackageQuantity[]>([]);
  const bindingDirty = JSON.stringify([...bindingDomainIds].sort()) !== JSON.stringify([...saved.domainIds].sort())
    || bindingCategoryId !== (saved.serviceCategoryId ?? '');
  const dirty = JSON.stringify(draft) !== JSON.stringify(designOf(saved)) || bindingDirty;
  const path = `/f/${saved.token}`;

  function change(patch: Partial<BookingFormDesign>) {
    setDraft((current) => ({ ...current, ...patch }));
    setNotice('');
    setProblem('');
  }

  function editField(id: string, patch: Partial<BookingFormField>) {
    change({ fields: draft.fields.map((field) => field.id === id ? { ...field, ...patch } : field) });
  }

  /* The form as a builder arranges it: every block in order, standard
   * fields and custom questions together. Adding a block puts it on the
   * form; removing it takes it off — for clients and staff alike. */
  const order = bookingFormBlockOrder(draft);

  function moveBlock(key: string, by: number) {
    const index = order.indexOf(key);
    const next = index + by;
    if (index < 0 || next < 0 || next >= order.length) return;
    const nextOrder = [...order];
    [nextOrder[index], nextOrder[next]] = [nextOrder[next], nextOrder[index]];
    change({ blockOrder: nextOrder });
  }

  function removeBlock(key: string) {
    const rest = order.filter((k) => k !== key);
    switch (key as BookingFormStandardField) {
      case 'phone': change({ askPhone: false, blockOrder: rest }); return;
      case 'preferredDate': change({ askDate: false, blockOrder: rest }); return;
      case 'notes': change({ askDetails: false, blockOrder: rest }); return;
      case 'scheduled': change({ askScheduled: false, blockOrder: rest }); return;
      case 'delivery': change({ askDelivery: false, blockOrder: rest }); return;
      case 'occasions': change({ askOccasions: false, blockOrder: rest }); return;
      case 'outfits': change({ askOutfits: false, blockOrder: rest }); return;
      case 'pictures': change({ askPictures: false, blockOrder: rest }); return;
      case 'packages': change({ askPackages: false, blockOrder: rest }); return;
      case 'service': change({ blockOrder: rest }); return;
      default: change({ fields: draft.fields.filter((field) => field.id !== key), blockOrder: rest });
    }
  }

  function addStandard(key: BookingFormStandardField) {
    const nextOrder = [...order, key];
    switch (key) {
      case 'phone': change({ askPhone: true, blockOrder: nextOrder }); return;
      case 'preferredDate': change({ askDate: true, blockOrder: nextOrder }); return;
      case 'notes': change({ askDetails: true, blockOrder: nextOrder }); return;
      case 'scheduled': change({ askScheduled: true, blockOrder: nextOrder }); return;
      case 'delivery': change({ askDelivery: true, blockOrder: nextOrder }); return;
      case 'occasions': change({ askOccasions: true, blockOrder: nextOrder }); return;
      case 'outfits': change({ askOutfits: true, blockOrder: nextOrder }); return;
      case 'pictures': change({ askPictures: true, blockOrder: nextOrder }); return;
      case 'packages': change({ askPackages: true, blockOrder: nextOrder }); return;
      case 'service': change({ blockOrder: nextOrder });
    }
  }

  function addQuestion() {
    const id = crypto.randomUUID();
    change({
      fields: [...draft.fields, { id, label: '', type: fieldType, required: false, options: [] }],
      blockOrder: [...order, id],
    });
  }

  function standardLabel(key: string): string {
    return BOOKING_FORM_STANDARD_FIELDS.find(([k]) => k === key)?.[1] ?? key;
  }

  function save(publication?: Publication) {
    setNotice('');
    setProblem('');
    start(async () => {
      try {
        const next = await saveBookingForm({
          id: saved.id, revisedAt: saved.revisedAt, design: publication === 'unpublish' ? designOf(saved) : draft, publication,
          domainIds: bindingDomainIds, serviceCategoryId: bindingCategoryId || null,
        });
        setSaved(next);
        setBindingDomainIds(next.domainIds);
        setBindingCategoryId(next.serviceCategoryId ?? '');
        if (publication !== 'unpublish') setDraft(designOf(next));
        setNotice(publication === 'publish' ? 'Form published' : publication === 'unpublish' ? 'Form unpublished' : 'Changes saved');
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not save the booking form.');
      }
    });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${origin}${path}`);
      setNotice('Link copied');
    } catch {
      setProblem('Could not copy the link. Select it in the link field to copy it.');
    }
  }

  return (
    <div className="q-page q-page-wide q-bookform-workspace">
      <Link className="q-gallery-back q-plain-link" href="/bookings/forms"><ArrowLeft size={15} aria-hidden="true" /> Booking forms</Link>
      <header className="q-page-header q-bookings-heading q-bookform-editor-heading">
        <div className="q-bookform-title">
          <h1 className="q-page-title">{saved.title}</h1>
          <span className="q-bookform-status" data-live={!!saved.publishedAt || undefined}>{saved.publishedAt ? 'Published' : 'Draft'}</span>
        </div>
        <div className="q-bookings-heading-actions">
          <Link href={`/bookings/requests?form=${saved.id}`} className="q-btn q-btn-secondary q-btn-sm">Submissions</Link>
          <button type="submit" form="booking-form-settings" className="q-btn q-btn-secondary q-btn-sm" disabled={pending || !dirty}>Save changes</button>
          <button className={`q-btn q-btn-${saved.publishedAt ? 'ghost' : 'primary'} q-btn-sm`} type="button" disabled={pending}
            onClick={() => save(saved.publishedAt ? 'unpublish' : 'publish')}>
            {saved.publishedAt ? 'Unpublish' : 'Publish form'}
          </button>
        </div>
      </header>
      <div className="q-bookform-feedback">
        <p className="q-meta-sm" role="status">{pending ? 'Saving…' : notice || (dirty ? 'Unsaved changes' : '')}</p>
        {problem && <p className="q-auth-problem" role="alert">{problem}</p>}
      </div>
      {saved.publishedAt && <div className="q-bookform-share">
        <label className="q-auth-field">
          <span className="q-label">Public form link</span>
          <input className="q-input" value={`${origin}${path}`} readOnly onFocus={(event) => event.currentTarget.select()} />
        </label>
        <button className="q-btn q-btn-secondary q-btn-sm" type="button" onClick={() => void copyLink()}><Copy size={15} aria-hidden="true" /> Copy link</button>
        <a href={bookingFormShare({ studioName, title: saved.title, url: `${origin}${path}` }).whatsappUrl} target="_blank" rel="noreferrer" className="q-btn q-btn-secondary q-btn-sm"><MessageCircle size={15} aria-hidden="true" /> WhatsApp</a>
        <a href={bookingFormShare({ studioName, title: saved.title, url: `${origin}${path}` }).emailUrl} className="q-btn q-btn-secondary q-btn-sm"><Mail size={15} aria-hidden="true" /> Email</a>
        <a href={path} target="_blank" rel="noreferrer" className="q-btn q-btn-ghost q-btn-sm">Open form <ArrowUpRight size={15} aria-hidden="true" /></a>
      </div>}
      <div className="q-bookform-builder">
        <form className="q-bookform-settings" id="booking-form-settings" onSubmit={(event) => { event.preventDefault(); save(); }}>
          <fieldset disabled={pending} className="q-bookform-editor-fields">
            <legend className="q-reading">Form settings</legend>
            <label className="q-auth-field">
              <span className="q-label">Form name</span>
              <input className="q-input" value={draft.title} required maxLength={120} onChange={(event) => change({ title: event.target.value })} />
            </label>
            <label className="q-auth-field">
              <span className="q-label">Introduction</span>
              <textarea className="q-input" value={draft.introduction} rows={3} maxLength={1800}
                onChange={(event) => change({ introduction: event.target.value })} />
            </label>
            <fieldset className="q-bookform-standard">
              <legend className="q-label">Service domains</legend>
              {activeDomains.length === 0 ? (
                <span className="q-meta-sm">
                  No domains configured.{' '}
                  <Link href="/settings/configuration/domains">Open Service Domains</Link>
                </span>
              ) : (
                <>
                  <span className="q-meta-sm">Bookings from this form are for these domains — said at booking time, one or both.</span>
                  {activeDomains.map((domain) => (
                    <label key={domain.id}>
                      <input
                        type="checkbox" checked={bindingDomainIds.includes(domain.id)}
                        onChange={(event) => {
                          setBindingDomainIds((current) => event.target.checked
                            ? [...current, domain.id]
                            : current.filter((id) => id !== domain.id));
                          setNotice(''); setProblem('');
                        }}
                      />{' '}
                      {domain.name}
                    </label>
                  ))}
                  {activeCategories.length > 0 && (
                    <label className="q-auth-field">
                      <span className="q-label">Service category</span>
                      <select className="q-input" value={bindingCategoryId}
                        onChange={(event) => { setBindingCategoryId(event.target.value); setNotice(''); setProblem(''); }}>
                        <option value="">No service category</option>
                        {activeDomains.filter((d) => activeCategories.some((c) => c.domainId === d.id)).map((domain) => (
                          <optgroup key={domain.id} label={domain.name}>
                            {activeCategories.filter((c) => c.domainId === domain.id).map((category) => (
                              <option key={category.id} value={category.id}>{category.name}</option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              )}
            </fieldset>
            <section className="q-bookform-questions" aria-label="Form fields">
              <h2 className="q-reading">Form fields</h2>
              <p className="q-meta-sm">These are asked in this order — on the public link and on the internal form staff fill in. Remove a field to take it off the form; add one back any time.</p>
              {order.map((key, index) => {
                const field = draft.fields.find((f) => f.id === key);
                const name = field ? (field.label || `Question`) : standardLabel(key);
                return (
                  <fieldset className="q-bookform-question" key={key}>
                    <legend className="q-label">{name}</legend>
                    <div className="q-bookform-question-actions">
                      <button type="button" className="q-gallery-icon-button" aria-label={`Move ${name} up`}
                        disabled={index === 0} onClick={() => moveBlock(key, -1)}><ArrowUp size={15} aria-hidden="true" /></button>
                      <button type="button" className="q-gallery-icon-button" aria-label={`Move ${name} down`}
                        disabled={index === order.length - 1} onClick={() => moveBlock(key, 1)}><ArrowDown size={15} aria-hidden="true" /></button>
                      <button type="button" className="q-gallery-icon-button" aria-label={`Remove ${name}`}
                        onClick={() => removeBlock(key)}><Trash2 size={15} aria-hidden="true" /></button>
                    </div>
                    {field ? <>
                      <label className="q-auth-field">
                        <span className="q-label">Question label</span>
                        <input className="q-input" value={field.label} required maxLength={160}
                          onChange={(event) => editField(field.id, { label: event.target.value })} />
                      </label>
                      <label className="q-auth-field">
                        <span className="q-label">Answer type</span>
                        <select value={field.type} className="q-input"
                          onChange={(event) => editField(field.id, { type: event.target.value as BookingFormFieldType })}>
                          {BOOKING_FORM_FIELD_TYPES.map(([type, label]) => <option key={type} value={type}>{label}</option>)}
                        </select>
                      </label>
                      {(field.type === 'choice' || field.type === 'checkbox') && <label className="q-auth-field">
                        <span className="q-label">Options</span>
                        <textarea className="q-input" rows={3} placeholder="One option per line" value={field.options.join('\n')}
                          onChange={(event) => editField(field.id, { options: event.target.value.split('\n') })} />
                      </label>}
                      <label className="q-bookform-check">
                        <input type="checkbox" checked={field.required} onChange={(event) => editField(field.id, { required: event.target.checked })} /> Required
                      </label>
                    </> : <>
                      {(key === 'scheduled' || key === 'delivery') && (
                        <span className="q-meta-sm">Internal only — clients see the preferred date instead.</span>
                      )}
                      {key === 'service' && (
                        <span className="q-meta-sm">Its options are the domains bound in Service domains above.</span>
                      )}
                      {key === 'phone' && (
                        <span className="q-meta-sm">Staff always record a phone internally.</span>
                      )}
                    </>}
                  </fieldset>
                );
              })}
              <div className="q-bookform-palette">
                <h3 className="q-label">Add a field</h3>
                <div className="q-row q-row-sm" role="group" aria-label="Standard fields to add">
                  {BOOKING_FORM_STANDARD_FIELDS.filter(([key]) => !order.includes(key)).map(([key, label]) => (
                    <button type="button" key={key} className="q-btn q-btn-ghost q-btn-sm"
                      onClick={() => addStandard(key)}>
                      <Plus size={14} aria-hidden="true" /> {label}
                    </button>
                  ))}
                  {BOOKING_FORM_STANDARD_FIELDS.every(([key]) => order.includes(key)) && (
                    <span className="q-meta-sm">Every standard field is on the form.</span>
                  )}
                </div>
                {draft.fields.length < MAX_BOOKING_FORM_FIELDS && (
                  <div className="q-bookform-add-field">
                    <label className="q-auth-field">
                      <span className="q-label">New question type</span>
                      <select className="q-input" value={fieldType} onChange={(event) => setFieldType(event.target.value as BookingFormFieldType)}>
                        {BOOKING_FORM_FIELD_TYPES.map(([type, label]) => <option key={type} value={type}>{label}</option>)}
                      </select>
                    </label>
                    <button type="button" className="q-btn q-btn-secondary q-btn-sm" onClick={addQuestion}>
                      <Plus size={15} aria-hidden="true" /> Add question
                    </button>
                  </div>
                )}
              </div>
            </section>
          </fieldset>
        </form>
        <section className="q-bookform-preview" aria-labelledby="booking-form-preview">
          <h2 id="booking-form-preview" className="q-reading">Client preview</h2>
          <article className="q-bookform-document" data-surface="client">
            <header className="q-bookform-document-header">
              <span className="q-label">{studioName}</span>
              <h3 className="q-page-title">{draft.title || 'Untitled form'}</h3>
              {draft.introduction && <p>{draft.introduction}</p>}
            </header>
            <BookingIntakeFields design={draft}
              occasionsFields={<BookingOccasionFields value={[blankOccasion()]} suggestions={[]} disabled
                hint="The day each occasion falls on." onChange={() => undefined} />}
              outfitsFields={draft.askOutfits ? (
                <label className="q-auth-field">
                  <span className="q-label">Number of outfits</span>
                  <input className="q-input" type="number" min="0" step="1" placeholder="Not recorded" disabled />
                </label>
              ) : null}
              picturesFields={draft.askPictures ? (
                <label className="q-auth-field">
                  <span className="q-label">Total number of pictures</span>
                  <input className="q-input" type="number" min="0" step="1" placeholder="Not recorded" disabled />
                </label>
              ) : null}
              packagesFields={(
                <section className="q-stack q-stack-sm q-bookform-package-preview" aria-labelledby="preview-booking-packages">
                  <h4 className="q-reading" id="preview-booking-packages">Packages</h4>
                  <PickPackage catalogue={catalogue} selection={selectedPackageLines(previewPackages, catalogue)} disabled={false}
                    onAdjust={(id, delta) => setPreviewPackages((current) => adjustPackageQuantity(current, id, delta))} />
                </section>
              )}
              serviceFields={bindingDomainIds.length > 0 ? (
                <section className="q-stack q-stack-sm" aria-labelledby="preview-booking-service">
                  <h4 className="q-reading" id="preview-booking-service">Service</h4>
                  <fieldset className="q-auth-field">
                    <legend className="q-label">What is this booking for?</legend>
                    <span className="q-row q-row-sm" role="group" aria-label="Service">
                      {bindingDomainIds.map((id) => (
                        <label key={id} className="q-text-body">
                          <input type="checkbox" disabled />{' '}
                          {domainsList.find((d) => d.id === id)?.name ?? 'Domain'}
                        </label>
                      ))}
                    </span>
                    <span className="q-auth-hint">Choose one or both.</span>
                  </fieldset>
                </section>
              ) : null} />
            <button className="q-btn q-btn-primary" type="button" disabled>Send booking request</button>
          </article>
        </section>
      </div>
    </div>
  );
}
