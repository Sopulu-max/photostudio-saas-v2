import { DEFAULT_PACKAGE_QUESTION, type AnswerKind, type PackageElement } from '@/weave/packages/elements';

export type ElementDraft = { text?: string; quantity?: string; answerKind?: AnswerKind };

export function elementUpdate(element: PackageElement, draft?: ElementDraft):
  Partial<Pick<PackageElement, 'body' | 'detail' | 'count'>> & { answerKind?: AnswerKind } {
  if (!draft) return {};
  const patch: ReturnType<typeof elementUpdate> = {};
  if (draft.text !== undefined) {
    if (element.type === 'session') patch.detail = draft.text.trim() || null;
    else if (element.type === 'ask' && !draft.text.trim()) patch.body = DEFAULT_PACKAGE_QUESTION;
    else patch.body = draft.text;
  }
  if (element.type === 'ask' && draft.answerKind !== undefined) patch.answerKind = draft.answerKind;
  const count = Number(draft.quantity);
  if (Number.isInteger(count) && count >= 1 && count <= 100_000) patch.count = count;
  return patch;
}

export function PackageElementControls({ elements, drafts, working, onDraft, onRemove, onPreview }: {
  elements: PackageElement[];
  drafts: Record<string, ElementDraft>;
  working: boolean;
  onDraft: (id: string, value: ElementDraft) => void;
  onRemove: (id: string) => void;
  onPreview: () => void;
}) {
  const questions = elements.filter((element) => element.type === 'ask');

  if (questions.length === 0) return null;

  return (
    <section className="q-package-element-controls">
      <div className="q-row q-row-between">
        <h3 className="q-label">Booking questions</h3>
        <button className="q-btn q-btn-ghost q-btn-xs" type="button" aria-controls="package-request"
          onClick={onPreview}>Preview questions</button>
      </div>
      {questions.map((element) => {
        const draft = drafts[element.id];
        const prompt = draft?.text ?? (element.body === DEFAULT_PACKAGE_QUESTION ? '' : element.body ?? '');

        return (
          <div key={element.id} className="q-stack q-stack-xs q-package-element-form">
            <label className="q-auth-field">
              <span className="q-label">Question</span>
              <textarea className="q-input" rows={2} placeholder="Enter a question" disabled={working}
                value={prompt} onChange={(event) => onDraft(element.id, { text: event.target.value })} />
            </label>
            <label className="q-auth-field">
              <span className="q-label">Answer type</span>
              <select className="q-input q-input-sm" disabled={working} value={draft?.answerKind ?? element.answerKind ?? 'text'}
                onChange={(event) => onDraft(element.id, { answerKind: event.target.value as AnswerKind })}>
                <option value="text">Text</option>
                <option value="date">Date</option>
                <option value="number">Number</option>
              </select>
            </label>
            <div className="q-row q-row-sm">
              <button type="button" className="q-btn q-btn-ghost q-btn-sm" disabled={working}
                onClick={() => onRemove(element.id)}>Remove</button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
