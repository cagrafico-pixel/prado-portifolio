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
  delete data.reset;
 }
 const token=randomHex(32);
 Object.assign(data,{session:await tokenHash(token),expires:Date.now()+sessionSeconds*1000,failures:0,retryAt:0});
 if(!await persistAccount(bucket,record))return textResponse('O acesso foi atualizado em outra janela. Tente novamente.',409);
 return sessionResponse(token);
}

// Recovery is opt-in, server-only, and restricted to a preconfigured mailbox.
const resetLifetime=20*60*1000;
const resetCooldown=5*60*1000;
// Small bounded per-instance budget against abusive recovery traffic;
// successful email delivery remains separately limited in durable storage.
const recoveryWindows={request:{until:0,count:0},reset:{until:0,count:0}};
function recoveryAllowed(kind){
 const window=recoveryWindows[kind],now=Date.now();
 if(window.until<=now){window.until=now+60000;window.count=0;}
 return ++window.count<=60;
}
function recoveryConfig(){
 const {RESEND_API_KEY:key,PRADO_RECOVERY_EMAIL:to,PRADO_RECOVERY_FROM:from,PUBLIC_ORIGIN}=process.env;
 if(!key||!to||!from||!PUBLIC_ORIGIN||!/^\S+@\S+\.\S+$/.test(to))return null;
 try{
  const url=new URL(PUBLIC_ORIGIN);
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)return null;
  return {key,to,from,origin:url.origin};
 }catch{return null;}
}
const recoveryAccepted=()=>textResponse('Se o envio estiver disponível, você receberá o link no e-mail de recuperação cadastrado. Confira também o spam. Se já solicitou, utilize o link ainda válido.',202);
async function requestRecovery(request,bucket,config){
 const record=await account(bucket),data=record.data,now=Date.now();
 // Persistent account-level throttling survives server restarts. Do not
 // replace a still-valid link on an unauthenticated request.
 if(data.resetNextAt>now||data.reset?.expires>now)return recoveryAccepted();
 const token=randomHex(32),digest=await tokenHash(token);
 data.reset={hash:digest,expires:now+resetLifetime};data.resetNextAt=now+resetCooldown;
 if(!await persistAccount(bucket,record))return recoveryAccepted();
 const link=new URL('/admin/login.php',config.origin);link.hash='redefinir='+token;
 try{
  const response=await fetch('https://api.resend.com/emails',{
   method:'POST',redirect:'error',signal:AbortSignal.any([request.signal,AbortSignal.timeout(10000)]),
   headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json'},
   body:JSON.stringify({from:config.from,to:[config.to],subject:'Prado Design Studio | Recuperação de acesso',text:'Seu usuário é admin. Para definir uma nova senha, abra o link abaixo (válido por 20 minutos e de uso único):\n\n'+link.href+'\n\nSe você não solicitou, ignore este e-mail. Sua senha atual não foi alterada.'})
  });
  if(!response.ok){
   await response.body?.cancel().catch(()=>{});
   // A definitive rejection permits a new request after the cooldown.
   if(response.status>=400&&response.status<500&&response.status!==408){
    const latest=await account(bucket);
    if(latest.data.reset?.hash===digest){delete latest.data.reset;await persistAccount(bucket,latest);}
   }
   console.warn('Recuperação: provedor de e-mail HTTP',response.status);
   return textResponse('Não foi possível enviar o e-mail agora. Tente novamente em alguns minutos.',503);
  }
  await response.body?.cancel().catch(()=>{});
  return recoveryAccepted();
 }catch{
  // Delivery may have happened before a timeout: keep the token valid.
  console.warn('Recuperação: comunicação com provedor de e-mail indisponível');
  return textResponse('Não foi possível confirmar o envio. Confira o e-mail antes de solicitar novamente.',503);
 }
}
async function finishRecovery(request,bucket){
 const input=await request.json().catch(()=>null);
 if(!input||typeof input.token!=='string'||!(/^[a-f0-9]{64}$/).test(input.token))return textResponse('Link inválido ou expirado.',400);
 if(typeof input.newPassword!=='string'||input.newPassword.trim().length<16||input.newPassword.length>1024||input.newPassword!==input.confirm)return textResponse('Informe e confirme uma nova senha com pelo menos 16 caracteres.',400);
 const record=await account(bucket),data=record.data;
 if(!data.reset||data.reset.expires<=Date.now()||await tokenHash(input.token)!==data.reset.hash)return textResponse('Link inválido ou expirado.',400);
 data.salt=randomHex(16);data.hash=await passwordHash(input.newPassword,data.salt);
 if(data.reset.expires<=Date.now())return textResponse('Link inválido ou expirado.',400);
 delete data.reset;delete data.session;delete data.expires;
 data.failures=0;data.retryAt=0;
 // The same conditional write consumes the token, changes the password,
 // and revokes all previous sessions. Concurrent redemption cannot win twice.
 if(!await persistAccount(bucket,record))return textResponse('O acesso foi atualizado. Tente novamente.',409);
 return sessionResponse('');
}
