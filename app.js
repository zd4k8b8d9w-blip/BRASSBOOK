const $ = (selector, root = document) => root.querySelector(selector);
const config = window.BRASSBOOK_CONFIG || {};
const hasConfig = Boolean(config.SUPABASE_URL && config.SUPABASE_ANON_KEY);
let supabase = null;
let user = null;
let currentRecipe = null;
let authMode = 'login';
let recipes = [];

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeNum = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

function showMessage(node, text, error = false) { node.textContent = text; node.classList.toggle('error', error); }
function setBusy(button, busy, text) { button.disabled = busy; button.dataset.original ||= button.textContent; button.textContent = busy ? text : button.dataset.original; }

function init() {
  if (!hasConfig || !window.supabase) { $('#setup-notice').hidden = false; $('#auth-view').hidden = true; return; }
  supabase = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
  $('#auth-view').hidden = false;
  supabase.auth.onAuthStateChange((_event, session) => { user = session?.user || null; renderAuthState(); if (user) loadRecipes(); });
  supabase.auth.getSession().then(({ data }) => { user = data.session?.user || null; renderAuthState(); if (user) loadRecipes(); });
  wireEvents();
}
function renderAuthState() {
  $('#auth-view').hidden = Boolean(user);
  $('#app-view').hidden = !user;
  $('#signout').hidden = !user;
  if (user) $('#user-email').textContent = user.email || 'Compte connecté';
}
function wireEvents() {
  document.querySelectorAll('[data-auth-mode]').forEach(button => button.addEventListener('click', () => setAuthMode(button.dataset.authMode)));
  $('#auth-form').addEventListener('submit', handleAuth);
  $('#signout').addEventListener('click', async () => { await supabase.auth.signOut(); currentRecipe = null; recipes = []; });
  $('#prompt-form').addEventListener('submit', generateRecipe);
  $('#save-button').addEventListener('click', saveRecipe);
  $('#pdf-button').addEventListener('click', () => { collectRecipeEdits(); window.print(); });
  $('#refresh-button').addEventListener('click', loadRecipes);
}
function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll('[data-auth-mode]').forEach(button => button.classList.toggle('active', button.dataset.authMode === mode));
  $('#auth-title').textContent = mode === 'login' ? 'Bienvenue au carnet' : 'Créez votre carnet';
  $('#auth-description').textContent = mode === 'login' ? 'Connectez-vous pour retrouver vos recettes.' : 'Un compte pour garder vos fiches de brassage.';
  $('#auth-submit').innerHTML = mode === 'login' ? 'Se connecter <span>→</span>' : 'Créer mon compte <span>→</span>';
  $('#password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  showMessage($('#auth-message'), '');
}
async function handleAuth(event) {
  event.preventDefault();
  const button = $('#auth-submit'); setBusy(button, true, 'Un instant…'); showMessage($('#auth-message'), '');
  try {
    const email = $('#email').value.trim(); const password = $('#password').value;
    const result = authMode === 'login'
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    if (result.error) throw result.error;
    if (authMode === 'signup' && !result.data.session) showMessage($('#auth-message'), 'Compte créé. Vérifiez votre boîte mail pour confirmer votre adresse, puis connectez-vous.');
  } catch (error) { showMessage($('#auth-message'), error.message || 'Connexion impossible.', true); }
  finally { setBusy(button, false); }
}
async function generateRecipe(event) {
  event.preventDefault();
  if (!user) return;
  const button = $('#generate-button'); setBusy(button, true, 'Création de votre recette…');
  $('#recipe-section').hidden = true;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const response = await fetch(`${config.SUPABASE_URL}/functions/v1/generate-recipe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: config.SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ brief: $('#brief').value.trim(), style: $('#style').value, volume_l: Number($('#volume').value), abv: Number($('#abv').value), bitterness: $('#bitterness').value })
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'La génération a échoué. Vérifiez la configuration IA.');
    currentRecipe = normalizeRecipe(payload.recipe);
    renderRecipe(currentRecipe);
    $('#recipe-section').hidden = false;
    $('#recipe-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) { alert(error.message || 'Erreur pendant la génération.'); }
  finally { setBusy(button, false); }
}
function normalizeRecipe(r) {
  return { title: String(r.title || 'Nouvelle brassée').slice(0, 100), style: String(r.style || 'Bière artisanale').slice(0, 80), volume_l: safeNum(r.volume_l, 20), abv: safeNum(r.abv, 5), og: String(r.og || ''), fg: String(r.fg || ''), ibu: safeNum(r.ibu, 0), color: String(r.color || ''), description: String(r.description || ''), water: r.water || { mash_l: 0, sparge_l: 0, total_l: 0, notes: '' }, ingredients: Array.isArray(r.ingredients) ? r.ingredients : [], steps: Array.isArray(r.steps) ? r.steps : [], fermentation: String(r.fermentation || ''), generated_name: String(r.generated_name || '') };
}
function renderRecipe(recipe) {
  const water = recipe.water || {};
  $('#recipe-card').innerHTML = `<article class="recipe-card printable"><div class="recipe-head"><div><label class="edit-label">Nom de la bière<input data-recipe="title" value="${escapeHtml(recipe.title)}"></label><label class="edit-label">Style<input data-recipe="style" value="${escapeHtml(recipe.style)}"></label><p class="recipe-description"><textarea data-recipe="description" rows="2" placeholder="Description">${escapeHtml(recipe.description)}</textarea></p></div><span class="ai-badge">✦ Proposition IA · à vérifier</span></div>
  <div class="stats"><label class="stat">Volume final<input type="number" min="1" data-recipe="volume_l" value="${recipe.volume_l}"><span>L</span></label><label class="stat">Alcool visé<input type="number" step="0.1" data-recipe="abv" value="${recipe.abv}"><span>% vol.</span></label><label class="stat">Amertume<input type="number" data-recipe="ibu" value="${recipe.ibu}"><span>IBU</span></label><div class="stat"><strong>${escapeHtml(recipe.color || '—')}</strong><span>Couleur</span></div></div>
  <div class="recipe-columns"><section class="recipe-block"><h3>Eau & ingrédients <button class="add-row no-print" data-add="ingredient" type="button">+ Ajouter</button></h3><div class="water-grid"><label>Eau d’empâtage (L)<input type="number" step="0.1" data-water="mash_l" value="${safeNum(water.mash_l)}"></label><label>Eau de rinçage (L)<input type="number" step="0.1" data-water="sparge_l" value="${safeNum(water.sparge_l)}"></label><label>Eau totale (L)<input type="number" step="0.1" data-water="total_l" value="${safeNum(water.total_l)}"></label><label>Note sur l’eau<input data-water="notes" value="${escapeHtml(water.notes || '')}"></label></div><div id="ingredient-rows">${recipe.ingredients.map((item, i) => ingredientRow(item, i)).join('')}</div></section>
  <section class="recipe-block"><h3>Étapes de brassage <button class="add-row no-print" data-add="step" type="button">+ Ajouter</button></h3><label class="inline-label">Densité initiale (DI)<input data-recipe="og" value="${escapeHtml(recipe.og)}"></label><label class="inline-label">Densité finale (DF)<input data-recipe="fg" value="${escapeHtml(recipe.fg)}"></label><div id="step-rows">${recipe.steps.map((step, i) => stepRow(step, i)).join('')}</div><label class="edit-label fermentation">Fermentation<textarea data-recipe="fermentation" rows="3">${escapeHtml(recipe.fermentation)}</textarea></label></section></div>
  <div class="recipe-warning"><strong>Important :</strong> recette générée par IA, à valider avant brassage. Les volumes, rendements, températures, densités et apports de houblon dépendent de votre matériel et de vos ingrédients. Respectez les consignes de nettoyage, désinfection et sécurité alimentaire. Pour l’embouteillage, contrôlez la densité et calculez soigneusement le sucre de refermentation.</div><p class="print-footer">BrassBook · Fiche personnelle · ${new Date().toLocaleDateString('fr-FR')}</p></article>`;
  $('#recipe-card').querySelectorAll('[data-add]').forEach(button => button.addEventListener('click', () => addRecipeRow(button.dataset.add)));
  $('#recipe-card').querySelectorAll('.remove-row').forEach(button => button.addEventListener('click', () => button.closest('.editable-row').remove()));
}
function ingredientRow(item = {}, index = 0) { return `<div class="editable-row ingredient-row"><input aria-label="Ingrédient ${index + 1}" data-ingredient="name" value="${escapeHtml(item.name || '')}" placeholder="Ingrédient"><input aria-label="Quantité" data-ingredient="amount" value="${escapeHtml(item.amount ?? '')}" placeholder="Quantité"><input aria-label="Unité ou ajout" data-ingredient="unit" value="${escapeHtml(item.unit || '')}" placeholder="kg, g, min…"><button type="button" class="remove-row no-print" aria-label="Retirer">×</button></div>`; }
function stepRow(step = '', index = 0) { return `<div class="editable-row step-row"><span class="step-number">${String(index + 1).padStart(2, '0')}</span><textarea data-step rows="2" aria-label="Étape ${index + 1}">${escapeHtml(typeof step === 'string' ? step : step.text || '')}</textarea><button type="button" class="remove-row no-print" aria-label="Retirer">×</button></div>`; }
function addRecipeRow(type) { const root = type === 'ingredient' ? $('#ingredient-rows') : $('#step-rows'); root.insertAdjacentHTML('beforeend', type === 'ingredient' ? ingredientRow({}, root.children.length) : stepRow('', root.children.length)); root.lastElementChild.querySelector('.remove-row').addEventListener('click', event => event.currentTarget.closest('.editable-row').remove()); }
function collectRecipeEdits() {
  if (!currentRecipe || !$('#recipe-card').querySelector('[data-recipe="title"]')) return;
  const card = $('#recipe-card');
  card.querySelectorAll('[data-recipe]').forEach(input => { const key = input.dataset.recipe; currentRecipe[key] = ['volume_l', 'abv', 'ibu'].includes(key) ? safeNum(input.value) : input.value; });
  currentRecipe.water = {}; card.querySelectorAll('[data-water]').forEach(input => { currentRecipe.water[input.dataset.water] = input.type === 'number' ? safeNum(input.value) : input.value; });
  currentRecipe.ingredients = [...card.querySelectorAll('.ingredient-row')].map(row => ({ name: row.querySelector('[data-ingredient="name"]').value, amount: row.querySelector('[data-ingredient="amount"]').value, unit: row.querySelector('[data-ingredient="unit"]').value })).filter(item => item.name || item.amount);
  currentRecipe.steps = [...card.querySelectorAll('[data-step]')].map(input => input.value).filter(Boolean);
}
async function saveRecipe() {
  collectRecipeEdits(); if (!currentRecipe || !user) return;
  const button = $('#save-button'); setBusy(button, true, 'Enregistrement…');
  try {
    const row = { user_id: user.id, title: currentRecipe.title, style: currentRecipe.style, volume_l: currentRecipe.volume_l, abv: currentRecipe.abv, recipe: currentRecipe };
    const result = currentRecipe.id ? await supabase.from('recipes').update(row).eq('id', currentRecipe.id).select().single() : await supabase.from('recipes').insert(row).select().single();
    if (result.error) throw result.error;
    currentRecipe.id = result.data.id; currentRecipe.created_at = result.data.created_at;
    await loadRecipes(); button.textContent = 'Enregistrée ✓';
    setTimeout(() => { if (button.isConnected) { button.dataset.original = 'Enregistrer'; button.textContent = 'Enregistrer'; } }, 1800);
  } catch (error) { alert(`Impossible d’enregistrer : ${error.message}`); }
  finally { button.disabled = false; }
}
async function loadRecipes() {
  if (!user) return;
  const { data, error } = await supabase.from('recipes').select('id,title,style,volume_l,abv,recipe,created_at').order('created_at', { ascending: false });
  if (error) { console.error(error); return; }
  recipes = data || []; renderList();
}
function renderList() {
  const list = $('#recipe-list'); $('#recipe-count').textContent = recipes.length; $('#empty-state').hidden = recipes.length > 0;
  list.innerHTML = recipes.map(item => `<article class="recipe-tile"><span class="style-pill">${escapeHtml(item.style)}</span><button class="delete-recipe no-print" type="button" data-delete="${item.id}" aria-label="Supprimer ${escapeHtml(item.title)}">×</button><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.volume_l)} L · ${escapeHtml(item.abv)} % vol.</p><button class="open-recipe" type="button" data-open="${item.id}">Ouvrir la fiche →</button></article>`).join('');
  list.querySelectorAll('[data-open]').forEach(button => button.addEventListener('click', () => { const row = recipes.find(item => item.id === button.dataset.open); if (!row) return; currentRecipe = normalizeRecipe(row.recipe); currentRecipe.id = row.id; currentRecipe.created_at = row.created_at; renderRecipe(currentRecipe); $('#recipe-section').hidden = false; $('#recipe-section').scrollIntoView({ behavior: 'smooth' }); }));
  list.querySelectorAll('[data-delete]').forEach(button => button.addEventListener('click', async () => { const row = recipes.find(item => item.id === button.dataset.delete); if (!row || !confirm(`Supprimer « ${row.title} » ?`)) return; const { error } = await supabase.from('recipes').delete().eq('id', row.id); if (error) alert(`Suppression impossible : ${error.message}`); else { if (currentRecipe?.id === row.id) { currentRecipe = null; $('#recipe-section').hidden = true; } await loadRecipes(); } }));
}
init();
