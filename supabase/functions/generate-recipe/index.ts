import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405);

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json({ error: 'Connectez-vous pour générer une recette.' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const authClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authorization } },
  });

  const { data: { user }, error: authError } = await authClient.auth.getUser();
  if (authError || !user) return json({ error: 'Session invalide. Reconnectez-vous.' }, 401);

  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) return json({ error: 'La clé Gemini n’est pas encore configurée côté serveur.' }, 503);

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return json({ error: 'Requête invalide.' }, 400);
  }

  const brief = String(input.brief || '').trim().slice(0, 1200);
  const volume = Number(input.volume_l);
  const abv = Number(input.abv);
  const bitterness = String(input.bitterness || 'moyenne');

  if (!brief || brief.length < 5 || !Number.isFinite(volume) || volume < 5 || volume > 100 || !Number.isFinite(abv) || abv < 2 || abv > 15) {
    return json({ error: 'Ajoutez une description et vérifiez le volume (5–100 L) et le degré (2–15 %).' }, 400);
  }

  const prompt = `Imagine une recette de bière artisanale originale selon ces préférences : ${JSON.stringify({
    description: brief,
    style: String(input.style || 'libre'),
    volume_l: volume,
    abv,
    bitterness,
  })}. Réponds uniquement avec un objet JSON complet. Toutes les valeurs doivent être réalistes pour un brassage amateur, en litres. Utilise des ingrédients classiques ou appropriés. Les champs de texte doivent être en français.`;

  const recipeSchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      title: { type: 'string' },
      generated_name: { type: 'string' },
      style: { type: 'string' },
      volume_l: { type: 'number' },
      abv: { type: 'number' },
      og: { type: 'string' },
      fg: { type: 'string' },
      ibu: { type: 'number' },
      color: { type: 'string' },
      description: { type: 'string' },
      water: {
        type: 'object',
        additionalProperties: false,
        properties: {
          mash_l: { type: 'number' },
          sparge_l: { type: 'number' },
          total_l: { type: 'number' },
          notes: { type: 'string' },
        },
        required: ['mash_l', 'sparge_l', 'total_l', 'notes'],
      },
      ingredients: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string' },
            amount: { type: 'string' },
            unit: { type: 'string' },
          },
          required: ['name', 'amount', 'unit'],
        },
      },
      steps: { type: 'array', items: { type: 'string' } },
      fermentation: { type: 'string' },
    },
    required: ['title', 'generated_name', 'style', 'volume_l', 'abv', 'og', 'fg', 'ibu', 'color', 'description', 'water', 'ingredients', 'steps', 'fermentation'],
  };

  try {
    const model = Deno.env.get('GEMINI_MODEL') || 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: 'application/json',
          responseSchema: recipeSchema,
        },
      }),
    });

    const raw = await response.text();
    if (!response.ok) {
      console.error('Gemini provider error', response.status, raw);
      return json({ error: 'Le service Gemini ne répond pas. Vérifiez la clé et les quotas.' }, 502);
    }

    const result = JSON.parse(raw);
    const content = result.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text || '')
      .join('')
      .trim();

    if (!content) return json({ error: 'La réponse Gemini était vide. Réessayez.' }, 502);

    const recipe = JSON.parse(content);
    return json({ recipe });
  } catch (error) {
    console.error('Recipe generation failed', error);
    return json({ error: 'Erreur pendant la génération. Réessayez plus tard.' }, 500);
  }
});
