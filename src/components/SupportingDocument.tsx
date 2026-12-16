import { displayMonthYear } from '../utils/monthYear';
import { invoiceReadiness } from '../utils/invoiceReadiness';
import { CSSProperties, ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppSettings, CompanyInfo, ExportCase, VehicleItem, isVehicleItem } from '../types/exportTypes';
import { Letterhead, PageFooter } from './InvoiceTemplate';
import { splitEngineDetails } from '../utils/engineDetails';
import { stationeryReady } from '../utils/documentLayout';
import { calculateCaseSummary, formatCurrency } from '../utils/calculations';

export type SupportingKind = 'lou' | 'noc' | 'beneficiary';
type Props = { id: string; kind: SupportingKind; invoice: ExportCase; vehicle?: VehicleItem; settings: AppSettings; company: CompanyInfo; onReady: (id: string, ready: boolean) => void };
const LUT_REFERENCE = 'No. 1804/17 - WEDNESDAY, APRIL 03, 2013';
const LUT_DECLARATION = 'That I have taken necessary actions to de-register the vehicle and necessary documents have already been submitted to the authorities in the country of export. As the process takes more than 1-2months and issuance of de-registration Certificates, I/we take the full responsibility at the clearance of the destination country for not meeting the legal requirement ( de registration as per the requirement in the gazette- ';
const LUT_DECLARATION_END = ') at the importing country and request Bureau Veritas to proceed with temporary Registration document for issuing the pre-shipment inspection certificate accordingly.';

