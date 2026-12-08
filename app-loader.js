(async () => {
  const response = await fetch('app.js', { cache: 'no-store' });
  if (!response.ok) throw new Error(`Impossible de charger app.js (${response.status})`);
  let source = await response.text();
  source = source
    .replace('let supabase = null;', 'let supabaseClient = null;').replace(/(?<![.\\w])supabase(?=\\.)/g, 'supabaseClient');
    .replaceAll('supabase.', 'supabaseClient.')
 .replace('supabaseClient = window.supabase.createClient', 'supabaseClient = window.supabase.createClient');
  (0, eval)(source);
})();
