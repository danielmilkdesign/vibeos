const test = require('node:test');
const assert = require('node:assert/strict');
const {load} = require('./security-loader.cjs');
const {createHash} = require('node:crypto');
const origin = 'https://example.invalid';
const post = (body) => new Request(origin, {method:'POST', headers:{origin,'content-type':'application/json'}, body:JSON.stringify(body)});

test('solicitação não expõe conta ou token e limita reenvios', async (t) => {
 const previous = {...process.env};
 const oldFetch = global.fetch;
 t.after(() => {process.env = previous; global.fetch = oldFetch;});
 Object.assign(process.env,{RESEND_API_KEY:'test-only',PASSWORD_RESET_FROM:'sender@example.invalid',PASSWORD_RESET_ORIGIN:origin});
 let sent = 0, digest, claimed = false;
 const account = {id:'test-id',email:'test@example.invalid',updatedAt:new Date(0),active:true};
 const prisma = {user:{findUnique:async({where})=>where.email===account.email?account:null,updateMany:async({data})=>{
  if(claimed)return {count:0}; claimed=true; digest=data.passwordResetTokenHash;
  assert.equal(data.updatedAt,account.updatedAt); return {count:1};
 }}};
 global.fetch = async (url,init) => {
  assert.equal(url,'https://api.resend.com/emails'); sent++;
  const body=JSON.parse(init.body); assert.equal(body.to,account.email);
  const token=body.text.match(/#token=([a-f0-9]{64})/)[1];
  assert.equal(digest,createHash('sha256').update(token).digest('hex'));
  return new Response(null,{status:200});
 };
 const jobs = [];
 const {POST} = load('app/api/auth/request-password-reset/route.ts',{'next/server':{after:job=>jobs.push(job)},'../../../../lib/prisma':{__esModule:true,default:prisma},'./prisma':{__esModule:true,default:prisma}});
 const found=await POST(post({email:account.email}));
 const absent=await POST(post({email:'missing@example.invalid'}));
 await POST(post({email:account.email}));
 assert.equal(sent,0);
 for (const job of jobs) await job();
 assert.equal(found.status,200);assert.equal(absent.status,200);
 assert.deepEqual(await found.json(),{ok:true});assert.deepEqual(await absent.json(),{ok:true});assert.equal(sent,1);
});

test('confirmação atualiza o hash uma vez e rejeita token expirado', async () => {
 const token = 'a'.repeat(64);
 let digest = createHash('sha256').update(token).digest('hex');
 let expires = new Date(Date.now()-1000);
 let saved;
 const matches = (where) => digest === where.passwordResetTokenHash && expires > where.passwordResetExpires.gt && where.active;
 const prisma = {user:{findFirst:async({where})=>matches(where)?{id:'test-id'}:null,updateMany:async({where,data})=>{
   if(!matches(where))return {count:0};
   digest=data.passwordResetTokenHash; saved=data.password; return {count:1};
 }}};
 const mocks={'../../../../lib/prisma':{__esModule:true,default:prisma},'./prisma':{__esModule:true,default:prisma}};
 const {POST} = load('app/api/auth/confirm-password-reset/route.ts',mocks);
 const attempt = () => POST(post({token,password:'synthetic-password-new'}));
 assert.equal((await attempt()).status,400);
 expires=new Date(Date.now()+60_000);
 assert.deepEqual((await Promise.all([attempt(),attempt()])).map(r=>r.status).sort(),[200,400]);
 assert.equal(await load('lib/server-auth.ts',mocks).verifyPassword('synthetic-password-new',saved),true);
 assert.equal((await attempt()).status,400);
});

test('middleware permite as páginas e rotas de recuperação sem sessão', async () => {
 const {middleware} = load('middleware.ts',{'next/server':{NextResponse:{next:()=>new Response(null,{status:204}),json:(d,o)=>Response.json(d,o),redirect:()=>new Response(null,{status:307})}}});
 for(const path of ['/forgot-password','/reset-password','/api/auth/request-password-reset','/api/auth/confirm-password-reset']) {
  const request = new Request(origin+path); request.nextUrl=new URL(request.url);
  assert.equal((await middleware(request)).status,204,path);
 }
});
