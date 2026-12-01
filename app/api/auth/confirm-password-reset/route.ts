import prisma from '../../../../lib/prisma';
import { authJson, hashPassword } from '../../../../lib/server-auth';
import { readResetBody, tokenHash } from '../../../../lib/password-reset';

export const runtime = 'nodejs';
const invalidToken = () => authJson({error:'Link inválido, expirado ou já utilizado.'}, 400);

export async function POST(request: Request) {
  const input = await readResetBody(request);
  if (input instanceof Response) return input;
  const {token,password} = (input ?? {}) as {token?:unknown,password?:unknown};
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return invalidToken();
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) {
    return authJson({error:'Use entre 12 e 256 caracteres.'}, 400);
  }
  const digest = tokenHash(token);
  const valid = () => ({passwordResetTokenHash:digest, passwordResetExpires:{gt:new Date()}, active:true});
  try {
    const user = await prisma.user.findFirst({where:valid(),select:{id:true}});
    if (!user) return invalidToken();
    const hash = await hashPassword(password);
    const result = await prisma.user.updateMany({
      where:{id:user.id,...valid()},
      data:{password:hash,passwordResetTokenHash:null,passwordResetExpires:null},
    });
    return result.count === 1 ? authJson({ok:true}) : invalidToken();
  } catch {
    return authJson({error:'Não foi possível atualizar a senha agora.'}, 503);
  }
}
