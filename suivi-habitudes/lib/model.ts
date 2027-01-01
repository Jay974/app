export type Goal = {
  id: string; year: number; title: string; why: string; unit: string; target: number; start_value: number;
  step: number; days: number[]; start_date: string; end_date: string; position: number; archived_at: string | null;
};
export type Theme = "aube" | "jour" | "foret" | "braise" | "brume";
export type Profile = {
  first_name: string; word: string; theme: Theme; timezone: string; onboarded_at: string | null;
  reminder_on: boolean; reminder_time: string; late_alert_on: boolean; weekly_on: boolean; sound_on: boolean;
};
export type JournalDay = { day: string; mood: number | null; note: string };
export type Review = { week_start: string; wins: string; blocks: string; next_step: string };
export type Plan = { premium: boolean; kind: string | null; current_period_end: string | null; cancel_at_period_end: boolean };
export type Entry = [goalId: string, day: string, amount: number];
export type Space = {
  year: number; years: number[]; profile: Profile; plan: Plan;
  goals: Goal[]; entries: Entry[]; journal: JournalDay[]; reviews: Review[];
};

export const FREE_GOALS = 3;
export const FREE_THEMES: Theme[] = ["aube", "jour"];
export const DAY_LETTERS = ["L", "M", "M", "J", "V", "S", "D"];
export const DAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
export const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

// Les 12 pierres du cairn : nombre de jours tenus (pas forcément d'affilée) pour poser chacune.
export const STONES = [
  { days: 1, name: "La première", text: "Le plus dur est fait : tu as commencé." },
  { days: 3, name: "L'assise", text: "Trois jours. Le socle est posé." },
  { days: 7, name: "La semaine", text: "Sept jours tenus." },
  { days: 14, name: "Le rythme", text: "Deux semaines. Tu sais maintenant quand tu le fais." },
  { days: 21, name: "Le pli", text: "Vingt-et-un jours. Ça commence à te ressembler." },
  { days: 30, name: "Le mois", text: "Un mois entier de jours tenus." },
  { days: 50, name: "Le cap", text: "Cinquante jours. Beaucoup se sont arrêtés avant." },
  { days: 75, name: "La crête", text: "Soixante-quinze jours. Regarde d'où tu viens." },
  { days: 100, name: "La centaine", text: "Cent jours. Il y en a eu de mauvais, et tu es là." },
  { days: 150, name: "La veille", text: "Cent cinquante jours. Le sommet est en vue." },
  { days: 200, name: "L'altitude", text: "Deux cents jours. L'air est différent ici." },
  { days: 300, name: "Le sommet", text: "Trois cents jours. Ton cairn est complet." },
];
export const stonesFor = (days: number) => STONES.filter((s) => days >= s.days).length;

