import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { GripVertical } from 'lucide-react';
import type { ExportItem } from '../types/exportTypes';

export function useInvoiceLineOrder(table: RefObject<HTMLTableElement | null>, move: (from: string, to: string) => void) {
  const drag = useRef<{ id: string; x: number; y: number; frame: number; moved: boolean } | null>(null);
  const [target, setTarget] = useState('');
  const [dragging, setDragging] = useState('');

  function lineAt(x: number, y: number) {
    const row = document.elementFromPoint(x, y)?.closest<HTMLTableRowElement>('tr[data-line-id]');
    return row && table.current?.contains(row) ? row.dataset.lineId : undefined;
  }

  function begin(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const viewport = table.current?.closest<HTMLElement>('.app-viewport');
    const position = { id, x: event.clientX, y: event.clientY, frame: 0, moved: false };
    drag.current = position;
    setDragging(id);
    function tick() {
      const bounds = viewport?.getBoundingClientRect();
      if (position.moved && viewport && bounds && position.x >= bounds.left && position.x <= bounds.right) {
        if (position.y >= bounds.bottom - 38 && position.y <= bounds.bottom) viewport.scrollTop += 9;
        if (position.y > bounds.top && position.y <= bounds.top + 38) viewport.scrollTop -= 9;
      }
      const destination = lineAt(position.x, position.y);
      setTarget(destination && destination !== id ? destination : '');
      position.frame = requestAnimationFrame(tick);
    }
    position.frame = requestAnimationFrame(tick);
  }

  function track(event: PointerEvent<HTMLButtonElement>) {
    if (!drag.current) return;
    drag.current.moved = true;
    drag.current.x = event.clientX;
    drag.current.y = event.clientY;
  }

  function finish(event: PointerEvent<HTMLButtonElement>, drop = false) {
    if (!drag.current) return;
    const { id, frame } = drag.current;
    const destination = drop ? lineAt(event.clientX, event.clientY) : undefined;
    cancelAnimationFrame(frame);
    drag.current = null;
    setDragging('');
    setTarget('');
    if (destination && destination !== id) move(id, destination);
  }

  useEffect(() => () => { if (drag.current) cancelAnimationFrame(drag.current.frame); }, []);

  function handle(item: ExportItem, line: number, previous?: ExportItem, next?: ExportItem) {
    return <button type="button" className="invoice-line-grip"
      aria-label={`Reorder line ${line}`} aria-keyshortcuts="ArrowUp ArrowDown"
      title="Drag to reorder or use the up and down arrow keys"
      onPointerDown={event => begin(event, item.id)} onPointerMove={track}
      onPointerUp={event => finish(event, true)} onLostPointerCapture={finish} onPointerCancel={finish}
      onKeyDown={event => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        const destination = event.key === 'ArrowUp' ? previous : next;
        if (destination) {
          move(item.id, destination.id);
          const button = event.currentTarget;
          requestAnimationFrame(() => {
            button.focus({ preventScroll: true });
            button.scrollIntoView({ block: 'nearest' });
          });
        }
      }}><GripVertical size={18} aria-hidden="true" /></button>;
  }

  return { handle, target, dragging };
}
