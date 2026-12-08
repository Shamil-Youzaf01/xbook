import React, { useEffect, useRef, useState } from 'react';
import { 
  X, 
  UploadCloud, 
  Sparkles, 
  CheckCircle2, 
  AlertTriangle, 
  FileText, 
  ArrowRight,
  RefreshCw,
  Eye
} from 'lucide-react';
import { ExportCase, VehicleItem, isVehicleItem } from '../types/exportTypes';
import { splitEngineDetails } from '../utils/engineDetails';
import { validateChassisNumber, checkDuplicates } from '../utils/vinValidator';

interface DocumentExtractorModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentCase: ExportCase;
  onAddExtractedVehicle: (vehicle: VehicleItem) => void;
}

export const DocumentExtractorModal: React.FC<DocumentExtractorModalProps> = ({
  isOpen,
  onClose,
  currentCase,
  onAddExtractedVehicle,
}) => {

  const scanController = useRef<AbortController | null>(null);
  useEffect(() => () => scanController.current?.abort(), []);
  const [isExtracting, setIsExtracting] = useState(false);
  const [ocrText, setOcrText] = useState('');
  const [ocrProgress, setOcrProgress] = useState('Preparing OCR...');
  const [extractionError, setExtractionError] = useState('');
  const [itemType, setItemType] = useState<VehicleItem['itemType']>('motorcycle');

  const [documentPreviewUrl, setDocumentPreviewUrl] = useState<string | null>(null);
  const [sourceDocName, setSourceDocName] = useState('No document uploaded');
  const [extractedNote, setExtractedNote] = useState<string>('Upload a source document, then verify every extracted field before inserting it.');

  // Editable fields in verification column
  const [make, setMake] = useState(''); const [modelName, setModelName] = useState(''); const [mfgYear, setMfgYear] = useState('');
  const [chassisNo, setChassisNo] = useState(''); const [engineNo, setEngineNo] = useState(''); const [colour, setColour] = useState('');
  const [cc, setCc] = useState(''); const [engineType, setEngineType] = useState(''); const [hsnCode, setHsnCode] = useState(''); const [netWeight, setNetWeight] = useState('');
  const [grossWeight, setGrossWeight] = useState(''); const [unitRate, setUnitRate] = useState(''); const [freight, setFreight] = useState('');
  useEffect(() => { const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); }; window.addEventListener('keydown', close); return () => window.removeEventListener('keydown', close); }, [onClose]);

  const vinCheck = validateChassisNumber(chassisNo);
  const isDuplicate = currentCase.items
    .filter(isVehicleItem)
    .some((v) => v.chassisNo.trim().toUpperCase() === chassisNo.trim().toUpperCase());

  // Scans stay on this device; only staff-confirmed vehicle fields are saved.
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || isExtracting) return;
    if (file.size > 10 * 1024 * 1024) { setExtractionError('Choose a document smaller than 10 MB.'); return; }
    if (!/^(image\/(png|jpeg|webp)|application\/pdf)$/.test(file.type) && !/\.(png|jpe?g|webp|pdf)$/i.test(file.name)) { setExtractionError('Choose a PNG, JPEG, WebP image or PDF.'); return; }
    setSourceDocName(file.name); setIsExtracting(true); setExtractionError('');
    setOcrText(''); setDocumentPreviewUrl(null); setOcrProgress('Loading Tesseract...');
    setMake(''); setModelName(''); setMfgYear(''); setChassisNo(''); setEngineNo('');
    setColour(''); setCc(''); setEngineType(''); setHsnCode(''); setNetWeight('');
    setGrossWeight(''); setUnitRate(''); setFreight(''); setItemType('other');
    const controller = new AbortController();
    scanController.current = controller;
    try {
      const source = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('The file could not be read.')); reader.readAsDataURL(file); });
      if (controller.signal.aborted) return;
      setDocumentPreviewUrl(source);
      const { scanRc } = await import('../utils/browserOcr');
      const result = await scanRc(file, setOcrProgress, controller.signal);
      if (controller.signal.aborted) return;
      setOcrText(result.text);
      const d = result.fields;
      setItemType(d.itemType); setMake(d.make); setModelName(d.modelName);
      setMfgYear(d.manufacturingMonthYear); setChassisNo(d.chassisNo); setEngineNo(d.engineNo);
      setColour(d.colour);
      const engine = splitEngineDetails(d.cc, d.fuelType ? `${d.fuelType} ENGINE` : '');
      setCc(engine.cc); setEngineType(engine.engineType);
      setExtractedNote('Scanned on your device with Tesseract. Check every field against the original. Missing fields must be entered manually.');
      if (!result.text.trim()) setExtractionError('No readable text found. Try a sharper, well-lit scan or enter the details manually.');
    } catch (error) {
      if (controller.signal.aborted) return;
      setExtractionError(error instanceof Error ? error.message : 'Scanning failed. Try a clearer image or enter the vehicle details manually.');
    } finally { setIsExtracting(false); }
  };

  const handleConfirmVerification = () => {
    const rateNum = parseFloat(unitRate) || 0;
    const freightNum = parseFloat(freight) || 0;
    const netNum = parseFloat(netWeight) || 0;
    const grossNum = parseFloat(grossWeight) || 0;

    const newVehicle: VehicleItem = {
      id: `v-ext-${Date.now()}`,
      itemType,
      make: make.trim().toUpperCase(),
      modelName: modelName.trim().toUpperCase(),
      manufacturingMonthYear: mfgYear.trim(),
      chassisNo: chassisNo.trim().toUpperCase(),
      engineNo: engineNo.trim().toUpperCase(),
      colour: colour.trim().toUpperCase(),
      ...splitEngineDetails(cc, engineType),
      hsnCode: hsnCode.trim(),
      units: 1,
      unitRate: rateNum,
      freight: freightNum,
      amount: rateNum,
      netWeight: netNum,
      grossWeight: grossNum,
      isVerified: true,
    };

    onAddExtractedVehicle(newVehicle);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
      <div role="dialog" aria-modal="true" aria-labelledby="extractor-title" className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 id="extractor-title" className="text-base font-bold text-slate-900">
                Document Extraction & Human Verification Screen
              </h3>
              <p className="text-xs text-slate-500">
                Mandatory rule: Staff verifies engine & chassis side-by-side with source scan before inserting into invoice
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="cursor-pointer flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 shadow-xs">
              <UploadCloud className="w-3.5 h-3.5 text-blue-600" />
              <span>Upload New RC / Scan</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                disabled={isExtracting}
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            <button
              onClick={onClose}
              aria-label="Close document extraction"
              className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Side-by-Side Verification Content */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-hidden">
          
          {/* LEFT: SOURCE DOCUMENT PREVIEW */}
          <div className="flex flex-col bg-slate-100 p-4 overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                Original Document Scan
              </span>
              <span className="text-[11px] text-slate-500 truncate max-w-[200px]">
                {sourceDocName}
              </span>
            </div>

            <div className="flex-1 bg-white border border-slate-300 rounded-lg p-2 shadow-inner flex items-center justify-center overflow-hidden min-h-[350px]">
              {documentPreviewUrl ? (
                documentPreviewUrl.startsWith('data:application/pdf') ? (
                  <iframe
                    src={documentPreviewUrl}
                    className="w-full h-full min-h-[400px] border-0"
                    title="Source PDF"
                  />
                ) : (
                  <img
                    src={documentPreviewUrl}
                    alt="Document Scan"
                    className="max-w-full max-h-full object-contain"
                  />
                )
              ) : (
                <div className="text-center p-6 text-slate-400">
                  <FileText className="w-12 h-12 mx-auto mb-2 opacity-50" />
                  <p className="text-xs">No scan preview available</p>
                </div>
              )}
            </div>

            {ocrText && <details className="mt-3 text-xs"><summary>Recognized text</summary><pre className="whitespace-pre-wrap mt-2 select-text">{ocrText}</pre></details>}
            <div className="mt-3 p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-[11px] text-blue-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                {extractedNote} Inspect the chassis engraving against the RC book text to avoid customs hold.
              </span>
            </div>
          </div>

          {/* RIGHT: EXTRACTED FIELDS & HUMAN VERIFICATION */}
          <div className="flex flex-col bg-white p-5 overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                Extracted Fields & Verification
              </span>
              <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Staff Review Active
              </span>
            </div>

            {isExtracting ? (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-500 py-12">
                <RefreshCw className="w-8 h-8 animate-spin text-blue-600 mb-3" />
                <p className="text-xs font-semibold">Scanning with Tesseract on your device...</p>
                <p className="text-[11px] text-slate-400 mt-1">{ocrProgress}</p>
              </div>
            ) : (
              <div className="space-y-3.5 text-xs">
                {extractionError && <div role="alert" className="p-2.5 bg-red-50 border border-red-300 rounded-lg text-red-800">{extractionError}</div>}
                
                {/* Duplicate / VIN Warnings */}
                {isDuplicate && (
                  <div className="p-2.5 bg-red-50 border border-red-300 rounded-lg text-red-800 text-[11px] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    <span><strong>Duplicate Chassis:</strong> VIN {chassisNo} is already present in this case!</span>
                  </div>
                )}

                {vinCheck.warnings.length > 0 && (
                  <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-lg text-amber-800 text-[11px] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{vinCheck.warnings[0]}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <label className="col-span-2 block text-[11px] font-semibold text-slate-700">Vehicle category
                    <select value={itemType} onChange={event => setItemType(event.target.value as VehicleItem['itemType'])} className="mt-1 w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg">
                      <option value="motorcycle">Motorcycle</option><option value="scooter">Scooter</option><option value="car">Car</option><option value="commercial">Commercial vehicle</option><option value="tractor">Tractor</option><option value="other">Other vehicle</option>
                    </select>
                  </label>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Make (Manufacturer)
                    </label>
                    <input
                      type="text"
                      value={make}
                      onChange={(e) => setMake(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Model Name
                    </label>
                    <input
                      type="text"
                      value={modelName}
                      onChange={(e) => setModelName(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 font-semibold"
                    />
                  </div>

                  <div className="col-span-2">
                    <div className="flex justify-between items-center mb-0.5">
                      <label className="text-[11px] font-semibold text-slate-700">
                        Chassis Number (VIN) *
                      </label>
                      <span className={`text-[10px] font-mono ${vinCheck.isValidVin17 ? 'text-emerald-600 font-bold' : 'text-amber-600'}`}>
                        {chassisNo.length} Chars {vinCheck.isValidVin17 ? '(Valid 17-char VIN)' : ''}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={chassisNo}
                      onChange={(e) => setChassisNo(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-blue-400 bg-blue-50/30 rounded-lg focus:ring-2 focus:ring-blue-600 font-mono font-bold uppercase tracking-wider"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Engine Number *
                    </label>
                    <input
                      type="text"
                      value={engineNo}
                      onChange={(e) => setEngineNo(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 font-mono font-bold uppercase tracking-wider"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Mfg Month & Year
                    </label>
                    <input
                      type="text"
                      value={mfgYear}
                      onChange={(e) => setMfgYear(e.target.value)}
                      placeholder="MM-YYYY"
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Vehicle Colour
                    </label>
                    <input
                      type="text"
                      value={colour}
                      onChange={(e) => setColour(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 uppercase"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      CC
                    </label>
                    <input
                      type="text"
                      value={cc}
                      onChange={(e) => setCc(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Engine type</label>
                    <input type="text" value={engineType} onChange={e => setEngineType(e.target.value)} className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600" />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      HSN Code
                    </label>
                    <input
                      type="text"
                      value={hsnCode}
                      onChange={(e) => setHsnCode(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-600 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Net Wt (KG)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={netWeight}
                      onChange={(e) => setNetWeight(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Gross Wt (KG)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={grossWeight}
                      onChange={(e) => setGrossWeight(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Unit Rate (US $)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={unitRate}
                      onChange={(e) => setUnitRate(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Freight (US $)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={freight}
                      onChange={(e) => setFreight(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="pt-4 mt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmVerification}
                    disabled={isExtracting || !documentPreviewUrl || isDuplicate || !make.trim() || !modelName.trim() || !chassisNo.trim() || !engineNo.trim() || !hsnCode.trim() || Number(netWeight) < 0 || Number(grossWeight) < Number(netWeight) || Number(unitRate) < 0 || Number(freight) < 0}
                    className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 rounded-lg shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirm & Insert Vehicle into Case</span>
                  </button>
                </div>

              </div>
            )}
          </div>

        </div>

      </div>
    </div>
  );
};
