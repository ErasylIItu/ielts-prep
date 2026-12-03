// App-wide configuration.
//
// AI_PROXY_URL: address of the Cloudflare Worker from /server (no trailing slash), e.g.
//   'https://ielts-prep-ai.<your-subdomain>.workers.dev'
// When it is set, everyone can use the AI features without their own Gemini key:
// the Worker adds the owner's key on the server side. Leave '' to require a personal key.
export const AI_PROXY_URL = 'https://ielts-prep-ai.prep-aapp.workers.dev';

// Accounts and sync between devices (optional for students): Supabase project.
// The publishable key is meant to be public; every row is protected by row level security
// (a signed-in student can read and change only their own rows). Leave SUPABASE_URL '' to hide accounts.
export const SUPABASE_URL = 'https://gqvkuhgvzpudzwpsjxjv.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_zAZQdmWcRekqvifVsNeNyw_Malst6kl';

// The app owner's Google account(s): signed in with it, Settings shows the AI setup on any device.
// Only SHA-256 hashes of the lower-case email are stored, so the address itself is not in the public code.
export const OWNER_EMAIL_SHA256 = ['aeec68cb93c56f02891b7bb40c18484987240a010ac9c01adf091f2ae0878dc3'];
