(async () => {
  if (!window.supabase) {
    try {
      const module = await import('https://esm.sh/@supabase/supabase-js@2');
      window.supabase = { createClient: module.createClient };
    } catch (error) {
      console.error('Chargement de Supabase impossible:', error);
      const notice = document.querySelector('#setup-notice');
      if (notice) notice.hidden = false;
      return;
    }
  }

  const response = await fetch('app.js', { cache: 'no-store' });
  if (!response.ok) throw new Error(`Impossible de charger app.js (${response.status})`);
  let source = await response.text();
  source = source
    .replace('let supabase = null;', 'let supabaseClient = null;')
    .replace(/(?<![.\\w])supabase(?=\\.)/g, 'supabaseClient');
  (0, eval)(source);
})();
