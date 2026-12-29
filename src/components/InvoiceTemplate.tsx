import { displayMonthYear } from '../utils/monthYear';
import { invoiceReadiness } from '../utils/invoiceReadiness';
import { CSSProperties, useLayoutEffect, useRef, useState } from 'react';
import { AppSettings, CompanyInfo, ExportCase, ExportItem, isVehicleItem } from '../types/exportTypes';
import { calculateCaseSummary, calculateItemAmounts, calculatePerKgRate, formatCurrency, formatWeight } from '../utils/calculations';
import { numberToWordsUSD } from '../utils/numberToWords';
import { invoiceDetailRows } from '../utils/invoiceDetails';
import { formatEngineDetails } from '../utils/engineDetails';
import { stationeryReady } from '../utils/documentLayout';

type InvoiceLine = { item: ExportItem; index: number; headings: { id: string; title: string }[] };
type InvoicePage = { lines: InvoiceLine[]; summary: boolean };
type Props = { invoice: ExportCase; settings: AppSettings; company: CompanyInfo; onReady: (ready: boolean) => void };

export function Letterhead({ invoice, settings }: { invoice: ExportCase; settings: AppSettings }) {
  const { exporter } = invoice.parties;
  if (settings.headerImage) return <header className="uploaded-document-header"><img src={settings.headerImage.dataUrl} alt="Company letterhead" /></header>;
  return <header className="invoice-letterhead">
    <svg className="invoice-brand-symbol" viewBox="0 0 100 100" aria-hidden="true"><path d="M8 28H66L57 19L94 12L87 49L78 40L58 60V93H34V51H8Z" fill="#f58220" /></svg>
    <div className="invoice-letterhead-text"><h1>{exporter.name}</h1><p>{exporter.address}</p><p>{exporter.phone && `PH: ${exporter.phone}`}{exporter.phone && exporter.email && ', '}{exporter.email && `email: ${exporter.email}`}</p></div>
    <div className="letterhead-chevron light" /><div className="letterhead-chevron medium" /><div className="letterhead-chevron dark" />
  </header>;
}

function InvoiceDetails({ invoice }: { invoice: ExportCase }) {
  const proforma = invoice.stage === 'PROFORMA';
  const { exporter, consignee, buyer } = invoice.parties;
  const details = [
    ...invoiceDetailRows(invoice).filter(row => invoice.invoiceDetailVisibility?.[row.id] !== false),
    ...(invoice.invoiceDetailFields || []).filter(field => field.enabled && field.label.trim()),
  ];
  return <>
    <h2 className="reference-invoice-title">{proforma ? 'PROFORMA INVOICE' : 'COMMERCIAL INVOICE & PACKAGING LIST'}</h2>
    {invoice.showInvoiceDetails !== false && <div className="reference-invoice-details">
      <div className="reference-parties">
        <section className="reference-exporter"><h3>EXPORTER</h3><strong>{exporter.name}</strong><p>{exporter.address}</p></section>
        <section><h3>CONSIGNEE</h3><strong>{consignee.name}</strong><p>{consignee.address}</p>
          {(buyer.name.trim() || buyer.address.trim()) && <><h3 className="reference-buyer-label">BUYER (OTHER THAN CONSIGNEE)</h3><strong>{buyer.name}</strong><p>{buyer.address}</p></>}
        </section>
      </div>
      <dl className="reference-routing">{details.map(row => <div key={row.id}><dt>{row.label}</dt><dd><span aria-hidden="true">: </span>{row.value || '\u00a0'}</dd></div>)}</dl>
    </div>}
  </>;
}

function ColumnWidths({ spareRates }: { spareRates: boolean }) {
  return <colgroup className={spareRates ? "reference-spare-rate-columns" : undefined}><col className="reference-serial-col" /><col className="reference-quantity-col" /><col className="reference-description-col" /><col className="reference-freight-col" /><col className="reference-rate-col" /><col className="reference-amount-col" /></colgroup>;
}

function ColumnHeadings({ currency }: { currency: string }) {
  return <thead><tr><th>SL.NO</th><th colSpan={2}>DESCRIPTION OF GOODS</th><th>FREIGHT<br />{currency}</th><th>RATE / UNIT<br />{currency}</th><th>AMOUNT<br />{currency}</th></tr></thead>;
}

