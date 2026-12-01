'use client';
import { useEffect, useState, type FormEvent } from 'react';

export default function ResetPasswordPage() {
  const [token,setToken] = useState<string | null>(null);
  const [busy,setBusy] = useState(false);
  const [done,setDone] = useState(false);
  const [error,setError] = useState('');
  useEffect(() => {
    const fragment = window.location.hash;
    if (!fragment) { setToken(previous => previous ?? ''); return; }
    setToken(new URLSearchParams(fragment.slice(1)).get('token') ?? '');
    window.history.replaceState(null,'',window.location.pathname);
  }, []);
  const validLink = token !== null && /^[a-f0-9]{64}$/.test(token);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validLink) return;
    const data = new FormData(event.currentTarget);
    const password = data.get('password');
    if (password !== data.get('confirmation')) { setError('As senhas não coincidem.'); return; }
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/confirm-password-reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,password})});
      if (response.status === 400) { setError('Este link não pôde ser usado. Solicite outro.'); return; }
      if (!response.ok) throw new Error();
      setDone(true); setToken('');
    } catch { setError('Não foi possível atualizar a senha agora. Tente novamente.'); }
    finally { setBusy(false); }
  }
  return <main className="grid min-h-screen place-items-center bg-background p-6 text-foreground">
    <section className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-card p-6 sm:p-8" aria-labelledby="page-title">
      <h1 id="page-title" className="text-2xl font-bold">{done ? 'Senha atualizada' : 'Criar nova senha'}</h1>
      {done ? <p role="status" className="text-muted-foreground">Entre no Vibe OS com a nova senha.</p> : token === null ?
        <p role="status" className="text-muted-foreground">Verificando link…</p> : !validLink ?
        <p role="alert" className="text-error">Abra o link recebido por e-mail ou solicite um novo.</p> :
        <form onSubmit={submit} className="space-y-4">
          <p id="password-help" className="text-muted-foreground">Use de 12 a 256 caracteres.</p>
          <label htmlFor="password" className="block font-medium">Nova senha</label>
          <input id="password" name="password" type="password" autoComplete="new-password" aria-describedby="password-help" minLength={12} maxLength={256} required className="w-full rounded-lg border border-outline bg-input px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          <label htmlFor="confirmation" className="block font-medium">Confirmar nova senha</label>
          <input id="confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={256} required className="w-full rounded-lg border border-outline bg-input px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          {error && <p role="alert" className="text-error">{error}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-primary px-4 py-3 font-semibold text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50">{busy ? 'Salvando…' : 'Salvar nova senha'}</button>
        </form>}
      <div className="flex flex-wrap gap-4">
        <a href="/login" className="rounded text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Voltar ao login</a>
        {!done && <a href="/forgot-password" className="rounded text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Solicitar outro link</a>}
      </div>
    </section>
  </main>;
}
