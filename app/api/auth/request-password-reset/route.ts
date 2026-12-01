import { after } from 'next/server';
import prisma from '../../../../lib/prisma';
import { authJson } from '../../../../lib/server-auth';
import { createResetToken, readResetBody, resendIntervalMs, resetLifetimeMs, resetMailConfig, sendResetLink, tokenHash } from '../../../../lib/password-reset';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const input = await readResetBody(request);
  if (input instanceof Response) return input;
  const email = (input as {email?: unknown} | null)?.email;
  if (typeof email !== 'string' || email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
    return authJson({error:'Informe um e-mail válido.'}, 400);
  }
  const config = resetMailConfig();
  if (!config) return authJson({error:'Recuperação por e-mail indisponível.'}, 503);
  const emailKey = email.trim().toLowerCase();

  // Send the same response before looking up an account or contacting the mail provider.
  after(async () => {
    try {
      const user = await prisma.user.findUnique({where:{email:emailKey},select:{id:true,email:true,active:true,updatedAt:true}});
      if (!user?.active) return;
      const now = Date.now();
      const token = createResetToken();
      const digest = tokenHash(token);
      const issued = await prisma.user.updateMany({
        where:{id:user.id,email:user.email,active:true,updatedAt:user.updatedAt,OR:[
          {passwordResetExpires:null},
          {passwordResetExpires:{lte:new Date(now + resetLifetimeMs - resendIntervalMs)}},
        ]},
        data:{passwordResetTokenHash:digest,passwordResetExpires:new Date(now + resetLifetimeMs),updatedAt:user.updatedAt},
      });
      if (issued.count === 1) await sendResetLink(config,user.email,token);
    } catch {
      // Never log recipient, secret, URL or the provider's response.
      console.error('Falha no processamento da recuperação de senha.');
    }
  });
  return authJson({ok:true});
}
