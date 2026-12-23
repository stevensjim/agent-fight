import type { Provider } from './protocol'
const encode = (s: string) => new TextEncoder().encode(s)
const pack = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const unpack = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const slot = (provider: Provider) => 'agent-fight.vault.' + provider

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (password.length < 10) throw Error('Usa una contraseña de al menos 10 caracteres.')
  const base = await crypto.subtle.importKey('raw', encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export function saved(provider: Provider) {
  try {
    return !!localStorage.getItem(slot(provider))
  } catch {
    return false
  }
}
export function erase(provider: Provider) {
  localStorage.removeItem(slot(provider))
}
export async function save(provider: Provider, key: string, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encode(provider) },
    await derive(password, salt),
    encode(key),
  )
  localStorage.setItem(
    slot(provider),
    JSON.stringify([pack(salt), pack(iv), pack(new Uint8Array(data))]),
  )
}
export async function unlock(provider: Provider, password: string) {
  try {
    const [salt, iv, data] = JSON.parse(localStorage.getItem(slot(provider))!)
    const clear = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unpack(iv), additionalData: encode(provider) },
      await derive(password, unpack(salt)),
      unpack(data),
    )
    return new TextDecoder().decode(clear)
  } catch {
    throw Error('Contraseña incorrecta o bóveda dañada.')
  }
}
