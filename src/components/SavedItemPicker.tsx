import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { CatalogItem } from '../types/exportTypes';

const RESULTS_PER_BATCH = 12;

export function SavedItemPicker({ catalog, selected, onSelect, label = 'Saved item' }: {
  catalog: CatalogItem[];
  selected?: CatalogItem;
  onSelect: (item?: CatalogItem) => void;
  label?: string;
}) {
  const id = useId();
  const listId = id + '-results';
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [visibleCount, setVisibleCount] = useState(RESULTS_PER_BATCH);
  const index = useMemo(() => [...catalog].sort((a, b) => a.name.localeCompare(b.name) || a.make.localeCompare(b.make)).map(item => {
    const type = item.itemType === 'spare' ? 'Spare part' : 'Vehicle';
    const codes = [item.hsCode, item.hsnCode].filter(Boolean);
    return { item, type, name: item.name.toLowerCase(), codes, haystack: [item.name, item.make, type, ...codes].join(' ').toLowerCase() };
  }), [catalog]);
  const term = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!term) return index;
    const words = term.split(/\s+/);
    return index.filter(entry => words.every(word => entry.haystack.includes(word)))
      .map(entry => ({ entry, rank: entry.name === term || entry.codes.includes(term) ? 0 : entry.name.startsWith(term) ? 1 : 2 }))
      .sort((a, b) => a.rank - b.rank)
      .map(({ entry }) => entry);
  }, [index, term]);
  const options = matches.slice(0, visibleCount);

  useEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function close() {
    setOpen(false);
    setActive(-1);
    setVisibleCount(RESULTS_PER_BATCH);
  }

  function pick(item: CatalogItem) {
    onSelect(item);
    setQuery('');
    close();
  }

  function openPicker() {
    if (open) return;
    setQuery(selected?.name ?? query);
    setOpen(true);
    if (selected) input.current?.select();
  }

  return <div className="field saved-item-picker" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close();
  }}>
    <label htmlFor={id}>{label}</label>
    <div className="saved-item-input">
      <Search size={16} aria-hidden="true" />
      <input id={id} ref={input} type="text" role="combobox" className="standalone-input"
        aria-autocomplete="list" aria-expanded={open} aria-controls={open && options.length ? listId : undefined}
        aria-activedescendant={open && options[active] ? listId + '-' + active : undefined}
        autoComplete="off" disabled={!catalog.length}
        placeholder={catalog.length ? 'Search by name, make or code' : 'No saved items yet'}
        value={open ? query : selected?.name ?? query}
        onFocus={openPicker}
        onClick={event => {
          openPicker();
          if (selected && event.currentTarget.value === selected.name) event.currentTarget.select();
        }}
        onChange={event => {
          onSelect(undefined);
          setQuery(event.target.value);
          setActive(-1);
          setVisibleCount(RESULTS_PER_BATCH);
          if (list.current) list.current.scrollTop = 0;
          setOpen(true);
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); close(); return; }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openPicker();
            if (!matches.length) return;
            const next = Math.max(0, Math.min(matches.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)));
            if (next >= visibleCount) setVisibleCount(count => Math.min(matches.length, count + RESULTS_PER_BATCH));
            setActive(next);
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            if (open && options[active < 0 ? 0 : active]) pick(options[active < 0 ? 0 : active].item);
            else openPicker();
          }
        }} />
    </div>
    {open && <div className="saved-item-popup">
      {options.length ? <ul id={listId} ref={list} role="listbox" aria-label="Matching items" onScroll={event => {
        const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
        if (scrollHeight - scrollTop - clientHeight < 48) {
          setVisibleCount(count => Math.min(matches.length, count + RESULTS_PER_BATCH));
        }
      }}>
        {options.map(({ item, type }, position) => <li key={item.id} id={listId + '-' + position} role="option"
          aria-selected={selected?.id === item.id} aria-setsize={matches.length} aria-posinset={position + 1} data-active={active === position}
          onMouseDown={event => event.preventDefault()} onClick={() => pick(item)}>
          <strong>{item.name}</strong>
          <span>{[item.make, type, item.hsCode && `HS ${item.hsCode}`, item.hsnCode && `HSN ${item.hsnCode}`].filter(Boolean).join(' / ')}</span>
        </li>)}
      </ul> : <p className="muted" role="status">No matching items.</p>}
      {matches.length > options.length && <p className="muted">Showing {options.length} of {matches.length}. Scroll for more or keep typing.</p>}
    </div>}
  </div>;
}
