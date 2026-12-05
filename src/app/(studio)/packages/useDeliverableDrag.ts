import { useRef, type HTMLAttributes, type MouseEvent } from 'react';

export type Point = { x: number; y: number };

export function useDeliverableDrag<Item>(
  onMove: (item: Item, point: Point) => void,
  onRelease: (item: Item | null, point: Point) => void,
) {
  const grip = useRef<{ id: number; start: Point; dragging: boolean } | null>(null);
  const suppressClick = useRef(false);

  return function bind(item: Item, onClick?: (event: MouseEvent<HTMLElement>) => void): HTMLAttributes<HTMLElement> {
    function cancel() {
      if (grip.current?.dragging) {
        suppressClick.current = true;
        onRelease(null, { x: 0, y: 0 });
      }
      grip.current = null;
    }

    return {
      onDragStart: (event) => event.preventDefault(),
      onClick: onClick && ((event) => {
        if (!suppressClick.current || event.detail === 0) onClick(event);
        suppressClick.current = false;
      }),
      onPointerDown(event) {
        if (event.button !== 0 || !event.isPrimary) return;
        suppressClick.current = false;
        if (event.pointerType === 'touch' && !(event.target instanceof Element && event.target.closest('.q-package-add-grip'))) return;
        grip.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, dragging: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      },
      onPointerMove(event) {
        const active = grip.current;
        if (!active || event.pointerId !== active.id) return;
        if (!active.dragging && Math.hypot(event.clientX - active.start.x, event.clientY - active.start.y) < 7) return;
        active.dragging = true;
        onMove(item, { x: event.clientX, y: event.clientY });
      },
      onPointerUp(event) {
        const active = grip.current;
        if (!active || event.pointerId !== active.id) return;
        grip.current = null;
        if (!active.dragging) return;
        suppressClick.current = true;
        onRelease(item, { x: event.clientX, y: event.clientY });
      },
      onKeyDown(event) {
        if (event.key === 'Escape') cancel();
      },
      onPointerCancel: cancel,
      onLostPointerCapture: cancel,
    };
  };
}
