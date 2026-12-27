import { useState, type FormEvent } from 'react'
import { login } from '../lib/pipelineApi'

export function LoginScreen({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await login(password)
      onLoggedIn()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not log in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full items-center justify-center bg-[var(--theme-window)] px-4 text-[var(--theme-text)]">
      <form
        onSubmit={(event) => void submit(event)}
        className="w-full max-w-sm space-y-3 rounded-[10px] border border-[var(--theme-border)] bg-[var(--theme-panel)] p-4"
      >
        <div>
          <div className="text-sm font-semibold">3D Pipeline</div>
          <p className="mt-1 font-mono text-[10px] text-[var(--theme-muted)]">
            Enter the pipeline password to save, load, and share topologies.
          </p>
        </div>
        <label className="block font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--theme-muted)]" htmlFor="pipeline-password">
          Password
        </label>
        <input
          id="pipeline-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoFocus
          className="w-full rounded-[5px] border border-[var(--theme-border)] bg-[var(--theme-surface)] px-2 py-1.5 font-mono text-[11px] text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
        />
        {error && <p className="font-mono text-[10px] text-[#F27570]">{error}</p>}
        <button
          type="submit"
          disabled={busy || password.length === 0}
          className="w-full rounded-[5px] border border-[var(--theme-accent)] px-2 py-1.5 font-mono text-[10px] text-[var(--theme-accent)] disabled:opacity-50"
        >
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </div>
  )
}
