// Supabase Edge Function entry. Deploy: supabase functions deploy ai-command
// Secrets:  supabase secrets set GEMINI_API_KEY=... ALLOWED_ORIGIN=https://your-app.example
// JWT verification stays ON by default; Phase 7 sends the user's session token.
import { handler } from "./handler.js";
Deno.serve(handler);
