(async () => {
  const response = await fetch('app.js', { cache: 'no-store' });
  let source = await response.text();
  source = source
    .replaceAll('window.supabase', 'window.supabaseLib')
    .replaceAll('let supabase = null;', 'let supabaseClient = null;')
    .replaceAll('supabase.', 'supabaseClient.');
  (0, eval)(source);
})();
