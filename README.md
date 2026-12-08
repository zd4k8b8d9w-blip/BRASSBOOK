# BrassBook

Application web en français pour les brasseurs amateurs : création de compte, génération de recettes personnalisées par IA, fiches modifiables, sauvegarde privée et impression/export PDF.

## Mise en route (sans installer de logiciel)

Le dépôt contient le site statique. Pour faire fonctionner les comptes, la sauvegarde et l'IA, il faut créer un projet Supabase gratuit et le configurer une fois :

1. Créez un projet sur [supabase.com](https://supabase.com/).
2. Dans **Project Settings → API**, copiez le **Project URL** et la clé **anon/public**. Collez-les dans `config.js` (`SUPABASE_URL` et `SUPABASE_ANON_KEY`). Cette clé publique est prévue pour le navigateur; la sécurité des recettes est assurée par les règles RLS de la base.
3. Dans Supabase **SQL Editor**, ouvrez `supabase/schema.sql`, copiez son contenu et exécutez-le.
4. Dans **Authentication → URL Configuration**, ajoutez l'URL de votre site à **Site URL** et aux **Redirect URLs**. Activez la confirmation d'adresse e-mail si vous le souhaitez.
5. Déployez la fonction `supabase/functions/generate-recipe` dans Supabase. Si vous avez Supabase CLI :

   ```sh
   supabase login
   supabase link --project-ref VOTRE_REF
   supabase functions deploy generate-recipe
   supabase secrets set OPENAI_API_KEY=VOTRE_CLE_API
   ```

   La clé du fournisseur IA doit rester dans les secrets Supabase — jamais dans `config.js`, le navigateur ou GitHub. Le modèle par défaut est `gpt-4o-mini`; vous pouvez changer `OPENAI_MODEL` dans les secrets si nécessaire.

6. Dans GitHub, activez **Settings → Pages → Deploy from a branch → main → /(root)**. L'adresse du site apparaît dans la section Pages.

Sans config Supabase, l'application affiche un message de configuration. Le PDF est produit via la fonction Imprimer du navigateur : choisir **Enregistrer au format PDF** comme destination. Les recettes restent privées par compte grâce à l'authentification et aux politiques RLS.

## Développement

Site statique HTML/CSS/JavaScript, Supabase Auth + PostgreSQL/RLS, Supabase Edge Function et API OpenAI. Aucun secret serveur ne doit être commité. Les recettes générées par IA sont des estimations : vérifiez les calculs, ingrédients, températures, densités et règles sanitaires avant brassage.
