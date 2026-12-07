import express, { type RequestHandler } from 'express';
import { initializeDatabase } from './database';
const asyncRoute = (handler: RequestHandler): RequestHandler => (req, res, next) => { Promise.resolve().then(() => handler(req, res, next)).catch(next); };
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { registerPdfExport } from './pdfExport';
import { authStatus, changePassword, clearSessionCookie, createFirstUser, currentUser, login, logout, readState, requireAuth, sessionCookie, writeState } from './authDatabase';
import { validateStoredValue } from './src/utils/stateValidation';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
// Render and Railway terminate HTTPS at their reverse proxy. Trust the first proxy so
// req.protocol reflects X-Forwarded-Proto and same-origin API writes succeed.
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
const production = process.env.NODE_ENV === 'production' || process.argv.includes('--production');
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
});

app.use(express.json({ limit: '25mb' }));
app.get('/health', asyncRoute(async (_req, res) => { try { await authStatus(); return res.json({ status: 'ok' }); } catch { return res.status(503).json({ status: 'database unavailable' }); } }));
app.get('/api/auth/status', asyncRoute(async (_req, res) => res.json({ ...await authStatus(), setupTokenRequired: Boolean(process.env.SETUP_TOKEN) })));
app.post('/api/auth/setup', asyncRoute(async (req, res) => { try { const setupToken = process.env.SETUP_TOKEN; if (setupToken && req.body?.setupToken !== setupToken) return res.status(403).json({ error: 'Invalid setup token.' }); await createFirstUser(String(req.body?.username || ''), String(req.body?.password || '')); return res.status(201).json({ success: true }); } catch (error) { return res.status(400).json({ error: error instanceof Error ? error.message : 'Account setup failed.' }); } }));
app.post('/api/auth/login', asyncRoute(async (req, res) => { const key = req.ip || req.socket.remoteAddress || 'unknown'; const now = Date.now(); const attempt = loginAttempts.get(key); if (attempt && attempt.resetAt > now && attempt.count >= 8) return res.status(429).json({ error: 'Too many sign-in attempts. Try again in 15 minutes.' }); const result = await login(String(req.body?.username || ''), String(req.body?.password || '')); if (!result) { const current = attempt && attempt.resetAt > now ? attempt : { count: 0, resetAt: now + 15 * 60 * 1000 }; current.count += 1; loginAttempts.set(key, current); return res.status(401).json({ error: 'Invalid user ID or password.' }); } loginAttempts.delete(key); res.setHeader('Set-Cookie', sessionCookie(result.token, production)); return res.json({ user: result.user }); }));
app.post('/api/auth/logout', asyncRoute(async (req, res) => { await logout(req); res.setHeader('Set-Cookie', clearSessionCookie(production)); return res.json({ success: true }); }));
app.get('/api/auth/me', asyncRoute(requireAuth), (req, res) => res.json({ user: currentUser(req) }));
app.use('/api', (req, res, next) => { if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) { const origin = req.get('origin'); if (origin && origin !== `${req.protocol}://${req.get('host')}`) return res.status(403).json({ error: 'Invalid request origin.' }); } return void requireAuth(req, res, next).catch(next); });
app.post('/api/auth/change-password', asyncRoute(async (req, res) => { try { if (!await changePassword(currentUser(req)!.id, String(req.body?.currentPassword || ''), String(req.body?.newPassword || ''))) return res.status(400).json({ error: 'Current password is incorrect.' }); res.setHeader('Set-Cookie', clearSessionCookie(production)); return res.json({ success: true }); } catch (error) { return res.status(400).json({ error: error instanceof Error ? error.message : 'Password could not be changed.' }); } }));
app.get('/api/state/:key', asyncRoute(async (req, res) => { const row = await readState(currentUser(req)!.id, req.params.key); return row ? res.json({ value: JSON.parse(row.value), revision: row.revision }) : res.status(404).json({ error: 'No saved value.' }); }));
app.put('/api/state/:key', asyncRoute(async (req, res) => { if (!/^[a-zA-Z0-9_-]{1,100}$/.test(req.params.key)) return res.status(400).json({ error: 'Invalid storage key.' }); const validationError = validateStoredValue(req.params.key, req.body?.value); if (validationError) return res.status(400).json({ error: validationError }); const value = JSON.stringify(req.body?.value); if (!value || Buffer.byteLength(value) > 12 * 1024 * 1024) return res.status(400).json({ error: 'Saved data is too large.' }); const expectedRevision = Number.isInteger(req.body?.revision) ? Number(req.body.revision) : undefined; const revision = await writeState(currentUser(req)!.id, req.params.key, value, expectedRevision); if (revision === null) return res.status(409).json({ error: 'This data changed in another tab. Reload before saving again.' }); return res.json({ success: true, revision }); }));
registerPdfExport(app);

