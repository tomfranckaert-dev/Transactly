/** Weekly seller report: viewings, feedback and a plain advice line. Pure and printable; no AI needed. */
export interface ReportViewing { date: string; rating: number | null; feedback: string | null }

export interface WeeklyReport {
  periodStart: string;
  periodEnd: string;
  viewings: number;
  averageRating: number | null;
  feedback: string[];
  advice: string;
}

const addDays = (iso: string, n: number) => new Date(new Date(`${iso}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** Report for the 7 days ending on `today` (inclusive). */
export function buildWeeklyReport(viewings: ReportViewing[], today: string, daysOnMarket: number | null): WeeklyReport {
  const start = addDays(today, -6);
  const inWeek = viewings.filter((v) => v.date.slice(0, 10) >= start && v.date.slice(0, 10) <= today);
  const rated = inWeek.filter((v) => v.rating != null && v.rating > 0);
  const averageRating = rated.length ? Math.round((rated.reduce((s, v) => s + (v.rating ?? 0), 0) / rated.length) * 10) / 10 : null;
  const feedback = inWeek.map((v) => v.feedback?.trim()).filter((f): f is string => !!f);
  let advice: string;
  if (inWeek.length === 0) advice = daysOnMarket != null && daysOnMarket > 21
    ? "Er waren geen bezichtigingen. Na meer dan drie weken is het verstandig om foto's, tekst en vraagprijs samen te evalueren."
    : "Er waren geen bezichtigingen deze week. We bekijken samen of extra promotie nodig is.";
  else if (averageRating != null && averageRating >= 4) advice = "De belangstelling is goed en de reacties zijn positief. Houd de vraagprijs aan en reageer snel op kandidaten.";
  else if (averageRating != null && averageRating < 3) advice = "De reacties zijn wisselend. Bespreek de terugkerende punten uit de feedback en overweeg een aanpassing van prijs of presentatie.";
  else advice = "Er zijn bezichtigingen geweest. We wachten de reacties af en houden contact met de bezoekers.";
  return { periodStart: start, periodEnd: today, viewings: inWeek.length, averageRating, feedback, advice };
}
