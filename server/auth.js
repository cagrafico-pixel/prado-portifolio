const authKey='admin/credentials-v1';
const sessionSeconds=8*60*60;
const encoder=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
const randomHex=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const tokenHash=async token=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(token)));
async function passwordHash(password,salt){
 const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:100000},key,256));
}
async function account(bucket){
 const obj=await bucket.get(authKey);
 if(obj)return {data:await obj.json(),etag:obj.etag};
 const data={...initialCredential,failures:0,retryAt:0};
 const created=await bucket.put(authKey,JSON.stringify(data),{onlyIf:{etagDoesNotMatch:'*'}});
 if(created)return {data,etag:created.etag};
 const current=await bucket.get(authKey);if(!current)throw Error('Falha ao inicializar conta');
 return {data:await current.json(),etag:current.etag};
}
async function persistAccount(bucket,record){
 return bucket.put(authKey,JSON.stringify(record.data),{onlyIf:record.etag?{etagMatches:record.etag}:{etagDoesNotMatch:'*'}});
}
async function authenticated(request,data){
 const token=(request.headers.get('Cookie')||'').match(/(?:^|;\s*)__Host-prado=([a-f0-9]{64})(?:;|$)/)?.[1];
 return Boolean(token&&data.expires>Date.now()&&await tokenHash(token)===data.session);
}
function sessionResponse(token){
 return new Response(null,{status:204,headers:{'Set-Cookie':'__Host-prado='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(token?sessionSeconds:0),'Cache-Control':'no-store'}});
}
async function changeAccess(path,request,bucket,record){
 const data=record.data;
 if(path==='/api/logout'){
  delete data.session;
  if(!await persistAccount(bucket,record))return textResponse('Atualize a página e tente novamente.',409);
  return sessionResponse('');
 }
 const input=await request.json().catch(()=>null);
 if(!input||typeof input.password!=='string'||input.password.length>1024)return textResponse('Confira os dados informados.',400);
 if(data.retryAt>Date.now())return textResponse('Muitas tentativas. Tente novamente em alguns minutos.',429);
 if((path==='/api/login'&&input.username!=='admin')||await passwordHash(input.password,data.salt)!==data.hash){
  data.failures=(data.retryAt?0:data.failures)+1;
  data.retryAt=data.failures>=6?Date.now()+300000:0;
  await persistAccount(bucket,record);
  return textResponse('Usuário ou senha incorretos.',401);
 }
 if(path==='/api/password'){
  if(typeof input.newPassword!=='string'||input.newPassword.trim().length<16||input.newPassword.length>1024)return textResponse('Informe uma nova senha com pelo menos 16 caracteres.',400);
  data.salt=randomHex(16);data.hash=await passwordHash(input.newPassword,data.salt);
 }
 const token=randomHex(32);
 Object.assign(data,{session:await tokenHash(token),expires:Date.now()+sessionSeconds*1000,failures:0,retryAt:0});
 if(!await persistAccount(bucket,record))return textResponse('O acesso foi atualizado em outra janela. Tente novamente.',409);
 return sessionResponse(token);
}