// Gemini Document Extraction Endpoint
app.post('/api/extract-document', async (req, res) => {
  try {
    const { imageBase64, mimeType = 'image/jpeg', documentType = 'vehicle_document' } = req.body;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'imageBase64 is required' });
    }
    if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(mimeType)) return res.status(400).json({ error: 'Upload a PNG, JPEG, WebP, or PDF document.' });
    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64) || Buffer.byteLength(cleanBase64, 'base64') > 10 * 1024 * 1024) return res.status(400).json({ error: 'The document is invalid or exceeds 10 MB.' });

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({ error: 'Automatic extraction is unavailable because GEMINI_API_KEY is not configured. Enter the item manually or configure the key.' });
    }

    const ai = new GoogleGenAI({ apiKey });

    const prompt = `You are an expert Indian automotive customs & RTO document parser.
Analyze this uploaded document (which may be a Temporary Registration Certificate, Form 21 Sale Certificate, RC Book, or Commercial Invoice).
Extract the vehicle or item specifications accurately.

Return strict JSON only matching this schema:
{
  "itemType": "motorcycle" | "scooter" | "car" | "commercial" | "tractor" | "other",
  "make": string (e.g. "CLASSIC LEGENDS PVT LTD", "BAJAJ AUTO LTD", "ROYAL-ENFIELD"),
  "modelName": string (e.g. "USED JAWA 42 BOBBER", "USED KTM DUKE 390", "USED HUNTER 350"),
  "engineNo": string,
  "chassisNo": string (17-char VIN if available),
  "tempRegNo": string,
  "manufacturingMonthYear": string (MM-YYYY format, e.g. "08-2026"),
  "colour": string,
  "cc": string (e.g. "334 CC" or "349.32"),
  "fuelType": string,
  "netWeight": number,
  "grossWeight": number,
  "hsnCode": string (e.g. "87113010" for motorcycles >250cc, "87112010" for scooters/motorcycles <=250cc, "8703" for passenger cars),
  "rate": number (estimated value if present, else 0),
  "freight": number (if present, else 0),
  "confidence": {
    "make": number (0-1),
    "modelName": number (0-1),
    "chassisNo": number (0-1),
    "engineNo": number (0-1),
    "manufacturingMonthYear": number (0-1),
    "colour": number (0-1),
    "cc": number (0-1),
    "hsnCode": number (0-1)
  },
  "rawSummary": string
}`;

    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                data: cleanBase64,
                mimeType,
              },
            },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
      },
    });

    const text = response.text || '{}';
    const parsedData = JSON.parse(text);

    return res.json({
      success: true,
      data: parsedData,
    });
  } catch (error: any) {
    console.warn('AI extraction failed:', error?.message || error);
    return res.status(502).json({ error: 'Automatic extraction failed. Verify the document type and try again, or enter the item manually.' });
  }
});

// Setup Vite in Dev or serve static in Prod
async function startServer() {
  await initializeDatabase();
  if (!production) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, port: PORT, host: '0.0.0.0', hmr: process.env.DISABLE_HMR === 'true' ? false : { port: PORT + 1 } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Request failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(503).json({ error: 'The service is temporarily unavailable. Please try again.' });
  });

  app.listen(PORT, HOST, () => {
    console.log(`Xbook Server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch(() => { console.error('Server startup failed. Check database connectivity and deployment configuration.'); process.exit(1); });
