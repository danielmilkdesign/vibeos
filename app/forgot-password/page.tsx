'use client';
import { useState, type FormEvent } from 'react';

export default function ForgotPasswordPage() {
  const [busy,setBusy] = useState(false);
  const [sent,setSent] = useState(false);
  const [error,setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get('email');
    setBusy(true); setError('');
    try {
      const response = await fetch('/api/auth/request-password-reset', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});
      if (!response.ok) throw new Error('Não foi possível solicitar o link agora. Tente novamente mais tarde.');
      setSent(true);
    } catch (error) { setError(error instanceof Error ? error.message : 'Não foi possível solicitar o link.'); }
    finally { setBusy(false); }
  }
  return <main className="grid min-h-screen place-items-center bg-background p-6 text-foreground">
    <section className="w-full max-w-md space-y-5 rounded-2xl border border-border bg-card p-6 sm:p-8" aria-labelledby="page-title">
      <h1 id="page-title" className="text-2xl font-bold">Recuperar acesso</h1>
      {sent ? <p role="status" className="text-muted-foreground">Se houver uma conta ativa para esse e-mail, você receberá um link para criar uma nova senha. Confira também a caixa de spam.</p> :
        <form onSubmit={submit} className="space-y-4">
          <p className="text-muted-foreground">Informe o e-mail usado para entrar no Vibe OS.</p>
          <label htmlFor="email" className="block font-medium">E-mail</label>
          <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} className="w-full rounded-lg border border-outline bg-input px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          {error && <p role="alert" className="text-error">{error}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-primary px-4 py-3 font-semibold text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50">{busy ? 'Solicitando…' : 'Enviar link'}</button>
        </form>}
      <a href="/login" className="rounded text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Voltar ao login</a>
    </section>
  </main>;
}
