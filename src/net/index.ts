export type * from './types'
export { Network } from './network'
export function inviteLink(
  transport: 'peer' | 'server',
  code: string,
  role: 'player' | 'spectator' = 'player',
) {
  const url = new URL(location.pathname, location.origin)
  url.search = new URLSearchParams({ transport, code, role }).toString()
  return url.href
}
