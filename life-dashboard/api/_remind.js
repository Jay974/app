// Logique pure des rappels : quels rappels sont dus à cette minute (fuseau de l'utilisateur) ?
const toMin = t => { if (!t || typeof t !== 'string') return null; const [h, m] = t.split(':').map(Number); return isNaN(h) ? null : h * 60 + (m || 0); };
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const eur = n => Number(n).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });
const WINDOW = 3; // tolérance (minutes) si le déclencheur a un peu de retard

function localParts(tz, d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' }).formatToParts(d).map(x => [x.type, x.value]));
  const h = p.hour === '24' ? 0 : Number(p.hour);
  return { date: `${p.year}-${p.month}-${p.day}`, min: h * 60 + Number(p.minute), wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday) };
}
const due = (t, now) => { const m = toMin(t); return m != null && m <= now && now - m <= WINDOW; };
// échéance mensuelle : renvoie le nombre de jours restants si aujourd'hui est le jour du rappel
function monthlyLead(localDate, day, lead) {
  const [y, m, d] = localDate.split('-').map(Number);
  for (const off of [0, 1]) {
    const dim = new Date(y, m + off, 0).getDate(), target = new Date(y, m - 1 + off, Math.min(Number(day) || 1, dim));
    const notify = new Date(target); notify.setDate(notify.getDate() - (Number(lead) || 0));
    if (ymd(notify) === localDate) return Number(lead) || 0;
  }
  return null;
}
const when = n => n === 0 ? "aujourd'hui" : n === 1 ? 'demain' : `dans ${n} jours`;