function ItemRow({ line, symbol, showEngine, customs, proforma }: { customs: boolean; proforma: boolean; line: InvoiceLine; symbol: string; showEngine: boolean }) {
  const { item, index } = line;
  const vehicle = isVehicleItem(item);
  const name = vehicle ? item.modelName : item.description;
  const modelName = vehicle ? name.trimStart().replace(/^(?:used\b\s*)+/i, '') : name;
  const description = vehicle && !customs ? `USED ${modelName}` : modelName;
  const rate = formatCurrency(item.unitRate, symbol);
  const commercialSpare = !vehicle && !proforma;
  const perKg = commercialSpare ? calculatePerKgRate(item) : undefined;
  const perKgLabel = `PER KG ${perKg === undefined ? '\u2014' : symbol + perKg.toFixed(6)}`;
  return <>
    {line.headings.map(heading => <tr key={heading.id} className="invoice-section-heading" data-heading-for={item.id}>
      <td colSpan={6}>{heading.title}</td>
    </tr>)}
    <tr className={vehicle ? 'reference-vehicle-row' : 'reference-spare-row'} data-invoice-line={item.id}>
    <td className="reference-serial"><strong>{vehicle ? `VEHICLE NO: ${index + 1}` : index + 1}</strong>{(vehicle || !proforma) && <div className="reference-weights"><p><span>NET WEIGHT</span><span>{formatWeight(item.netWeight)} KGS</span></p><p><span>GROSS WEIGHT</span><span>{formatWeight(item.grossWeight)} KGS</span></p></div>}</td>
    <td className="reference-quantity"><strong>{commercialSpare
      ? `${item.boxCount || 0} ${item.boxCount === 1 ? 'BOX' : 'BOXES'}`
      : `${item.units} ${item.units === 1 ? 'UNIT' : 'UNITS'}`}</strong><div>{customs ? 'HSN Code' : 'HS Code'}:<br />{customs ? item.hsnCode : item.hsCode}</div></td>
    <td className="reference-description">{vehicle ? <><strong>{description}</strong><p>MANUFACTURING MONTH & YEAR: {displayMonthYear(item.manufacturingMonthYear)}</p><p>CHASSIS NO: {item.chassisNo || '—'}</p>{showEngine && <p>ENGINE NO: {item.engineNo || '—'}</p>}<p>VEHICLE COLOUR: {item.colour}</p><p>CC: {formatEngineDetails(item.cc, item.engineType)}</p><p>MAKE: {item.make}</p>{Object.entries(item.extraAttributes || {}).map(([key, value]) => <p key={key}>{key.toUpperCase()}: {value}</p>)}</> : <><p>{description}</p>{item.packageDimensions && <p>{item.packageDimensions}</p>}</>}</td>
    <td className="reference-number">{formatCurrency(item.freight, symbol)}</td><td className={commercialSpare ? 'reference-number reference-spare-rate' : 'reference-number'}>{commercialSpare ? <>
      <div>PER PCS {rate}</div>
      <div style={{ fontSize: Math.min(0.9, 16 / perKgLabel.length) + "em" }}>{perKgLabel}</div>
    </> : vehicle ? rate.replace(/\.00$/, '') : rate}</td><td className="reference-number">{formatCurrency(calculateItemAmounts(item).amount, symbol)}</td>
    </tr>
  </>;
}

