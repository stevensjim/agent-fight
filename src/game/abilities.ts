import type { Fighter, Tactic } from './types'

// One slot, one effect. All techniques share a cooldown and spend energy before contact.
const base = { reach: 1.52, frames: 30, cost: 35, power: 8, cooldown: 20 }
const received = { condition: '5 impactos recibidos', ready: (a: Fighter) => a.hitId >= 5 }
const landed = { condition: '4 aciertos', ready: (a: Fighter) => a.hits >= 4 }
const wounded = { condition: '40 de vida o menos', ready: (a: Fighter) => a.hp <= 40 }
const reactor = 'Puño del Reactor'
const transformation = 'Transformación solar'
export const ultimate = 'Supernova'
const catalog = {
  [reactor]: { ...base, ...received, effect: '+25 % de potencia', match: /reactor/ },
  'Patada orbital': {
    ...base,
    ...received,
    reach: 1.81,
    frames: 36,
    effect: 'patada de largo alcance',
    match: /orbital|patad|kick/,
  },
  'Réplica de plasma': {
    ...base,
    ...received,
    reach: 1.32,
    frames: 20,
    power: 7,
    effect: 'réplica rápida',
    match: /replica|plasma|contraata|counter/,
  },
  'Furia roja': {
    ...base,
    ...wounded,
    power: 10,
    frames: 38,
    effect: 'golpe pesado de inicio lento',
    match: /furia|fury|rage/,
  },
  'Guardia de acero': {
    ...base,
    ...received,
    power: 5,
    effect: 'reduce el daño recibido un 30 % durante 5 s',
    match: /guard|escudo|shield/,
  },
  'Drenaje vital': {
    ...base,
    ...wounded,
    power: 6,
    effect: 'roba hasta 5 de vida',
    match: /drenaj|roba?r? (?:de )?vida|robo de vida|vampir|life[ -]?steal/,
  },
  'Impulso veloz': {
    ...base,
    ...landed,
    frames: 18,
    power: 6,
    effect: '+25 % de movilidad durante 5 s',
    match: /veloc|veloz|speed|rapidez/,
  },
  'Onda de choque': {
    ...base,
    ...landed,
    power: 7,
    effect: 'empuja 1,5 m',
    match: /onda de choque|empuj|push|knockback/,
  },
  'Recarga de energía': {
    ...base,
    condition: 'de 35 a 55 de energía',
    ready: (a: Fighter) => a.energy <= 55,
    power: 5,
    effect: 'recupera 20 de energía',
    match: /recarga|energ/,
  },
  'Pulso aturdidor': {
    ...base,
    ...landed,
    power: 5,
    effect: 'aturde durante 0,6 s',
    match: /aturd|stun/,
  },
  'Enlace cooperativo': {
    ...base,
    ...landed,
    power: 6,
    effect: 'cura hasta 6 al aliado vivo más herido',
    match: /cooper|aliad|companero|team|ally/,
  },
  [transformation]: {
    ...base,
    condition: '60 de vida o menos',
    ready: (a: Fighter) => a.hp <= 60,
    power: 6,
    cooldown: 30,
    effect: '+25 % de movilidad y −30 % de daño recibido durante 5 s',
    match: /transform/,
  },
}
export type Ability = keyof typeof catalog
const finisher = { ...base, ...wounded, cost: 50, frames: 40, power: 12, cooldown: 30 }
export function techniqueFor(skill: Ability | typeof ultimate) {
  return skill === ultimate ? finisher : catalog[skill]
}
export function abilityFromPrompt(text: string): Ability {
  const s = text
    .slice(0, 2000)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  return (Object.keys(catalog) as Ability[]).find((key) => catalog[key].match.test(s)) ?? reactor
}
export function resolveAbility(value: unknown, tactic: Tactic, level: number): Ability {
  if (typeof value === 'string' && Object.hasOwn(catalog, value))
    return value === transformation && level < 40 ? reactor : (value as Ability)
  return tactic.focus === 'kick'
    ? 'Patada orbital'
    : tactic.style === 'counter'
      ? 'Réplica de plasma'
      : reactor
}
export function skillInfo(ability: Ability, level = 1): string {
  if (ability === transformation && level < 40)
    return 'Transformación solar desde nivel 40. ' + skillInfo(reactor, level)
  const skill = catalog[ability]
  return [
    ability +
      ' · ' +
      skill.condition +
      ' · ' +
      skill.cost +
      ' de energía · ' +
      skill.cooldown +
      ' s de recarga · ' +
      skill.effect +
      '. Se puede esquivar o bloquear.',
    level >= 5 && 'Pasiva · +1 de energía por segundo en recuperación.',
    level >= 15 && 'Técnica secundaria · +10 % de potencia en llaves.',
    level >= 25 &&
      'Supernova · una vez por combate con 40 de vida o menos y 50 de energía. Comparte recarga (30 s).',
  ]
    .filter(Boolean)
    .join(' ')
}

const specialties = [
  'Resistencia',
  'Agresión',
  'Evasión',
  'Táctica',
  'Ruptura',
  'Protección',
  'Recuperación',
  'Persecución',
]
export function specialtyFor(value: unknown, level: number) {
  return level >= 10 ? specialties.find((s) => s === value) : undefined
}
export function bonus(a: Fighter, specialty: string) {
  return a.specialty === specialty || a.secondary === specialty ? 0.05 : 0
}
export function activeBuff(a: Fighter, skill: Ability) {
  return a.buffSeconds > 0 && (a.skill === skill || a.skill === transformation)
}
export function onSpecialHit(a: Fighter, fighters: Fighter[], damage: number) {
  if (!a.hp) return
  switch (a.skill) {
    case 'Drenaje vital':
      a.hp = Math.min(100, a.hp + Math.min(5, damage))
      break
    case 'Recarga de energía':
      a.energy = Math.min(100, a.energy + 20)
      break
    case 'Enlace cooperativo': {
      const ally = fighters
        .filter((b) => b !== a && b.team === a.team && b.hp > 0)
        .sort((b, c) => b.hp - c.hp)[0]
      if (ally) ally.hp = Math.min(100, ally.hp + 6)
      break
    }
    case 'Guardia de acero':
    case 'Impulso veloz':
    case transformation:
      a.buffSeconds = 5
  }
}
