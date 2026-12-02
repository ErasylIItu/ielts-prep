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
