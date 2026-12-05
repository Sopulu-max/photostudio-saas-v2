import { useRef, useState, useTransition } from 'react';
import type { PackageElement } from '@/weave/packages/elements';

type ResolveId = (id: string) => string | undefined;
type Edit = {
  show: (items: PackageElement[]) => PackageElement[];
  save: (resolveId: ResolveId, ids: Map<string, string>) => Promise<void>;
};
type Batch = { confirmed: PackageElement[]; edits: Edit[]; ids: Map<string, string> };

function preview(batch: Batch) {
  return batch.edits.reduce((items, edit) => edit.show(items), batch.confirmed);
}

export function usePackageEdits(elements: PackageElement[], onError: (error: unknown) => void) {
  const queue = useRef<Batch | null>(null);
  const [optimistic, setOptimistic] = useState<PackageElement[] | null>(null);
  const [saving, start] = useTransition();

  function currentItems() {
    return queue.current ? preview(queue.current) : optimistic ?? elements;
  }

  function enqueue(edit: Edit) {
    const running = queue.current;
    const batch = running ?? { confirmed: currentItems(), edits: [], ids: new Map<string, string>() };
    batch.edits.push(edit);
    queue.current = batch;
    setOptimistic(preview(batch));
    if (running) return;

    const resolveId: ResolveId = (id) => batch.ids.get(id) ?? (id.startsWith('pending-') ? undefined : id);
    // Revalidation can return intermediate snapshots. Keep the remaining
    // gestures visible, then hand rendering back to the latest server payload.
    start(async () => {
      while (batch.edits.length) {
        const next = batch.edits[0];
        try {
          await next.save(resolveId, batch.ids);
          batch.confirmed = next.show(batch.confirmed);
        } catch (error) {
          onError(error);
        }
        batch.edits.shift();
        setOptimistic(preview(batch));
      }
      queue.current = null;
      start(() => {
        if (!queue.current) setOptimistic(null);
      });
    });
  }

  return { items: optimistic ?? elements, currentItems, enqueue, saving };
}
