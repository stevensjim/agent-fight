import { useState } from 'react'
import { cloud, local, type Provider } from './protocol'
import { connect, connected, disconnect, models } from './index'
import { saved, unlock } from './vault'

export function Providers() {
  const [provider, select] = useState<Provider>('Groq')
  const [key, setKey] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const remote = Object.hasOwn(cloud, provider)
  const stored = remote && saved(provider)
  const active = connected(provider).length
  function clear() {
    setKey('')
    setPassword('')
    setRemember(false)
    setMessage('')
    setError('')
  }
  async function run(action: 'connect' | 'unlock' | 'forget' | 'lock') {
    setBusy(true)
    clear()
    try {
      if (action === 'lock' || action === 'forget') {
        disconnect(provider, action === 'forget')
        setMessage(action === 'lock' ? 'Sesión cerrada.' : 'Clave eliminada.')
      } else {
        const secret = action === 'unlock' ? await unlock(provider, password) : key.trim()
        const ids = await connect(
          provider,
          secret,
          action === 'connect' && remember ? password : undefined,
        )
        setMessage(provider + ' conectado · ' + ids.length + ' modelos')
      }
    } catch (e) {
      setError(e instanceof Error && e.name === 'Error' ? e.message : 'No se pudo acceder a la bóveda.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="box stack">
      <h2>Proveedores de IA</h2>
      <p className="muted">
        Integrado funciona sin conexión. Elige el modelo de cada agente en el gimnasio.
      </p>
      <label>
        Proveedor
        <select
          value={provider}
          disabled={busy}
          onChange={(e) => {
            clear()
            select(e.target.value as Provider)
          }}
        >
          {Object.keys({ ...cloud, ...local }).map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      {provider === 'Groq' && (
        <div className="stack">
          <div className="row">
            <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer">
              Crear clave personal de Groq ↗
            </a>
            <a href="https://console.groq.com/settings/limits" target="_blank" rel="noreferrer">
              Consultar mi cuota ↗
            </a>
          </div>
          <p>
            Mostramos los modelos de chat disponibles de la selección del plan gratuito. Comprueba que tu
            cuenta permanezca en Free.
          </p>
        </div>
      )}
      {remote ? (
        <div className="stack">
          <p className="muted">
            Usa solo tu clave personal. El servidor procesa la clave y envía tus instrucciones y el
            contexto al proveedor. Puede haber cargos. La lista de modelos no garantiza saldo ni
            compatibilidad.
          </p>
          <label>
            Clave personal
            <input
              autoComplete="off"
              type="password"
              disabled={busy}
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          </label>
          <label className="row">
            <input
              type="checkbox"
              checked={remember}
              disabled={busy}
              onChange={(e) => setRemember(e.target.checked)}
            />
            Guardar cifrada en este navegador{stored ? ' y reemplazar la anterior' : ''}
          </label>
          {(remember || stored) && (
            <label>
              Contraseña de la bóveda (mínimo 10 caracteres)
              <input
                autoComplete="off"
                type="password"
                disabled={busy}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
        </div>
      ) : (
        <p className="muted">
          Inicia {provider} en {local[provider as keyof typeof local]} y permite el origen de esta
          página. La conexión es directa desde el navegador.
        </p>
      )}
      <div className="row">
        <button
          type="button"
          className="primary"
          disabled={busy || (remote && (!key.trim() || (remember && password.length < 10)))}
          onClick={() => run('connect')}
        >
          Conectar y listar
        </button>
        {stored && (
          <button type="button" disabled={busy || !password} onClick={() => run('unlock')}>
            Desbloquear
          </button>
        )}
        {!!active && (
          <button type="button" disabled={busy} onClick={() => run('lock')}>
            Desconectar
          </button>
        )}
        {stored && (
          <button type="button" disabled={busy} onClick={() => run('forget')}>
            Olvidar clave
          </button>
        )}
      </div>
      <div role="status">{busy ? 'Procesando…' : message}</div>
      {error && <p role="alert">{error}</p>}
      <details>
        <summary>Modelos activos ({models().length})</summary>
        <ul style={{ maxHeight: 240, overflow: 'auto', overflowWrap: 'anywhere' }}>
          {models().map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </details>
    </section>
  )
}
