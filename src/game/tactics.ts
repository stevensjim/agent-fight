import type { Style, Tactic } from './types'

const styles: Style[] = ['balanced', 'pressure', 'counter', 'defensive', 'evasive', 'grappler']
function pick<T extends string>(v: unknown, allowed: readonly T[]): T {
  return allowed.find((x) => x === v) ?? allowed[0]!
}
export function sanitizeTactic(value: unknown): Tactic {
  const v = value && typeof value === 'object' && !Array.isArray(value) ? (value as Partial<Tactic>) : {}
  return {
    style: pick(v.style, styles),
    focus: pick(v.focus, ['mixed', 'punch', 'kick', 'grapple']),
    target: pick(v.target, ['nearest', 'weakest', 'protect']),
    conserve: v.conserve === true,
    trigger: pick(v.trigger, ['none', 'tired', 'hurt', 'lowEnergy']),
    response: pick(v.response, styles),
  }
}

function style(s: string, fallback: Style): Style {
  if (/no ataqu|no atac|don't attack|do not attack/.test(s)) return 'defensive'
  if (/contraata|contragol|counter|castig|punish/.test(s)) return 'counter'
  if (/sumis|llave|derrib|agarr|grappl|wrestl|takedown|submission|clinch/.test(s)) return 'grappler'
  if (/esquiv|evad|evas|dodge|agil|movil|distancia|distance|circle|footwork|huy/.test(s))
    return 'evasive'
  if (
    /defen|defie|guard|esper|wait|bloqu|block|cubre|cubri|prote|pacien|caut|resist|retroce|retreat/.test(
      s,
    )
  )
    return 'defensive'
  if (
    /agres|aggres|presion|pressure|atac|attack|rush|ofens|offens|remat|finish|perseg|chase|fuerza|power|sin piedad/.test(
      s,
    )
  )
    return 'pressure'
  if (/equilib|balanc/.test(s)) return 'balanced'
  return fallback
}

// Only canonical intents cross the network. An unrecognized instruction preserves the base.
export function interpret(text: string, base?: Tactic): Tactic {
  const t = sanitizeTactic(base)
  const s = text
    .slice(0, 2000)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  const condition = /\b(si|cuando|hasta que|if|when|once|until|a que)\b/.exec(s)
  if (condition) {
    const before = s.slice(0, condition.index)
    const after = s.slice(condition.index + condition[0].length)
    const tired = /cans|agot|tired|fatigu|exhaust|stamina|energ/.test(after)
    const self = /\b(mi|me|mis|estoy|este yo|tengo|my|i|im|your|te)\b/.test(after)
    const hurt = /vida|herid|danad|salud|hurt|health|hp|debilit/.test(after)
    if (tired || hurt) {
      t.trigger = tired ? (self ? 'lowEnergy' : 'tired') : 'hurt'
      const next = style(after, 'balanced')
      const trailing = next === 'balanced' && !/hasta que|until/.test(condition[0])
      t.response = trailing
        ? style(before, self ? 'defensive' : 'pressure')
        : next === 'balanced'
          ? 'pressure'
          : next
      t.style = trailing ? t.style : style(before, t.style)
    } else t.style = style(s, t.style)
  } else t.style = style(s, t.style)
  if (/patad|patea|pierna|kick|muay/.test(s)) t.focus = 'kick'
  else if (/pun[oae]|box|puñet|punet|jab|gancho|punch|fist/.test(s)) t.focus = 'punch'
  else if (style(s, 'balanced') === 'grappler') t.focus = 'grapple'
  if (/compan|aliad|equipo|team|ally|friend/.test(s)) t.target = 'protect'
  else if (/debil|herido|weak|lowest|vulnerable/.test(s)) t.target = 'weakest'
  else if (/cercano|nearest|closest/.test(s)) t.target = 'nearest'
  if (/conserv|ahorr|dosific|recuper|save|recover|rest up|resistencia/.test(s)) t.conserve = true
  return t
}

const weights: Record<Style, number[]> = {
  balanced: [17, 17, 17, 17, 16, 16],
  pressure: [26, 21, 11, 18, 11, 13],
  defensive: [12, 12, 28, 22, 12, 14],
  counter: [14, 18, 18, 11, 15, 24],
  evasive: [11, 21, 11, 16, 28, 13],
  grappler: [21, 11, 16, 18, 10, 24],
}
export function integer(n: number, min: number, max: number, fallback = min) {
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : fallback
}
export const MAX_LEVEL = Math.floor((Number.MAX_SAFE_INTEGER - 100) / 5) + 1
export function attributes(level: number, tactic: Tactic): Record<string, number> {
  const budget = 100 + 5 * (integer(level, 1, MAX_LEVEL) - 1)
  const t = sanitizeTactic(tactic)
  const w = [...weights[t.style]]
  if (t.conserve) w[3]! += 7
  if (t.focus !== 'mixed') w[{ kick: 4, punch: 0, grapple: 5 }[t.focus]]! += 8
  const sum = w.reduce((a, b) => a + b)
  // Divide first so even the largest budget has exact integer remainders.
  const units = Math.floor(budget / sum)
  const parts = w.map((weight) => weight * (budget % sum))
  const points = parts.map((part, i) => units * w[i]! + Math.floor(part / sum))
  const remainder = budget - points.reduce((a, b) => a + b)
  const fractions = parts.map((v, i) => ({ i, r: v % sum })).sort((a, b) => b.r - a.r)
  for (const { i } of fractions.slice(0, remainder)) points[i]!++
  return Object.fromEntries(
    ['Fuerza', 'Velocidad', 'Defensa', 'Resistencia', 'Agilidad', 'Técnica'].map((key, i) => [
      key,
      points[i]!,
    ]),
  )
}