function Summary({ invoice, company, spareRates }: { invoice: ExportCase; company: CompanyInfo; spareRates: boolean }) {
  const totals = calculateCaseSummary(invoice);
  const money = (amount: number) => `${amount < 0 ? '-' : ''}${formatCurrency(Math.abs(amount), invoice.currencySymbol)}`;
  const proforma = invoice.stage === 'PROFORMA';
  const vehicles = invoice.items.filter(isVehicleItem);
  const weightTotals = proforma ? calculateCaseSummary({ ...invoice, items: vehicles }) : totals;
  const spareUnits = totals.totalUnits - totals.vehicleCount;
  const spareSummary = proforma
    ? spareUnits ? `${spareUnits} SPARE PART${spareUnits === 1 ? '' : 'S'}` : ''
    : totals.totalBoxes ? `${totals.totalBoxes} BOXES` : '';
  const vehicleName = vehicles.every(item => item.itemType === 'motorcycle') ? 'BIKES' : 'VEHICLES';
  const quantitySummary = [totals.vehicleCount ? `${totals.vehicleCount} ${vehicleName}` : '', spareSummary].filter(Boolean).join(' & ') || `${totals.totalUnits} ${totals.totalUnits === 1 ? 'UNIT' : 'UNITS'}`;
  const banks = [ ['A/C NAME', invoice.bankDetails.acName], ['ACCOUNT NUMBER', invoice.bankDetails.accountNumber], ['BANK NAME', invoice.bankDetails.bankName], ['IFSC CODE', invoice.bankDetails.ifscCode], ['SWIFT CODE', invoice.bankDetails.swiftCode], ['BRANCH ADDRESS', invoice.bankDetails.branchAddress] ];
  return <section className="reference-summary">
    <table className="reference-goods-table reference-total-table"><ColumnWidths spareRates={spareRates} /><tbody>
      <tr className="reference-total-line"><td colSpan={3}>TOTAL : {quantitySummary}</td><td>{money(totals.totalFreight)}</td><td /><td>{money(totals.lineTotal)}</td></tr>
      <tr><td colSpan={2} className="reference-total-weights">{(!proforma || vehicles.length > 0) && <><div><strong>{proforma ? 'TOTAL VEHICLE NET WT.' : 'TOTAL NET WT.'}</strong><span>{formatWeight(weightTotals.totalNetWeight)} KGS</span></div><div><strong>{proforma ? 'TOTAL VEHICLE GROSS WT.' : 'TOTAL GROSS WT.'}</strong><span>{formatWeight(weightTotals.totalGrossWeight)} KGS</span></div></>}</td><td><strong>DESCRIPTION:</strong></td><td colSpan={3} className="reference-financials"><strong>BREAK UP IN {invoice.currencySymbol}</strong><dl><div><dt>FOB</dt><dd>{money(totals.fobAmount)}</dd></div><div><dt>FREIGHT</dt><dd>{money(totals.totalFreight)}</dd></div><div><dt>ROUND OFF</dt><dd>{money(totals.roundOff)}</dd></div></dl></td></tr>
      <tr className="reference-grand-total"><td colSpan={5}>TOTAL CNF VALUE :</td><td>{money(totals.cnfTotal)}</td></tr>
      {['USD', 'US $'].includes(invoice.currency.toUpperCase()) && <tr><td colSpan={6} className="reference-amount-words">AMOUNT IN WORDS: {numberToWordsUSD(totals.cnfTotal)}</td></tr>}
    </tbody></table>
    <div className="reference-bank-declaration"><section className="reference-bank"><h3>{invoice.parties.exporter.name} BANK DETAILS</h3><dl>{banks.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>: {value}</dd></div>)}</dl></section><section className="reference-declaration"><div><h3>DECLARATION FOR :</h3><p>{invoice.declaration}</p></div><div className="reference-signature" aria-label="Signature space"><p>For <strong>{invoice.parties.exporter.name}</strong></p><div className="reference-signature-image">{invoice.stage !== 'FINAL' && company.sealImage && <img className="document-seal-image" src={company.sealImage.dataUrl} alt="Company seal and signature" />}</div><strong>{(company.signatoryTitle || 'Authorized Signatory').toUpperCase()}</strong></div></section></div>
  </section>;
}

export function PageFooter({ page, total, settings, showPageNumber = true }: { page: number; total: number; settings: AppSettings; showPageNumber?: boolean }) {
  return <footer className="reference-page-footer">{showPageNumber && <div className="reference-page-number"><span>{page < total ? 'Continued on next page…' : ''}</span><span>Page {page} of {total}</span></div>}{settings.footerImage ? <div className="uploaded-document-footer"><img src={settings.footerImage.dataUrl} alt="Company footer" /></div> : <div className="reference-blue-strip" />}</footer>;
}

