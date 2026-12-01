import { createHash, randomBytes } from 'node:crypto';
import { authJson, readRequestText, sameOrigin } from './server-auth';

export const resetLifetimeMs = 30 * 60_000;
export const resendIntervalMs = 5 * 60_000;
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const createResetToken = () => randomBytes(32).toString('hex');

export async function readResetBody(request: Request): Promise<unknown> {
  if (!sameOrigin(request)) return authJson({error:'Origem não autorizada.'}, 403);
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return authJson({error:'JSON obrigatório.'}, 415);
  }
  try { return JSON.parse(await readRequestText(request, 8192)); }
  catch { return authJson({error:'JSON inválido.'}, 400); }
}

export function resetMailConfig() {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.PASSWORD_RESET_FROM;
  const origin = process.env.PASSWORD_RESET_ORIGIN;
  if (!apiKey || !from || !origin) return null;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.origin !== origin) return null;
    return { apiKey, from, origin };
  } catch { return null; }
}

export async function sendResetLink(config: NonNullable<ReturnType<typeof resetMailConfig>>, to: string, token: string) {
  const link = `${config.origin}/reset-password#token=${token}`;
  const result = await fetch('https://api.resend.com/emails', {
    method:'POST',
    headers:{Authorization:`Bearer ${config.apiKey}`,'Content-Type':'application/json'},
    body:JSON.stringify({from:config.from,to,subject:'Redefinição de senha — Vibe OS',text:`Abra o link para escolher uma nova senha (válido por 30 minutos):\n\n${link}\n\nSe você não solicitou a redefinição, ignore este e-mail.`}),
    signal:AbortSignal.timeout(5000),
  });
  if (!result.ok) throw new Error('O provedor recusou o envio.');
}
