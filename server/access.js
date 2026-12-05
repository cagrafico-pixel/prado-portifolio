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
