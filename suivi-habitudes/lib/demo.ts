import { addDays, diffDays, isoDow, type Entry, type Goal, type Space } from "./model.ts";

/** Espace d'exemple, toujours identique : une année déjà entamée, avec ses ratés. */
export function demoSpace(today: string, empty = false): Space {
  const year = Number(today.slice(0, 4)), start = `${year}-01-01`, end = `${year}-12-31`;
  const g = (n: number, title: string, target: number, unit: string, step: number, days = [1, 2, 3, 4, 5, 6, 7], why = ""): Goal => ({
    id: `00000000-0000-4000-8000-00000000000${n}`, year, title, why, unit, target, step, days, start_value: 0, start_date: start, end_date: end, position: n, archived_at: null,
  });
  const goals = [
    g(1, "Debout avant 6 h 30", 220, "matins", 1, [1, 2, 3, 4, 5], "Avoir une heure à moi avant tout le monde."),
    g(2, "Courir", 400, "km", 5, [2, 4, 7], "Finir le 10 km de septembre."),
    g(3, "Lire", 5000, "pages", 15),
    g(4, "Mettre de côté", 2400, "€", 50, [5], "Le voyage de l'été prochain."),
    g(5, "Soirée sans téléphone", 120, "soirées", 1),
  ];
  const base: Space = {
    year, years: [year], goals: [], entries: [], journal: [], reviews: [],
    profile: { first_name: "Camille", word: "TENIR", theme: "aube", timezone: "Europe/Paris", onboarded_at: null, reminder_on: false, reminder_time: "20:00", late_alert_on: true, weekly_on: true, sound_on: false },
    plan: { premium: true, kind: "gift", current_period_end: null, cancel_at_period_end: false },
  };
  if (empty) return base;
  const entries: Entry[] = [];
  const odds = [0.86, 0.8, 0.84, 0.98, 0.3];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < diffDays(today, start); i++) {
    const d = addDays(start, i), off = i % 41 > 37;
    goals.forEach((x, k) => { const r = rnd(); if (!off && x.days.includes(isoDow(d)) && r < odds[k]) entries.push([x.id, d, x.step]); });
  }
  const journal = [1, 2, 3, 5].map((n) => addDays(today, -n)).filter((d) => d >= start)
    .map((d, i) => ({ day: d, mood: [4, 3, 5, 2][i], note: ["Parti courir sous la pluie. Aucun regret.", "", "20 pages d'un coup, le livre est lancé.", "Mauvaise nuit. J'ai fait le minimum, mais je l'ai fait."][i] })).sort((a, b) => a.day.localeCompare(b.day));
  return { ...base, goals, entries, journal, profile: { ...base.profile, onboarded_at: `${start}T08:00:00Z` } };
}