export function InvoiceTemplate({ invoice, settings, company, onReady }: Props) {
  const probe = useRef<HTMLDivElement>(null);
  const spareRates = invoice.stage !== "PROFORMA" && invoice.items.some(item => !isVehicleItem(item));
  const lines = invoice.items.map((item, index) => ({
    item, index, headings: (invoice.sectionHeadings ?? []).filter(heading => heading.beforeItemId === item.id),
  }));
  const [pages, setPages] = useState<InvoicePage[]>([{ lines, summary: true }]);
  const [ready, setReady] = useState(false);
  const style = { '--reference-font-size': `${settings.printTableSize}pt` } as CSSProperties;

  useLayoutEffect(() => {
    let active = true;
    onReady(false);
    setReady(false);
    function measure() {
      if (!active || !probe.current) return;
      const root = probe.current;
      const height = (selector: string) => root.querySelector(selector)!.getBoundingClientRect().height;
      const sheet = root.querySelector<HTMLElement>('.invoice-sheet')!;
      const sheetStyle = getComputedStyle(sheet);
      // Reserve a small rounding allowance for physical PDF page dimensions.
      const available = sheet.getBoundingClientRect().height - parseFloat(sheetStyle.paddingTop) - parseFloat(sheetStyle.paddingBottom) - height('.reference-page-footer') - 4;
      const firstCapacity = available - height('[data-measure-first]') - height('thead');
      const laterCapacity = available - height('[data-measure-continuation]') - height('thead');
      const summaryHeight = height('.reference-summary');
      const rowHeights = new Map<string, number>();
      for (const row of root.querySelectorAll<HTMLElement>('[data-invoice-line], [data-heading-for]')) {
        const id = row.dataset.invoiceLine ?? row.dataset.headingFor!;
        rowHeights.set(id, (rowHeights.get(id) ?? 0) + row.getBoundingClientRect().height);
      }
      const result: InvoicePage[] = [{ lines: [], summary: false }];
      let used = 0;
      lines.forEach((line, index) => {
        let page = result[result.length - 1];
        const rowHeight = rowHeights.get(line.item.id) ?? 0;
        const capacity = result.length === 1 ? firstCapacity : laterCapacity;
        const lastRow = index === lines.length - 1;
        // Keep the last row with the totals when they fit together on a new page.
        const reservation = lastRow && rowHeight + summaryHeight < laterCapacity ? summaryHeight : 0;
        if (used + rowHeight + reservation > capacity && (page.lines.length > 0 || rowHeight + reservation > firstCapacity)) {
          result.push({ lines: [], summary: false }); used = 0; page = result[result.length - 1];
        }
        page.lines.push(line); used += rowHeight;
      });
      const lastCapacity = result.length === 1 ? firstCapacity : laterCapacity;
      if (used + summaryHeight > lastCapacity) result.push({ lines: [], summary: true });
      else result[result.length - 1].summary = true;
      setPages(result); setReady(true); onReady(true);
    }
    if (probe.current) void stationeryReady(probe.current).then(measure);
    return () => { active = false; };
  }, [invoice, settings, company, onReady]);

  return <div className="invoice-layout">
    <div className="reference-invoice invoice-measure no-print" style={style} ref={probe} aria-hidden="true"><div className="invoice-sheet">
      <div data-measure-first><Letterhead invoice={invoice} settings={settings} /><InvoiceDetails invoice={invoice} /></div>
      <div data-measure-continuation><Letterhead invoice={invoice} settings={settings} /></div>
      <table className="reference-goods-table"><ColumnWidths spareRates={spareRates} /><ColumnHeadings currency={invoice.currency} /><tbody>{lines.map(line => <ItemRow proforma={invoice.stage === "PROFORMA"} customs={invoice.stage === 'CUSTOMS'} key={line.item.id} line={line} symbol={invoice.currencySymbol} showEngine={invoice.stage === 'CUSTOMS' || invoice.stage === 'FINAL'} />)}</tbody></table>
      <Summary invoice={invoice} company={company} spareRates={spareRates} /><PageFooter page={1} total={1} settings={settings} />
    </div></div>
    <div className="reference-invoice" style={style} data-layout-ready={ready}>{pages.map((page, index) => <article className="invoice-sheet" key={index} aria-label={`Invoice page ${index + 1} of ${pages.length}`}>
        <div className="invoice-page-main">{invoiceReadiness(invoice).length > 0 && <div className="draft-watermark">DRAFT - FOR REVIEW</div>}<Letterhead invoice={invoice} settings={settings} />{index === 0 && <InvoiceDetails invoice={invoice} />}
          <table className="reference-goods-table"><ColumnWidths spareRates={spareRates} /><ColumnHeadings currency={invoice.currency} /><tbody>{page.lines.map(line => <ItemRow proforma={invoice.stage === "PROFORMA"} customs={invoice.stage === 'CUSTOMS'} key={line.item.id} line={line} symbol={invoice.currencySymbol} showEngine={invoice.stage === 'CUSTOMS' || invoice.stage === 'FINAL'} />)}</tbody></table>
          {page.summary && <Summary invoice={invoice} company={company} spareRates={spareRates} />}
        </div><PageFooter page={index + 1} total={pages.length} settings={settings} />
      </article>)}</div>
  </div>;
}
