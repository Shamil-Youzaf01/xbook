import { ExportCase } from '../types/exportTypes';

export function invoiceDetailRows(invoice: ExportCase) {
  const proforma = invoice.stage === 'PROFORMA';
  const shipping = invoice.shippingDetails;
  return [
    { id: 'proforma', label: 'PROFORMA INVOICE / DATE', value: `${invoice.proformaNo} / ${invoice.proformaDate}` },
    ...(!proforma ? [{ id: 'commercial', label: 'COMMERCIAL INVOICE / DATE', value: `${invoice.commercialInvoiceNo} / ${invoice.commercialInvoiceDate}` }] : []),
    { id: 'gst', label: 'GST', value: invoice.parties.exporter.gst },
    { id: 'loading', label: 'PORT OF LOADING', value: invoice.routing.portOfLoading },
    { id: 'discharge', label: 'PORT OF DISCHARGE', value: invoice.routing.portOfDischarge },
    { id: 'origin', label: 'COUNTRY OF ORIGIN OF GOODS', value: invoice.routing.countryOfOrigin },
    { id: 'payment', label: 'PAYMENT TERMS', value: invoice.routing.paymentTerms },
    { id: 'incoterms', label: 'INCOTERMS', value: invoice.routing.incoterms },
    { id: 'partial', label: 'PARTIAL SHIPMENT', value: invoice.routing.partialShipment },
    { id: 'transhipment', label: 'TRANSHIPMENT', value: invoice.routing.transhipment },
    ...(!proforma ? [
      { id: 'lc', label: 'LC NO / DATE', value: [invoice.lcDetails?.lcNo, invoice.lcDetails?.lcDate].filter(Boolean).join(' / ') },
      { id: 'bl', label: 'BL NO / DATE', value: [shipping.blNo, shipping.blDate].filter(Boolean).join(' / ') },
      { id: 'vessel', label: 'VESSEL NAME / VOYAGE', value: [shipping.vesselName, shipping.voyageNo].filter(Boolean).join(' / ') },
      { id: 'container', label: 'CONTAINER NO / SEAL', value: [shipping.containerNo, shipping.sealNo].filter(Boolean).join(' / ') },
      { id: 'shippingBill', label: 'SHIPPING BILL / DATE', value: [shipping.shippingBillNo, shipping.shippingBillDate].filter(Boolean).join(' / ') },
      ...(invoice.stage === 'FINAL' ? [{ id: 'shipmentDate', label: 'SHIPMENT DATE', value: shipping.shipmentDate || '' }] : []),
    ] : []),
  ];
}
