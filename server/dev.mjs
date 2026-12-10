// Local stand-in for the Edge Function: node --env-file=.env.local server/dev.mjs  (npm run dev:ai)
import http from "node:http";
import { handler } from "../supabase/functions/ai-command/handler.js";
const PORT = Number(process.env.AI_PORT || 8787);
http.createServer({ maxHeaderSize: 64 * 1024 }, async (req, res) => {
  if (!req.url?.startsWith("/api/ai-command")) { res.writeHead(404).end(); return; }
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 100000) { res.writeHead(413).end(); return; } chunks.push(c); }
  const hasBody = !["GET", "HEAD"].includes(req.method);
  const r = await handler(new Request("http://localhost" + req.url, { method: req.method, headers: Object.fromEntries(["content-type", "authorization", "apikey"].filter((h) => req.headers[h]).map((h) => [h, String(req.headers[h])])), body: hasBody ? Buffer.concat(chunks) : undefined }));
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, () => console.log(`AI dev server on http://localhost:${PORT}  (Gemini key ${process.env.GEMINI_API_KEY ? "loaded" : "MISSING"})`));
