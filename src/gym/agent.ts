import type { Personality } from '../game'
export type Agent = {
  id: string
  name: string
  color: string
  variant: number
  model: string
  identity: string
  memory: string[]
  level: number
  wins: number
  losses: number
  specialty: string
  secondary?: string
  personality: Personality
}
export const palette = [
  '#ff372a',
  '#187aff',
  '#ecbb41',
  '#ae65fe',
  '#1cddaf',
  '#ff628c',
  '#00c8ff',
  '#e6e9ec',
]
export const styles = {
  balanced: 'Equilibrado',
  pressure: 'Agresivo',
  counter: 'Contraataque',
  grappler: 'Sumisión',
  defensive: 'Defensivo',
  evasive: 'Evasivo',
}
export function newAgent(name: string, identity: string, variant = 0): Agent {
  return {
    id: crypto.randomUUID(),
    name,
    identity,
    color: palette[variant % palette.length]!,
    variant,
    model: 'Integrado',
    memory: [],
    level: 1,
    wins: 0,
    losses: 0,
    specialty: '',
    personality: 'Calculador',
  }
}
export function initialRoster() {
  return [
    newAgent('Vértice', 'Boxeador agresivo, presiona y lanza ganchos. Si está cansado, remata.', 0),
    newAgent('Spectra', 'Esquiva, mantén la distancia y castiga con patadas cuando esté cansado.', 1),
    newAgent('Atlas', 'Cuida tu guardia y ahorra energía. Busca el derribo y la sumisión.', 2),
    newAgent('Kairo', 'Contraataca con puños. Si está herido, presiona.', 3),
  ]
}
