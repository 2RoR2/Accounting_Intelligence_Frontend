/** The dashboard banner's clock: which sky to show and how to greet, from the hour in the companies' time zone. */

export type Scene = "morning" | "noon" | "evening" | "night";

export function sceneFor(hour: number): Scene {
  if (hour < 6 || hour >= 19) return "night";
  if (hour < 11) return "morning";
  return hour < 17 ? "noon" : "evening";
}

/** No "Good night": someone opening the Dashboard late is arriving, not leaving. */
export function greetingFor(hour: number) {
  if (hour < 5 || hour >= 17) return "Good evening";
  return hour < 12 ? "Good morning" : "Good afternoon";
}

/** The first word of a display name ("Angeline Tan" -> "Angeline"). */
export function firstName(name: string | null | undefined) {
  return (name ?? "").trim().split(/\s+/)[0] || "there";
}
