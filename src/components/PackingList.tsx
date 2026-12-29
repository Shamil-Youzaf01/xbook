import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { AppSettings, ExportCase } from '../types/exportTypes';
import { formatWeight } from '../utils/calculations';
import { stationeryReady } from '../utils/documentLayout';
import { packingListIssues, packingListRows, type PackingListData } from '../utils/packingList';
import { Letterhead, PageFooter } from './InvoiceTemplate';

export function PackingListEditor({ invoice, onSave, onClose }: {
  invoice: ExportCase; onSave: (data: PackingListData) => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState<PackingListData>(() => invoice.packingList ?? {});
  const rows = packingListRows(invoice, draft);
  const [error, setError] = useState('');
  const fields = [['packages', 'Packages'], ['grossWeight', 'Total gross weight (KG)'], ['netWeight', 'Total net weight (KG)']] as const;
  return <div className="modal-backdrop"><form className="modal-card" role="dialog" aria-modal="true"
    aria-labelledby="packing-editor-title" onSubmit={event => {
      event.preventDefault();
      const issue = packingListIssues(rows)[0];
      if (issue) { setError(issue); return; }
      onSave(draft);
    }}>
    <h2 id="packing-editor-title">Edit Packing List</h2>
    {rows.map(row => <fieldset className="form-section" key={row.id}>
      <legend>{row.serial}. {row.description}</legend>
      <div className="form-grid">
        {row.vehicle ? <p>Packages {row.packages}</p> : <label className="field">
          <span>Carton number on line {row.serial}</span>
          <input value={draft[row.id]?.carton ?? ''} placeholder={row.carton} maxLength={80}
            onChange={event => setDraft(previous => ({
              ...previous, [row.id]: { ...previous[row.id], carton: event.target.value },
            }))} />
        </label>}
        {fields.filter(([key]) => !row.vehicle || key !== 'packages').map(([key, label]) => <label className="field" key={key}>
          <span>{label} on line {row.serial}</span>
          <input type="number" min={0} step={key === 'packages' ? 1 : 'any'}
            defaultValue={row[key]} onChange={event => {
              const value = event.target.value;
              setDraft(previous => ({
                ...previous, [row.id]: { ...previous[row.id], [key]: value === '' ? undefined : Number(value) },
              }));
            }} required />
        </label>)}
      </div>
    </fieldset>)}
    {error && <p role="alert" className="field-error">{error}</p>}
    <div className="form-actions">
      <button type="button" className="secondary-button" aria-label="Cancel" onClick={onClose}>Cancel</button>
      <button type="submit" className="primary-button">Save Packing List</button>
    </div>
  </form></div>;
}

type Rows = ReturnType<typeof packingListRows>;
type PackingPage = { rows: Rows; totals?: boolean };
const columns = ['NO', 'CTN NO', 'DESCRIPTION', 'PKGS', 'TOTAL / QTY', 'UOM', 'G/WEIGHT (KG)', 'NETT / WEIGHT (KG)'];

export function PackingList({ invoice, settings, onReady }: {
  invoice: ExportCase; settings: AppSettings; onReady: (ready: boolean) => void;
}) {
  const rows = useMemo(() => packingListRows(invoice), [invoice]);
  const probe = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<PackingPage[]>([]);
  const [ready, setReady] = useState(false);
  const style = { '--reference-font-size': `${settings.printTableSize}pt` } as CSSProperties;
  const totals = {
    packages: rows.reduce((sum, row) => sum + row.packages, 0),
    quantity: rows.reduce((sum, row) => sum + row.quantity, 0),
    grossWeight: rows.reduce((sum, row) => sum + row.grossWeight, 0),
    netWeight: rows.reduce((sum, row) => sum + row.netWeight, 0),
  };
  const weight = (value: number) => formatWeight(Math.round(value * 1000) / 1000);
  const letterhead = <Letterhead invoice={invoice} settings={settings} />;
  const firstPageDetails = <>
    <h2 className="reference-invoice-title">PACKING LIST</h2>
    <div className="packing-document-details">
      <div><strong>CONSIGNEE </strong><strong>{invoice.parties.consignee.name}</strong></div>
      <dl><div><dt>INV NO</dt><dd>{invoice.commercialInvoiceNo}</dd></div>
        <div><dt>DATE</dt><dd>{invoice.commercialInvoiceDate}</dd></div>
        <div><dt>SHIPMENT TERMS</dt><dd>{invoice.routing.incoterms}</dd></div></dl>
    </div>
  </>;
  function table(lines: Rows, showTotals?: boolean) {
    return <table className="packing-document-table">
      <colgroup>{[5, 12, 37, 7, 10, 6, 11, 12].map((width, index) => <col key={index} style={{ width: width + '%' }} />)}</colgroup>
      <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{lines.map(row => <tr key={row.id} data-packing-row>
        <td>{row.serial}</td><td>{row.carton}</td><td>{row.description}</td><td>{row.packages}</td>
        <td>{row.quantity}</td><td>UN</td><td>{weight(row.grossWeight)}</td><td>{weight(row.netWeight)}</td>
      </tr>)}</tbody>
      {showTotals && <tfoot><tr><th colSpan={3} scope="row">TOTAL</th><td>{totals.packages}</td>
        <td>{totals.quantity}</td><td></td><td>{weight(totals.grossWeight)}</td><td>{weight(totals.netWeight)}</td></tr></tfoot>}
    </table>;
  }
  useLayoutEffect(() => {
    let active = true;
    onReady(false);
    setReady(false);
    const root = probe.current;
    if (!root) return;
    void stationeryReady(root).then(() => {
      if (!active) return;
      const sheet = root.querySelector<HTMLElement>('.invoice-sheet')!;
      const css = getComputedStyle(sheet);
      const height = (selector: string) => root.querySelector(selector)!.getBoundingClientRect().height;
      const available = sheet.getBoundingClientRect().height - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) -
        height('thead') - height('footer') - 5;
      const firstCapacity = available - height('[data-packing-header]');
      const continuationCapacity = available - height('[data-packing-header] header') - height('.packing-continuation-gap');
      const rowHeights = [...root.querySelectorAll('[data-packing-row]')].map(row => row.getBoundingClientRect().height);
      const totalHeight = height('tfoot');
      const next: PackingPage[] = [{ rows: [] }];
      let used = 0;
      for (const [index, row] of rows.entries()) {
        const capacity = next.length === 1 ? firstCapacity : continuationCapacity;
        const reserved = index === rows.length - 1 ? totalHeight : 0;
        if (used + rowHeights[index] + reserved > capacity && next.at(-1)!.rows.length) {
          next.push({ rows: [] });
          used = 0;
        }
        next.at(-1)!.rows.push(row);
        used += rowHeights[index];
      }
      const lastCapacity = next.length === 1 ? firstCapacity : continuationCapacity;
      if (used + totalHeight > lastCapacity && next.at(-1)!.rows.length) next.push({ rows: [] });
      next.at(-1)!.totals = true;
      setPages(next);
      setReady(true);
      onReady(true);
    });
    return () => { active = false; };
  }, [rows, settings, onReady]);
  return <>
    <div ref={probe} className="reference-invoice invoice-measure no-print" aria-hidden="true" style={style}>
      <div className="invoice-sheet"><div data-packing-header>{letterhead}{firstPageDetails}</div><div className="packing-continuation-gap" />{table(rows, true)}<PageFooter page={1} total={1} settings={settings} /></div>
    </div>
    <div className="reference-invoice" style={style} data-layout-ready={ready}>
      {pages.map((page, index) => <article key={index} className="invoice-sheet" aria-label={`Packing List page ${index + 1} of ${pages.length}`}>
        <div className="invoice-page-main">
          {letterhead}{index === 0 ? firstPageDetails : <div className="packing-continuation-gap" />}
          {table(page.rows, page.totals)}
        </div>
        <PageFooter page={index + 1} total={pages.length} settings={settings} />
      </article>)}
    </div>
  </>;
}