export function SupportingDocument({ id, kind, invoice, vehicle, settings, company, onReady }: Props) {
  const probe = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<ReactNode[][]>([]);
  const [ready, setReady] = useState(false);
  const title = kind === 'lou' ? 'Undertaking by Exporter' : kind === 'noc' ? 'NO OBJECTION CERTIFICATE' : 'BENEFICIARY CERTIFICATE';
  const LUT_SIGNER = company.signatory || 'Authorized Signatory';
  const date = kind === 'lou' ? invoice.proformaDate : invoice.commercialInvoiceDate;
  const style = { '--reference-font-size': `${settings.printTableSize}pt`, '--support-body-size': `${settings.printBodySize}pt` } as CSSProperties;
  const blocks = useMemo(() => {
    const result: ReactNode[] = [];
    const totals = calculateCaseSummary(invoice);
    if (kind === 'lou' && vehicle) {
      const { cc } = splitEngineDetails(vehicle.cc);
      result.push(<p key="intro" className="lut-intro"><strong>I {LUT_SIGNER}</strong> the undersigned, am authorized to sign on behalf of the company <strong>{invoice.parties.exporter.name}</strong> located at <strong>{invoice.parties.exporter.address}</strong>. I certify that the following information is correct and I have no other reliable source to support obtaining this information.</p>);
      result.push(<p key="chassis" className="lut-chassis"><strong>CHASSIS NUMBER: {vehicle.chassisNo || '________________'}</strong></p>);
      result.push(<dl key="vehicle" className="lut-vehicle-facts"><div><dt>Date/Month/Year of Manufacture in the PSIC</dt><dd>As per the COC / Registration document / PPSR : <strong>{displayMonthYear(vehicle.manufacturingMonthYear) || '—'}</strong></dd></div><div><dt>Engine / Motor Capacity</dt><dd>As per COC / Registration document / Specification : <strong>{cc ? `${cc} CC` : '—'}</strong></dd></div></dl>);
      result.push(<h3 key="declare" className="lut-declare">I further declare:</h3>);
      result.push(<p key="lut-declaration" className="lut-declaration">{LUT_DECLARATION}<strong>{LUT_REFERENCE}</strong>{LUT_DECLARATION_END}</p>);
    } else if (kind === 'noc') {
      const vehicles = vehicle ? [vehicle] : invoice.items.filter(isVehicleItem);
      const buyer = invoice.parties.buyer.name ? invoice.parties.buyer : invoice.parties.consignee;
      const destination = invoice.routing.portOfDischarge || 'the destination country';
      result.push(<div key="noc-date" className="noc-date">{date}</div>);
      result.push(<div key="noc-to" className="noc-addressee"><p>TO,</p><strong>{buyer.name}</strong><p>{buyer.address}</p></div>);
      result.push(<p key="noc-subject" className="noc-subject">Subject: No Objection Certificate (NOC) – Vehicle Export &amp; Registration Cancellation</p>);
      result.push(<p key="noc-intro" className="noc-paragraph">This is to certify that the following {vehicles.length === 1 ? 'vehicle has' : 'vehicles have'} been sold and exported by <strong>{invoice.parties.exporter.name}</strong>, an authorized exporter (Export License No. AM PPL 6493B issued by Ministry of Commerce &amp; Industry, Government of India, dated 12/09/2025), to <strong>{buyer.name}</strong> as per Commercial Invoice No. <strong>{invoice.commercialInvoiceNo}</strong> dated <strong>{invoice.commercialInvoiceDate}</strong>{invoice.shippingDetails.shippingBillNo && <> and Shipping Bill No. <strong>{invoice.shippingDetails.shippingBillNo}</strong>{invoice.shippingDetails.shippingBillDate && <> dated <strong>{invoice.shippingDetails.shippingBillDate}</strong></>}</>}.</p>);
      result.push(<div key="noc-vehicles" className="noc-vehicle-list">{vehicles.map((item, index) => <div key={item.id} className="noc-vehicle"><strong>{vehicles.length > 1 ? `Vehicle ${index + 1}: ${item.modelName}` : item.modelName}</strong><ul><li>Vehicle Registration Number (India): <strong>{item.tempRegNo || '—'}</strong></li><li>Chassis Number: <strong>{item.chassisNo || '—'}</strong></li><li>Engine Number: <strong>{item.engineNo || '—'}</strong></li><li>Buyer: <strong>{buyer.name}</strong></li></ul></div>)}</div>);
      result.push(<div key="noc-declaration" className="noc-declaration"><p>We further declare that:</p><ol><li>The above-mentioned {vehicles.length === 1 ? 'vehicle has' : 'vehicles have'} been permanently removed from India and exported to {destination}.</li><li>The registration of the said {vehicles.length === 1 ? 'vehicle' : 'vehicles'} in India has been cancelled as per provisions of Section 55(4) of the Motor Vehicles Act, 1988.</li><li>There are no financial dues, liabilities, or objections pending against {vehicles.length === 1 ? 'this vehicle' : 'these vehicles'} in India.</li><li><strong>{invoice.parties.exporter.name}</strong> has no objection to the buyer, <strong>{buyer.name}</strong>, using/registering the said {vehicles.length === 1 ? 'vehicle' : 'vehicles'} in their country.</li></ol></div>);
      result.push(<p key="noc-purpose" className="noc-paragraph">This certificate is issued upon request of the buyer for their official use.</p>);
      result.push(<div key="noc-closing" className="noc-closing"><p>Yours faithfully,</p><p>For <strong>{invoice.parties.exporter.name}</strong></p><div className="noc-signature-space" /><strong>{(company.signatoryTitle || 'Authorized Signatory').toUpperCase()}</strong></div>);
    } else {
      const vehicles = invoice.items.filter(isVehicleItem);
      result.push(<div key="bc-date" className="bc-date"><strong>DATE: {date}</strong></div>);
      result.push(<section key="bc-applicant" className="bc-section"><h3>APPLICANT DETAILS</h3><dl className="bc-detail-grid"><div><dt>NAME</dt><dd>: {invoice.parties.consignee.name}</dd></div><div><dt>ADDRESS</dt><dd>: <span className="whitespace-pre-line">{invoice.parties.consignee.address}</span></dd></div></dl></section>);
      result.push(<section key="bc-shipment" className="bc-section"><h3>SHIPMENT DETAILS</h3><dl className="bc-detail-grid"><div><dt>PROFORMA INVOICE</dt><dd>: {invoice.proformaNo} &nbsp; DT: {invoice.proformaDate}</dd></div><div><dt>COMMERCIAL INVOICE</dt><dd>: {invoice.commercialInvoiceNo} &nbsp; DT: {invoice.commercialInvoiceDate}</dd></div><div><dt>BILL OF LADING</dt><dd>: {invoice.shippingDetails.blNo || '—'} &nbsp; DT: {invoice.shippingDetails.blDate || '—'}</dd></div><div><dt>PORT OF LOADING</dt><dd>: {invoice.routing.portOfLoading}</dd></div><div><dt>OCEAN VESSEL</dt><dd>: {[invoice.shippingDetails.vesselName, invoice.shippingDetails.voyageNo].filter(Boolean).join(' / ') || '—'}</dd></div><div><dt>PAYMENT TERMS</dt><dd>: {invoice.routing.paymentTerms}</dd></div><div><dt>INCOTERM</dt><dd>: {invoice.routing.incoterms}</dd></div></dl></section>);
      result.push(<section key="bc-payment" className="bc-section"><h3>PAYMENT EFFECTED THROUGH LETTER OF CREDIT MENTIONED BELOW</h3><dl className="bc-detail-grid"><div><dt>VALUE - CFR</dt><dd>: {formatCurrency(totals.cnfTotal, invoice.currencySymbol)} {invoice.currency}</dd></div><div><dt>LETTER OF CREDIT NUMBER</dt><dd>: {invoice.lcDetails?.lcNo || '—'} &nbsp; DT: {invoice.lcDetails?.lcDate || '—'}</dd></div><div><dt>ISSUING BANK</dt><dd>: {invoice.lcDetails?.issuingBank || '—'}</dd></div></dl></section>);
      result.push(...vehicles.map((item, index) => <section key={item.id} className="bc-vehicle"><h3>VEHICLE {String(index + 1).padStart(2, '0')}: {item.units} {item.units === 1 ? 'UNIT' : 'UNITS'} OF {item.modelName}</h3><dl className="bc-detail-grid"><div><dt>CHASSIS NUMBER</dt><dd>: {item.chassisNo || '—'}</dd></div><div><dt>ENGINE NUMBER</dt><dd>: {item.engineNo || '—'}</dd></div><div><dt>COLOUR</dt><dd>: {item.colour || '—'}</dd></div></dl></section>));
      result.push(<section key="bc-certification" className="bc-certification"><h3>We hereby certify and confirm the following:</h3><ol><li>Pre-Shipment Inspection / Export Inspection Certificate has been issued by BUREAU VERITAS.</li><li>The Certificate of Registration of the motor vehicle described herein has been issued without any alterations, and the month and year of manufacture of the said vehicle, at the time of shipment, is NOT MORE THAN 03 YEARS OLD from the date of manufacture.</li><li>All bank charges related to the advising bank, incurred outside Sri Lanka, have been settled in full.</li></ol></section>);
    }
    if (kind !== 'noc') result.push(kind === 'lou' ? <div className="lut-signature" key="signatures"><p>Name: {LUT_SIGNER}</p><p>Designation: {company.signatoryTitle || 'Authorized Signatory'}</p><p>Date: {date}</p><p className="lut-seal-label">Company seal:</p><div className="lut-seal-space">{company.sealImage && <img className="document-seal-image" src={company.sealImage.dataUrl} alt="Company seal and signature" />}</div></div> : <div className="support-signatures" key="signatures"><div><p>For <strong>{invoice.parties.exporter.name}</strong></p><div className="signature-space">{kind === 'beneficiary' && company.sealImage && <img className="document-seal-image" src={company.sealImage.dataUrl} alt="Company seal and signature" />}</div><p>{company.signatory}</p><strong>{(company.signatoryTitle || 'Authorized Signatory').toUpperCase()}</strong><p>Date: {date}</p></div></div>);
    return result;
  }, [invoice, vehicle, kind, settings, company, date]);

  useLayoutEffect(() => {
    let active = true; setReady(false); onReady(id, false);
    async function layout() {
      if (!probe.current) return;
      await stationeryReady(probe.current);
      if (!active || !probe.current) return;
      const root = probe.current;
      const sheet = root.querySelector<HTMLElement>('.invoice-sheet')!;
      const css = getComputedStyle(sheet);
      const capacity = sheet.getBoundingClientRect().height - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) - root.querySelector('header')!.getBoundingClientRect().height - root.querySelector('footer')!.getBoundingClientRect().height - root.querySelector('[data-support-title]')!.getBoundingClientRect().height - 6;
      const heights = [...root.querySelectorAll('[data-support-block]')].map(el => el.getBoundingClientRect().height);
      const result: ReactNode[][] = [[]]; let used = 0;
      blocks.forEach((block, index) => { if (used + heights[index] > capacity && result[result.length - 1].length) { result.push([]); used = 0; } result[result.length - 1].push(block); used += heights[index]; });
      setPages(result); setReady(true); onReady(id, true);
    }
    void layout(); return () => { active = false; };
  }, [blocks, settings, id, onReady]);

  const heading = <div className={`support-title ${kind === 'lou' ? 'lut-title' : kind === 'noc' ? 'noc-title' : kind === 'beneficiary' ? 'bc-title' : ''}`} data-support-title><h2>{kind === 'noc' ? 'CANCELLATION OF CERTIFICATE LETTER / NO OBJECTION LETTER' : title}</h2></div>;
  return <div className="reference-invoice supporting-document" style={style} data-layout-ready={ready}>
    <div className="invoice-measure no-print" ref={probe} aria-hidden="true"><div className="invoice-sheet"><Letterhead invoice={invoice} settings={settings} />{heading}<div className="support-body">{blocks.map((block, index) => <div data-support-block key={index}>{block}</div>)}</div><PageFooter page={1} total={1} settings={settings} showPageNumber={kind === 'beneficiary'} /></div></div>
    {pages.map((page, index) => <article className="invoice-sheet" key={index} aria-label={`${title} page ${index + 1} of ${pages.length}`}><div className="invoice-page-main">{invoiceReadiness(invoice).length > 0 && <div className="draft-watermark">DRAFT - FOR REVIEW</div>}<Letterhead invoice={invoice} settings={settings} />{kind === 'beneficiary' && index > 0 ? null : heading}<div className="support-body">{page.map((block, i) => <div data-support-block key={i}>{block}</div>)}</div></div><PageFooter page={index + 1} total={pages.length} settings={settings} showPageNumber={kind === 'beneficiary'} /></article>)}
  </div>;
}
