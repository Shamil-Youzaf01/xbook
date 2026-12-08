import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };

export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [help, setHelp] = useState(false);
  const [installed, setInstalled] = useState(() => window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
  useEffect(() => {
    const before = (event: Event) => { event.preventDefault(); setPrompt(event as InstallEvent); };
    const done = () => { setInstalled(true); setHelp(false); };
    window.addEventListener('beforeinstallprompt', before); window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', before); window.removeEventListener('appinstalled', done); };
  }, []);
  if (installed) return null;
  return <><button type="button" className="install-app-button secondary-button" onClick={async () => { if (prompt) { await prompt.prompt(); await prompt.userChoice; setPrompt(null); } else setHelp(true); }}><Download size={15} /><span>Install app</span></button>{help && <div className="modal-backdrop"><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="install-title"><div className="section-heading"><h2 id="install-title">Xbook on your home screen</h2><button className="icon-button" type="button" aria-label="Close installation help" onClick={() => setHelp(false)}><X /></button></div><p>Install directly from your browser. No app store or APK download is needed.</p><ol className="install-steps"><li><strong>Android:</strong> open Xbook in Chrome, tap the ⋮ menu, then Install app or Add to Home screen.</li><li><strong>iPhone:</strong> open Xbook in Safari, tap Share, then Add to Home Screen. Enable Open as Web App if offered.</li><li><strong>Computer:</strong> use your browser’s install icon or menu.</li></ol><p className="muted">Use the secure HTTPS address from Render. You still need an internet connection to load or save cloud invoices. Scanning stays on your device.</p></section></div>}</>;
}