function computeDue({ rem = {}, cfg = {}, credit = {}, day = {}, local }) {
  const out = [], now = local.min, push = (key, title, body, url) => out.push({ key, title, body, url });
  const on = k => rem[k] && rem[k].on;
  const meals = Array.isArray(day.meals) ? day.meals : [];
  if (on('water')) {
    const drunk = day.waterL ?? (day.water != null ? day.water * 0.25 : 0), goal = cfg.waterGoalL ?? (cfg.waterGoal ? cfg.waterGoal * 0.25 : 2), r = rem.water, s = toMin(r.start), e = toMin(r.end), step = Math.max(1, Number(r.every) || 2) * 60;
    if (s != null && e != null && drunk < goal) for (let t = s; t <= e; t += step) if (now >= t && now - t <= WINDOW) push(`water:${t}`, '💧 Hydratation', `Pense à boire un verre d'eau (${Math.round(drunk * 100) / 100}/${Math.round(goal * 100) / 100} L aujourd'hui).`, '/#/today');
  }
  if (on('sport') && (rem.sport.days || []).includes(local.wd) && due(rem.sport.time, now) && !day.sport) push('sport', '🏋️ Exercice', "C'est l'heure de ta séance. Même 20 minutes comptent !", '/#/sport');
  if (on('meals')) for (const [k, slot, label] of [['b', 'Petit-déj', 'ton petit-déjeuner'], ['l', 'Déjeuner', 'ton déjeuner'], ['d', 'Dîner', 'ton dîner']]) if (due(rem.meals[k], now) && !meals.some(m => m.slot === slot)) push('meal:' + k, '🍽️ Repas', `Note ${label} dans l'app : les calories et macros se calculent toutes seules.`, '/#/food');
  if (on('weigh') && (rem.weigh.days || [0, 1, 2, 3, 4, 5, 6]).includes(local.wd) && due(rem.weigh.time, now) && day.weight == null)
    push('weigh', '⚖️ Pesée', rem.weigh.fasting !== false ? 'Pesée à jeun : après les toilettes, avant de manger ou boire, sans vêtements lourds.' : 'Pense à te peser, à la même heure et dans les mêmes conditions que d\'habitude.', '/#/weight');
  const monthly = (k, icon, label, amount) => {
    const r = rem[k]; if (!on(k) || !due(r.time || '09:00', now)) return;
    const n = monthlyLead(local.date, r.day, r.lead); if (n == null) return;
    push(`${k}:${local.date}`, `${icon} ${label}`, `${label} ${when(n)}${amount ? ' · ' + eur(amount) : ''}.`, k === 'credit' ? '/#/credit' : '/#/budget');
  };
  monthly('credit', '🏦', 'Mensualité de crédit', credit.monthly || (credit.months && credit.total ? Math.round(credit.total / credit.months * 100) / 100 : null));
  monthly('rent', '🏠', 'Loyer', rem.rent && rem.rent.amount);
  if (on('bills')) for (const b of rem.bills.items || []) {
    if (!due(rem.bills.time || '09:00', now)) continue;
    const n = monthlyLead(local.date, b.day, b.lead); if (n != null) push(`bill:${b.id}:${local.date}`, `🧾 ${b.name}`, `${b.name} ${when(n)}${b.amount ? ' · ' + eur(b.amount) : ''}.`, '/#/budget');
  }
  if (on('sleep') && due(rem.sleep.time, now)) push('sleep', '😴 Coucher', "Il est bientôt l'heure de dormir : un bon sommeil aide ton poids et ton humeur.", '/#/today');
  if (on('evening') && due(rem.evening.time, now) && (day.sleep == null || day.mood == null)) push('evening', '📝 Bilan du soir', 'Prends 1 minute pour compléter ta journée (repas, eau, humeur).', '/#/today');
  if (on('budget') && due(rem.budget.time, now)) push('budget', '💶 Dépenses du jour', 'As-tu noté tes dépenses du jour ?', '/#/budget');
  { const rr = { day: 0, time: '08:00', ...(rem.report || {}) }; // rapport hebdomadaire : actif par défaut, chaque lundi
    if (!(rem.report && rem.report.on === false) && Number(rr.day) === local.wd && due(rr.time, now)) push('report', '📋 Rapport hebdomadaire', 'Ton rapport de la semaine est prêt : réussites en vert, points à rattraper en rouge.', '/#/report'); }
  if (on('week') && Number(rem.week.day) === local.wd && due(rem.week.time, now)) push('week', '📊 Bilan de la semaine', "Ton bilan hebdo est prêt : lance le bilan IA dans l'onglet Poids.", '/#/weight');
  return out;
}
/* ---- Capacité de remboursement des dettes en attente (notification mensuelle) ---- */
const sumBy = (arr, f) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);
function availForMonth(docs, m) { // même formule que l'app : revenus − crédit − dépenses (déclarées ou constatées)
  const cfg = docs.cfg || {}, credit = docs.credit || {}, keys = p => Object.keys(docs).filter(k => k.startsWith(p)), get = p => keys(p).map(k => ({ id: k.slice(p.length), ...docs[k] }));
  let salary = cfg.netSalary ?? null;
  if (cfg.salaryMode === 'monthly') {
    const own = (docs['sal:' + m] || {}).amount;
    if (own != null) salary = own; else { const prev = keys('sal:').map(k => k.slice(4)).filter(k => k < m && (docs['sal:' + k] || {}).amount != null).sort().pop(); salary = prev ? docs['sal:' + prev].amount : (cfg.netSalary ?? null); }
  }
  const tx = get('tx:').filter(t => !t.del && t.amount != null && (t.date || '').startsWith(m));
  const extra = sumBy(get('rinc:').filter(r => !r.del && r.amount != null && (r.from || '') <= m), r => r.amount) + sumBy(tx.filter(t => t.type === 'inc'), t => t.amount);
  const spent = sumBy(tx.filter(t => t.type !== 'inc'), t => t.amount);
  const fixed = sumBy(get('rfix:').filter(f => !f.del && f.amount != null && (f.from || '0000-00') <= m && (!f.until || f.until >= m)), f => f.amount); // charges fixes mensuelles
  const monthly = credit.monthly || (credit.months && credit.total ? credit.total / credit.months : 0);
  const paid = credit.total ? get('pay:').filter(p => !p.del && p.amount != null && !p.debt && (p.date || '').startsWith(m)) : [];
  const creditM = paid.length ? sumBy(paid, p => p.amount) : monthly;
  return Math.max(0, Math.round((salary || 0) + extra - creditM - Math.max(Number(cfg.expenses) || 0, spent + fixed)));
}
function debtNotice(docs, local, rem = {}) {
  const r = { minAvail: 50, margin: 20, ...(rem.debts || {}) }, m = local.date.slice(0, 7), pays = Object.keys(docs).filter(k => k.startsWith('pay:')).map(k => docs[k]).filter(p => !p.del && p.amount != null && p.debt);
  const pending = Object.keys(docs).filter(k => k.startsWith('debt:')).map(k => ({ id: k.slice(5), ...docs[k] })).filter(d => !d.del && d.amount != null && d.status !== 'paid' && d.status !== 'scheduled').map(d => {
    const mine = pays.filter(p => p.debt === d.id), paid = sumBy(mine.filter(p => (p.date || '') <= local.date), p => p.amount);
    return { ...d, rest: Math.max(Number(d.amount) - paid, 0), planned: mine.some(p => (p.date || '') > local.date) };
  }).filter(d => d.rest > 0 && !d.planned);
  if (!pending.length) return null;
  const avail = availForMonth(docs, m); if (avail < Number(r.minAvail)) return null;
  const pick = [...pending].sort((a, b) => (Number(b.rate) || 0) - (Number(a.rate) || 0) || a.rest - b.rest)[0];
  const sug = Math.min(pick.rest, Math.floor(avail * (1 - Number(r.margin) / 100) / 10) * 10); if (sug < 10) return null;
  return { key: 'debts:' + m, title: '🕓 Capacité de remboursement', body: `Ce mois-ci, environ ${eur(avail)} sont disponibles : tu peux commencer à rembourser « ${pick.name} » (${eur(pick.rest)} en attente) avec ~${eur(sug)}.${pending.length > 1 ? ` ${pending.length - 1} autre(s) dette(s) en attente.` : ''}`, url: '/#/credit' };
}
function debtsDue(rem, local) { // actif par défaut, le jour du mois choisi (1er par défaut)
  const r = { day: 1, time: '09:00', ...(rem.debts || {}) };
  return !(rem.debts && rem.debts.on === false) && monthlyLead(local.date, r.day, 0) === 0 && due(r.time, local.min);
}
module.exports = { computeDue, localParts, monthlyLead, debtNotice, debtsDue, availForMonth };