// ── Dates : toujours des chaînes AAAA-MM-JJ, calculées en UTC pour éviter les décalages d'heure d'été ──
const MS = 864e5;
export const toTime = (d: string) => Date.parse(d + "T00:00:00Z");
export const addDays = (d: string, n: number) => new Date(toTime(d) + n * MS).toISOString().slice(0, 10);
export const diffDays = (a: string, b: string) => Math.round((toTime(a) - toTime(b)) / MS);
export const isoDow = (d: string) => new Date(toTime(d)).getUTCDay() || 7;
export const weekStart = (d: string) => addDays(d, 1 - isoDow(d));
export const clampDay = (d: string, min: string, max: string) => (d < min ? min : d > max ? max : d);
export function localToday(timezone: string, now = new Date()) {
  const fmt = (tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  try { return fmt(timezone); } catch { return fmt("Europe/Paris"); }
}
export const frDay = (d: string, o: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) =>
  new Intl.DateTimeFormat("fr-FR", { ...o, timeZone: "UTC" }).format(toTime(d));
export const num = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(n);

/** « 1 matin », « 2 matins » : retire le s quand la quantité est au singulier. */
export const unit = (n: number, u: string) => (n < 2 && u.length > 3 && u.endsWith("s") && !/(fois|mois|cours|repas|temps)$/.test(u) ? u.slice(0, -1) : u);
export const qty = (n: number, u: string) => `${num(n)}\u00a0${unit(n, u)}`;

// ── Calculs ──
export type Index = Map<string, Map<string, number>>; // objectif → jour → quantité
export function indexEntries(entries: Entry[]): Index {
  const m: Index = new Map();
  for (const [g, d, a] of entries) { if (!m.has(g)) m.set(g, new Map()); m.get(g)!.set(d, Number(a)); }
  return m;
}
export const active = (goals: Goal[]) => goals.filter((g) => !g.archived_at);
export const scheduled = (goals: Goal[], day: string) =>
  active(goals).filter((g) => day >= g.start_date && day <= g.end_date && g.days.includes(isoDow(day)));

export type Status = {
  current: number; percent: number; expected: number; expectedPercent: number;
  state: "done" | "late" | "ahead" | "ontrack" | "notstarted" | "over"; gap: number; perWeek: number; projection: number;
};
export function goalStatus(g: Goal, idx: Index, today: string): Status {
  let sum = 0;
  idx.get(g.id)?.forEach((a) => { sum += a; });
  const current = Math.round((g.start_value + sum) * 100) / 100;
  const total = diffDays(g.end_date, g.start_date) + 1;
  // Le jour en cours n'est pas encore dû : on ne parle de retard que pour les jours écoulés.
  const elapsed = Math.min(Math.max(diffDays(today, g.start_date), 0), total);
  const expected = (g.target * elapsed) / total;
  const left = Math.max(total - elapsed, 0);
  const steps = (x: number) => Math.floor(x / g.step + 1e-9) * g.step;
  const behind = steps(expected - current), ahead = steps(current - expected);
  const state = current >= g.target ? "done" : today < g.start_date ? "notstarted" : today > g.end_date ? "over"
    : behind >= g.step ? "late" : ahead >= g.step && elapsed > 0 ? "ahead" : "ontrack";
  return {
    current, percent: Math.min(1, current / g.target), expected, expectedPercent: Math.min(1, expected / g.target), state,
    gap: Math.round((state === "late" ? behind : state === "ahead" ? ahead : 0) * 100) / 100,
    perWeek: left > 0 ? Math.max(0, ((g.target - current) / left) * 7) : 0,
    projection: elapsed > 0 ? g.start_value + (sum / elapsed) * total : g.target,
  };
}

/** Intensité de chaque jour : part des objectifs prévus (ou faits) qui ont été pointés. */
export function dayLevels(goals: Goal[], idx: Index): Map<string, number> {
  const done = new Map<string, number>();
  idx.forEach((days) => days.forEach((_, d) => done.set(d, (done.get(d) ?? 0) + 1)));
  const out = new Map<string, number>();
  done.forEach((n, d) => out.set(d, Math.min(1, n / Math.max(n, scheduled(goals, d).length))));
  return out;
}
/** Un jour sans rien de prévu ne casse pas la série ; aujourd'hui non plus tant qu'il n'est pas fini. */
export function streaks(goals: Goal[], levels: Map<string, number>, today: string) {
  const days = [...levels.keys()].sort();
  if (!days.length) return { current: 0, best: 0 };
  const rest = (d: string) => scheduled(goals, d).length === 0;
  let best = 0, run = 0;
  for (let d = days[0]; d <= today; d = addDays(d, 1)) {
    if (levels.has(d)) { run++; best = Math.max(best, run); }
    else if (d !== today && !rest(d)) run = 0;
  }
  return { current: run, best };
}
export function overall(goals: Goal[], idx: Index, today: string) {
  const list = active(goals).map((g) => goalStatus(g, idx, today));
  const avg = (f: (s: Status) => number) => (list.length ? list.reduce((a, s) => a + f(s), 0) / list.length : 0);
  return { percent: avg((s) => s.percent), expected: avg((s) => s.expectedPercent), late: list.filter((s) => s.state === "late").length, done: list.filter((s) => s.state === "done").length };
}

// ── Modèles d'objectifs ──
export type Template = { title: string; target: number; unit: string; step: number; days?: number[]; group: string };
const wk = [1, 2, 3, 4, 5];
export const TEMPLATES: Template[] = [
  { group: "Corps", title: "Bouger 30 minutes", target: 150, unit: "séances", step: 1 },
  { group: "Corps", title: "Courir", target: 400, unit: "km", step: 5, days: [2, 4, 7] },
  { group: "Corps", title: "Marcher 8 000 pas", target: 250, unit: "jours", step: 1 },
  { group: "Corps", title: "Dormir avant 23 h", target: 220, unit: "nuits", step: 1 },
  { group: "Corps", title: "Boire 1,5 L d'eau", target: 300, unit: "jours", step: 1 },
  { group: "Esprit", title: "Lire", target: 5000, unit: "pages", step: 15 },
  { group: "Esprit", title: "Méditer", target: 200, unit: "séances", step: 1 },
  { group: "Esprit", title: "Soirée sans téléphone", target: 120, unit: "soirées", step: 1 },
  { group: "Esprit", title: "Apprendre une langue", target: 100, unit: "heures", step: 0.5 },
  { group: "Argent", title: "Mettre de côté", target: 2400, unit: "€", step: 50, days: [5] },
  { group: "Argent", title: "Jour sans dépense", target: 150, unit: "jours", step: 1 },
  { group: "Projet", title: "Avancer sur mon projet", target: 200, unit: "heures", step: 1, days: wk },
  { group: "Projet", title: "Trouver des clients", target: 24, unit: "clients", step: 1, days: wk },
  { group: "Projet", title: "Publier du contenu", target: 150, unit: "posts", step: 1, days: wk },
  { group: "Proches", title: "Appeler un proche", target: 52, unit: "appels", step: 1, days: [7] },
  { group: "Proches", title: "Sortir en famille", target: 40, unit: "sorties", step: 1, days: [6, 7] },
];

/** Adresses valides sous /app et /demo. */
export const VIEWS = ["", "aujourdhui", "cairn", "stats", "journal", "objectif", "archives", "reglages", "premium", "bienvenue"];
