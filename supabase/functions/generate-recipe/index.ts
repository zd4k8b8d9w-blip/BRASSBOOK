import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405);
  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'Connectez-vous pour générer une recette.' }, 401);
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const authClient = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await authClient.auth.getUser();
  if (authError || !user) return json({ error: 'Session invalide. Reconnectez-vous.' }, 401);
  const apiKey = Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) return json({ error: 'La clé IA n’est pas encore configurée côté serveur.' }, 503);

  let input: Record<string, unknown>;
  try { input = await req.json(); } catch { return json({ error: 'Requête invalide.' }, 400); }
  const brief = String(input.brief || '').trim().slice(0, 1200);
  const volume = Number(input.volume_l);
  const abv = Number(input.abv);
  if (!brief || brief.length < 5 || !Number.isFinite(volume) || volume < 5 || volume > 100 || !Number.isFinite(abv) || abv < 2 || abv > 15) {
    return json({ error: 'Ajoutez une description et vérifiez le volume (5–100 L) et le degré (2–15 %).' }, 400);
  }
  const userPrompt = `Imagine une recette de bière artisanale originale selon ces préférences : ${JSON.stringify({ description: brief, style: String(input.style || 'libre'), volume_l: volume, abv_percent: abv, bitterness: String(input.bitterness || 'équilibrée') })}. Génère une proposition cohérente, précise et entièrement en français. Nommer la bière de façon évocatrice. Pour les ingrédients, utiliser des ingrédients réels et des quantités adaptées au volume. Calculer des volumes d'eau plausibles en expliquant les hypothèses, sans prétendre à une exactitude garantie. Inclure les ajouts de houblon avec leur moment/durée. Détailler empâtage, rinçage, ébullition, refroidissement, fermentation et conditionnement. Réponds uniquement avec un objet JSON respectant la structure demandée. Toute recette demeure une estimation à faire vérifier par le brasseur.`;
  const schema = {
    type: 'object', additionalProperties: false,
    properties: {
      title: { type: 'string' }, generated_name: { type: 'string' }, style: { type: 'string' }, volume_l: { type: 'number' }, abv: { type: 'number' }, og: { type: 'string' }, fg: { type: 'string' }, ibu: { type: 'number' }, color: { type: 'string' }, description: { type: 'string' },
      water: { type: 'object', additionalProperties: false, properties: { mash_l: { type: 'number' }, sparge_l: { type: 'number' }, total_l: { type: 'number' }, notes: { type: 'string' } }, required: ['mash_l','sparge_l','total_l','notes'] },
      ingredients: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { name: { type: 'string' }, amount: { type: 'string' }, unit: { type: 'string' } }, required: ['name','amount','unit'] } },
      steps: { type: 'array', items: { type: 'string' } }, fermentation: { type: 'string' }
    }, required: ['title','generated_name','style','volume_l','abv','og','fg','ibu','color','description','water','ingredients','steps','fermentation']
  };
  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: Deno.env.get('OPENAI_MODEL') || 'gpt-4o-mini', temperature: 0.7, response_format: { type: 'json_schema', json_schema: { name: 'beer_recipe', strict: true, schema } }, messages: [ { role: 'system', content: 'Tu es un assistant de formulation pour le brassage amateur. Propose des recettes prudentes et cohérentes. N’invente pas de garanties de résultat. Mentionne les hypothèses et avertissements de sécurité dans les étapes ou notes.' }, { role: 'user', content: userPrompt } ] })
    });
    if (!response.ok) { console.error('AI provider error', response.status, await response.text()); return json({ error: 'Le service IA ne répond pas. Réessayez plus tard.' }, 502); }
    const result = await response.json();
    const content = result.choices?.[0]?.message?.content;
    if (!content) return json({ error: 'La réponse IA était vide. Réessayez.' }, 502);
    const recipe = JSON.parse(content);
    return json({ recipe });
  } catch (error) {
    console.error('Recipe generation failed', error);
    return json({ error: 'Erreur pendant la génération. Réessayez plus tard.' }, 500);
  }
});
