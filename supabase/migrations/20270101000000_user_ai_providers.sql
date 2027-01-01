-- BYOK (Bring Your Own Key) encrypted AI provider settings per user.
-- Raw encrypted_api_key is only read/written server-side by Edge Functions (service_role).

CREATE TABLE IF NOT EXISTS public.user_ai_providers (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('gemini', 'openai', 'groq', 'nvidia', 'openrouter', 'custom')),
  model text NOT NULL DEFAULT '',
  base_url text NOT NULL DEFAULT '',
  encrypted_api_key text NOT NULL,
  api_key_last4 text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_ai_providers ENABLE ROW LEVEL SECURITY;

-- Deny direct browser reads/writes of encrypted credentials.
REVOKE ALL ON public.user_ai_providers FROM anon, authenticated;
GRANT ALL ON public.user_ai_providers TO service_role;
