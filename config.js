// Public browser configuration only. Never put server secrets here.
window.VIDEO_STUDIO_CONFIG = Object.freeze({
  API_BASE: "", // Cloudflare Worker URL, e.g. https://video-studio-api.YOUR-SUBDOMAIN.workers.dev
  SUPABASE_URL: "", // Supabase Project URL
  SUPABASE_ANON_KEY: "" // Supabase anon/publishable key (never service_role)
});
