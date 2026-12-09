for(const form of document.querySelectorAll('#loginForm,#passwordForm,#logoutForm')){
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  const button=form.querySelector('button'),status=form.querySelector('[role=status]');
  const input=Object.fromEntries(new FormData(form));
  if(form.id==='passwordForm'&&input.confirm!==input.newPassword){status.textContent='As novas senhas devem coincidir.';return;}
  const login=form.id==='loginForm',logout=form.id==='logoutForm';
  button.disabled=true;status.textContent='';
  try{
   const result=await fetch(login?'/api/login':logout?'/api/logout':'/api/password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
   if(!result.ok)throw Error(await result.text());
   if(login||logout){location.assign(login?'/admin/editor':'/admin');return;}
   form.reset();status.textContent='Senha atualizada.';
  }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
 });
}

// Only the login page contains these views. Keep the token out of HTTP URLs,
// browser history after load, and all persistent browser storage.
{
 const loginView=document.getElementById('loginView');
 if(loginView){
  const recoveryView=document.getElementById('recoveryView'),resetView=document.getElementById('resetView');
  let recoveryToken=/^#redefinir=([a-f0-9]{64})$/.exec(location.hash)?.[1]||'';
  const show=view=>{loginView.hidden=view!=='login';recoveryView.hidden=view!=='recovery';resetView.hidden=view!=='reset';};
  if(recoveryToken){history.replaceState(null,'',location.pathname);show('reset');}
  else if(location.hash==='#recuperar')show('recovery');
  document.getElementById('recoveryLink').addEventListener('click',event=>{event.preventDefault();show('recovery');});
  const recoveryForm=document.getElementById('recoveryForm'),resetForm=document.getElementById('resetForm');
  for(const form of [recoveryForm,resetForm])form.addEventListener('submit',async event=>{
   event.preventDefault();const reset=form===resetForm,button=form.querySelector('button'),status=form.querySelector('[role=status]');
   const input=Object.fromEntries(new FormData(form));
   if(reset&&input.newPassword!==input.confirm){status.textContent='As novas senhas devem coincidir.';return;}
   if(reset)input.token=recoveryToken;
   button.disabled=true;status.textContent='';
   try{
    const response=await fetch(reset?'/api/recovery/reset':'/api/recovery/request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(reset?input:{})});
    if(!response.ok)throw Error(await response.text());
    if(reset){recoveryToken='';form.reset();show('login');document.querySelector('#loginForm [role=status]').textContent='Senha alterada. Entre novamente com o usuário admin.';}
    else status.textContent=await response.text();
   }catch(error){status.textContent=error.message;}finally{button.disabled=false;}
  });
 }
}
