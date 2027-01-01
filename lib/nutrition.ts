export interface ParsedMeal {
  key: string
  label: string
  text: string
}

const MEAL_FIELDS: [string, string][] = [
  ['breakfast', 'Breakfast'],
  ['morning_snack', 'Morning snack'],
  ['lunch', 'Lunch'],
  ['evening_snack', 'Evening snack'],
  ['dinner', 'Dinner'],
  ['snacks', 'Snacks'],
]

const LABEL_REGEX = /(?:^|[;·|\n]\s*|(?<=[.!?])\s+)(breakfast|morning\s+snack|mid[-\s]?morning|lunch|evening\s+snack|snack|snacks|dinner)\s*[:\-]\s*/gi

/**
 * Safely converts a diet_plans.content day entry into structured meal sections.
 * Preserves original free-text instructions unchanged if no meal labels are detected.
 * Never invents calories, macros, meal times, or portion sizes.
 */
export function parseDietMeals(entry: Record<string, string> | undefined | null): ParsedMeal[] {
  if (!entry) return []

  const structured: ParsedMeal[] = []
  for (const [key, label] of MEAL_FIELDS) {
    const val = (entry[key] || '').trim()
    if (val) structured.push({ key, label, text: val })
  }

  const rawInstructions = (entry.instructions || '').trim()
  if (structured.length > 0) {
    if (rawInstructions) structured.push({ key: 'notes', label: 'Instructions', text: rawInstructions })
    return structured
  }

  if (!rawInstructions) return []

  const matches = Array.from(rawInstructions.matchAll(LABEL_REGEX))
  if (matches.length === 0) {
    return [{ key: 'instructions', label: 'Assigned plan', text: rawInstructions }]
  }

  const parsed: ParsedMeal[] = []
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]
    const rawLabel = m[1].replace(/\s+/g, ' ').trim()
    const label = rawLabel.replace(/\b\w/g, c => c.toUpperCase())
    const start = (m.index ?? 0) + m[0].length
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? rawInstructions.length) : rawInstructions.length
    const text = rawInstructions.slice(start, end).trim().replace(/[;·|\s]+$/, '')
    if (text) parsed.push({ key: rawLabel.toLowerCase().replace(/\s+/g, '_'), label, text })
  }

  return parsed.length > 0 ? parsed : [{ key: 'instructions', label: 'Assigned plan', text: rawInstructions }]
}
