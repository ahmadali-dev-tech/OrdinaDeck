// Supabase Edge Function entry. Deploy: supabase functions deploy ai-command
// Supports per-user BYOK keys (Gemini, OpenAI, Groq, NVIDIA NIM, OpenRouter, Custom)
// with optional server fallback via GEMINI_API_KEY.
import { handler } from "./handler.js";
import { loadUserAiConfig } from "../_shared/ai-byok.ts";

Deno.serve((req) => handler(req, { loadUserAiConfig }));
