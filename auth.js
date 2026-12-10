
'use strict';
(()=>{
const status=document.getElementById('cloudStatus'),form=document.getElementById('accountForm'),open=document.getElementById('openAccount'),logout=document.getElementById('logoutAccount'),actions=document.getElementById('cloudActions');
if(!window.supabase){status.textContent='No se pudo cargar el inicio de sesión. Necesitas conexión para iniciar sesión. Vuelve a cargar la página.';open.disabled=true;return}
async function boundedFetch(input,init={}){const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);const abort=()=>controller.abort();if(init.signal?.aborted)controller.abort();else init.signal?.addEventListener('abort',abort,{once:true});try{return await fetch(input,{...init,signal:controller.signal})}finally{clearTimeout(timeout);init.signal?.removeEventListener('abort',abort)}}
const client=window.supabase.createClient('https://nughauzrbwwmyumkqjez.supabase.co',"sb_publishable_awi-cCQxPd465kNBL3n57g_d5hqO0DD",{global:{fetch:boundedFetch},auth:{storageKey:'gm-ges-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
window.gmGesAuthClient=client;
const storage={getItem(k){try{return localStorage.getItem(k)}catch{return null}},setItem(k,v){try{localStorage.setItem(k,v)}catch{}},removeItem(k){try{localStorage.removeItem(k)}catch{}}};
let needsSubjectSetup=false;
let user=null,version=null,ready=false,dirty=false,saving=false,timer=null,generation=0,conflict=false,initialised=false;

window.sharedExams=[];window.isExamPublisher=false;
let sharedRequest=0;
async function loadSharedExams(){
 const uid=user?.id,request=++sharedRequest;
 if(!uid){window.sharedExams=[];window.isExamPublisher=false;return}
 try{
 const {data,error}=await client.rpc('get_gm_ges_shared_exams');
 if(request!==sharedRequest||user?.id!==uid)return;
 if(error)throw error;
 window.isExamPublisher=data.publisher_id===uid;
 window.sharedExams=normaliseExams(Array.isArray(data.exams)?data.exams:[]);
 const note=document.getElementById('sharedExamStatus');
 if(note)note.textContent=window.isExamPublisher?'Los exámenes de tu cuenta se comparten con todos cuando se guardan.':'Exámenes compartidos actualizados. Solo la cuenta que los publica puede modificarlos.';
 renderCalendar();renderExams();
 }catch(e){if(user?.id===uid){const note=document.getElementById('sharedExamStatus');if(note)note.textContent='No se pudieron actualizar los exámenes compartidos. Se reintentará automáticamente.'}}
}
setInterval(()=>{if(!document.hidden&&user)loadSharedExams()},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&user)loadSharedExams()});

const blank=()=>({termEnds:normaliseTermEnds(null),absences:{},holidays:{},percentage:20,rule:'reach',excludedSubjects:[],subjectsConfigured:false,exams:defaultExams()});
function normalise(value){const v=value&&typeof value==='object'?value:{};const out=blank();const abs=v.absences&&typeof v.absences==='object'?v.absences:{};for(const [k,val]of Object.entries(abs))if(/^\d{4}-\d{2}-\d{2}_[0-5]$/.test(k)&&val===true)out.absences[k]=true;const hol=v.holidays&&typeof v.holidays==='object'?v.holidays:{};for(const [k,val]of Object.entries(hol))if(/^\d{4}-\d{2}-\d{2}$/.test(k)&&typeof val==='string')out.holidays[k]=val.slice(0,200);const p=Number(v.percentage);out.percentage=Number.isFinite(p)&&p>0&&p<=100?p:20;out.rule=v.rule==='exceed'?'exceed':'reach';out.termEnds=normaliseTermEnds(v.termEnds);out.excludedSubjects=Array.isArray(v.excludedSubjects)?[...new Set(v.excludedSubjects.filter(id=>Object.hasOwn(subjects,id)))]:[];out.subjectsConfigured=v.subjectsConfigured===true;out.exams=normaliseExams(v.exams);out.juntaAttendance=window.normaliseJuntaSettings(v.juntaAttendance);Object.assign(out,window.normaliseCourseData(v));return out}
function readLocal(k){try{return normalise(JSON.parse(storage.getItem(k)))}catch(e){return blank()}}
function payload(){return {state:normalise(state),theme:document.documentElement.dataset.theme,reminders:{holidays:alerts.holidays,weekly:alerts.weekly,day:alerts.day,time:alerts.time}}}
function applyData(data){state=normalise(data.state);if(data.theme==='dark'||data.theme==='light'){document.documentElement.dataset.theme=data.theme;storage.setItem('aulaControlTheme',data.theme);updateTheme()}if(data.reminders){const r=data.reminders;alerts.holidays=r.holidays!==false;alerts.weekly=r.weekly!==false;alerts.day=Number.isInteger(r.day)&&r.day>=0&&r.day<=6?r.day:5;alerts.time=/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)?r.time:'17:00';storage.setItem(PREFS,JSON.stringify(alerts))}storage.setItem(window.cloudStoreKey,JSON.stringify(state));render()}
function setBusy(b){document.body.classList.toggle('cloud-loading',b);logout.disabled=b;document.getElementById('importGuest').disabled=b}
window.queueCloudSave=()=>{if(!user||!ready)return;dirty=true;storage.setItem(STORE+':pending:'+user.id,JSON.stringify({data:payload(),version}));clearTimeout(timer);status.textContent=conflict?'Hay cambios sin sincronizar. Exporta tu copia antes de recargar los datos de la cuenta.':'Cambios guardados en este dispositivo. Sincronizando…';if(!conflict)timer=setTimeout(flush,500)};
async function flush(){if(!ready||!user||!dirty||saving||conflict)return;saving=true;const uid=user.id,epoch=generation;try{while(dirty&&epoch===generation){dirty=false;const next=payload();let result;if(version===null){result=await client.from('gm_ges_user_data').insert({user_id:uid,data:next,version:1}).select('version').single()}else{result=await client.from('gm_ges_user_data').update({data:next,version:version+1,updated_at:new Date().toISOString()}).eq('user_id',uid).eq('version',version).select('version').maybeSingle()}if(epoch!==generation)return;if(result.error){if(result.error.code==='23505')conflict=true;throw result.error}if(!result.data){conflict=true;throw Error('Los datos han cambiado en otro dispositivo. Exporta tu copia local y recarga la cuenta para evitar sobrescribirlos.')}version=result.data.version;if(dirty)storage.setItem(STORE+':pending:'+uid,JSON.stringify({data:payload(),version}));else storage.removeItem(STORE+':pending:'+uid);status.textContent='Todos los cambios guardados en tu cuenta.'}}catch(e){if(epoch===generation){dirty=true;status.textContent=conflict?'Los datos han cambiado en otro dispositivo. Exporta tu copia local antes de recargar la cuenta.':'No se pudo sincronizar. Tu copia local sigue guardada; pulsa Sincronizar al recuperar la conexión.'}}finally{saving=false;if(dirty&&!conflict&&ready&&epoch===generation&&navigator.onLine)/* retry only on explicit action or next edit */{} }}
async function loadCloud(uid,epoch){needsSubjectSetup=false;setBusy(true);try{const {data,error}=await client.from('gm_ges_user_data').select('data,version').eq('user_id',uid).maybeSingle();if(epoch!==generation)return;if(error)throw error;version=data?data.version:null;conflict=false;dirty=false;let pending=null;try{pending=JSON.parse(storage.getItem(STORE+':pending:'+uid))}catch(e){}if(pending&&pending.data){applyData(pending.data);dirty=true;conflict=pending.version!==version;ready=true;status.textContent=conflict?'Hay cambios locales pendientes y cambios en otro dispositivo. Exporta tu copia antes de recargar.':'Recuperando cambios pendientes…';if(!conflict)setTimeout(flush,0);return}if(data)applyData(data.data);else{needsSubjectSetup=true;state=blank();state.subjectsConfigured=true;Object.assign(state,window.normaliseCourseData({academicYear:document.getElementById("registrationYear").value}));storage.setItem(window.cloudStoreKey,JSON.stringify(state));render()}ready=true;status.textContent=data?'Datos de tu cuenta cargados.':'Tu cuenta está lista. Puedes copiar los datos que ya tenías en este navegador.'}catch(e){if(epoch!==generation)return;ready=false;status.textContent='No se pudieron cargar tus datos. Se muestra tu copia local; pulsa Sincronizar para reintentar.'}finally{if(epoch===generation){setBusy(false);document.body.classList.toggle('cloud-loading',!ready);window.cloudReady=ready;renderSubjectSelectionStatus()}}}
async function handleSession(session,promptSubjects=false){const next=session?.user||null;if(initialised&&next?.id===user?.id&&!document.body.classList.contains('auth-locked'))return;if(next){const verified=await client.auth.getUser();if(verified.error||!verified.data.user){initialised=false;ready=false;window.cloudReady=false;window.isCloudSignedIn=false;window.gmGesUserId=null;window.gmGesClass?.setUser(null);window.gmGesNews?.setSession(client,null);document.body.classList.add('auth-locked');status.textContent='No se pudo verificar tu sesión. Comprueba la conexión e inicia sesión de nuevo.';form.classList.remove('hide');logout.classList.remove('hide');return}if(verified.data.user.id!==next.id)return}initialised=true;generation++;const epoch=generation;clearTimeout(timer);ready=false;dirty=false;conflict=false;version=null;user=next;window.gmGesUserId=user?.id||null;window.gmGesClass?.setUser(window.gmGesUserId);window.gmGesNews?.setSession(client,window.gmGesUserId);sharedRequest++;window.sharedExams=[];window.isExamPublisher=false;window.isCloudSignedIn=!!user;window.cloudReady=false;document.body.classList.toggle('auth-locked',!user);if(document.getElementById('subjectDialog').open)document.getElementById('subjectDialog').close();window.cloudStoreKey=user?STORE+':'+user.id:STORE;state=user?readLocal(window.cloudStoreKey):blank();render();form.classList.toggle('hide',!!user);open.classList.toggle('hide',!!user);logout.classList.toggle('hide',!user);actions.classList.toggle('hide',!user);document.getElementById('accountTitle').textContent=user?'Cuenta: '+user.email:'Inicia sesión o crea tu cuenta';document.getElementById('accountPassword').value='';if(user){await loadCloud(user.id,epoch);await loadSharedExams();if(epoch===generation&&ready&&needsSubjectSetup){needsSubjectSetup=false;window.queueCloudSave();await flush();if(epoch===generation)window.openSubjectPicker()}}else{setBusy(false);status.textContent='Introduce tu correo y contraseña para acceder. Si todavía no tienes cuenta, pulsa Crear cuenta.'}}
open.onclick=()=>{form.classList.toggle('hide');if(!form.classList.contains('hide'))document.getElementById('accountEmail').focus()};
form.onsubmit=async e=>{e.preventDefault();const mode=e.submitter?.value||'login',email=document.getElementById('accountEmail').value.trim(),password=document.getElementById('accountPassword').value;if(mode==='signup'&&password.length<8){status.textContent='Para crear una cuenta utiliza al menos 8 caracteres.';return}const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);status.textContent=mode==='signup'?'Creando cuenta…':'Entrando…';try{const {data,error}=mode==='signup'?await client.auth.signUp({email,password,options:{emailRedirectTo:(window.gmGesAppRoot||location.origin+location.pathname)}}):await client.auth.signInWithPassword({email,password});if(error)throw error;if(mode==='signup'&&!data.session){status.textContent='Revisa tu correo para confirmar la cuenta. Después vuelve a esta web y pulsa Entrar.';document.getElementById('accountPassword').value=''}else await scheduleSession(data.session)}catch(e){status.textContent=authMessage(e)}finally{buttons.forEach(b=>b.disabled=false)}};
logout.onclick=async()=>{if(dirty){await flush();if(dirty&&!confirm('Hay cambios que todavía no están guardados en tu cuenta. Permanecerán en este dispositivo. ¿Cerrar sesión?'))return}const {error}=await client.auth.signOut({scope:'local'});if(error){status.textContent='No se pudo cerrar sesión. Inténtalo de nuevo.';return}await scheduleSession(null)};
document.getElementById('retryCloud').onclick=async()=>{if(!user)return;await loadSharedExams();if(conflict){if(!confirm('Recargar sustituye los cambios locales por los de la cuenta. Exporta una copia si quieres conservarlos. ¿Continuar?'))return;storage.removeItem(STORE+':pending:'+user.id);await loadCloud(user.id,generation)}else if(!ready)await loadCloud(user.id,generation);else if(dirty)await flush();else await loadCloud(user.id,generation)};
document.getElementById('importGuest').onclick=()=>{if(!user||!ready)return;if(!confirm('Copiar los datos locales reemplazará las faltas y ajustes de tu cuenta. ¿Continuar?'))return;state=readLocal(STORE);save();render()};
window.addEventListener('online',()=>{if(dirty&&!conflict)flush();else if(user&&!ready)loadCloud(user.id,generation)});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&dirty)flush()});

let sessionQueue=Promise.resolve();
function scheduleSession(session,prompt=false){sessionQueue=sessionQueue.catch(()=>{}).then(()=>handleSession(session,prompt)).catch(e=>{document.body.classList.add('auth-locked');initialised=false;window.isCloudSignedIn=false;window.cloudReady=false;window.gmGesUserId=null;window.gmGesClass?.setUser(null);window.gmGesNews?.setSession(client,null);form.classList.remove('hide');status.textContent=authMessage(e)});return sessionQueue}
function authMessage(e){
 if(e?.message==='Invalid login credentials')return 'Correo o contraseña incorrectos. Si no la recuerdas, pulsa Recuperar contraseña.';
 if(e?.message==='Email not confirmed')return 'Confirma tu correo antes de entrar. Puedes solicitar otro correo con Reenviar confirmación.';
 if(e?.status===429||/rate limit|too many requests/i.test(e?.message||''))return 'Demasiados intentos. Espera unos minutos antes de volver a intentarlo.';
 if(/fetch|network|timeout|abort/i.test(e?.message||''))return 'No se pudo conectar. Comprueba tu conexión y vuelve a intentarlo.';
 if(/refresh token|session.*missing|expired|invalid.*token/i.test(e?.message||''))return 'Tu sesión o enlace ha caducado. Inicia sesión de nuevo o solicita otro enlace.';
 return e?.message||'No se pudo completar el acceso. Inténtalo de nuevo.';
}

const googleButton=document.getElementById('googleLogin');
if(googleButton)googleButton.onclick=async()=>{
 const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
 status.textContent='Abriendo el acceso con Google…';
 try{
  const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:(window.gmGesAppRoot||location.origin+location.pathname),queryParams:{prompt:'select_account'}}});
  if(error)throw error;
 }catch(e){status.textContent=authMessage(e);buttons.forEach(b=>b.disabled=false)}
};
window.addEventListener('pageshow',()=>{if(googleButton)googleButton.disabled=false});

const passwordField=document.getElementById('accountPassword');
passwordField.minLength=1;
const helpers=document.createElement('div');helpers.className='controls';helpers.style.marginTop='12px';
helpers.innerHTML='<button type="button" class="btn" id="recoverPassword">Recuperar contraseña</button><button type="button" class="btn" id="resendConfirmation">Reenviar confirmación</button><button type="button" class="btn" id="showPassword" aria-pressed="false">Mostrar contraseña</button>';
form.append(helpers);
document.getElementById('showPassword').onclick=()=>{const show=passwordField.type==='password';passwordField.type=show?'text':'password';document.getElementById('showPassword').textContent=show?'Ocultar contraseña':'Mostrar contraseña';document.getElementById('showPassword').setAttribute('aria-pressed',String(show))};
async function emailHelp(kind){
 const input=document.getElementById('accountEmail');if(!input.reportValidity())return;
 const button=document.getElementById(kind==='recovery'?'recoverPassword':'resendConfirmation');button.disabled=true;
 status.textContent='Solicitando correo…';
 try{const email=input.value.trim(),redirectTo=(window.gmGesAppRoot||location.origin+location.pathname);
 const result=kind==='recovery'?await client.auth.resetPasswordForEmail(email,{redirectTo}):await client.auth.resend({type:'signup',email,options:{emailRedirectTo:redirectTo}});
 if(result.error)throw result.error;
 status.textContent='Si el correo corresponde a una cuenta válida, recibirás un enlace. Revisa también la carpeta de spam.';
 }catch(e){status.textContent=authMessage(e)}finally{button.disabled=false}
}
document.getElementById('recoverPassword').onclick=()=>emailHelp('recovery');
document.getElementById('resendConfirmation').onclick=()=>emailHelp('signup');
const recovery=document.createElement('dialog');recovery.className='subject-dialog';
recovery.innerHTML='<form id="resetPasswordForm"><h2>Elige tu nueva contraseña</h2><div class="field"><label for="newAccountPassword">Nueva contraseña (mínimo 8 caracteres)</label><input id="newAccountPassword" type="password" autocomplete="new-password" minlength="8" required></div><div class="field"><label for="repeatAccountPassword">Repite la contraseña</label><input id="repeatAccountPassword" type="password" autocomplete="new-password" minlength="8" required></div><p id="resetStatus" role="status"></p><div class="controls"><button type="submit" class="btn primary">Guardar contraseña</button><button type="button" class="btn" id="cancelReset">Cancelar</button></div></form>';
document.body.append(recovery);
document.getElementById('cancelReset').onclick=()=>recovery.close();
document.getElementById('resetPasswordForm').onsubmit=async e=>{e.preventDefault();const p=document.getElementById('newAccountPassword'),repeat=document.getElementById('repeatAccountPassword'),message=document.getElementById('resetStatus'),button=e.target.querySelector('[type=submit]');if(p.value!==repeat.value){message.textContent='Las contraseñas no coinciden.';return}button.disabled=true;try{const {error}=await client.auth.updateUser({password:p.value});if(error)throw error;p.value='';repeat.value='';recovery.close();status.textContent='Contraseña actualizada. Ya puedes usar tu cuenta.'}catch(e){message.textContent=authMessage(e)}finally{button.disabled=false}};
let authRevision=0;
client.auth.onAuthStateChange((event,session)=>{authRevision++;setTimeout(()=>{if(event==='PASSWORD_RECOVERY'&&!recovery.open)recovery.showModal();scheduleSession(session)},0)});
const urlError=new URLSearchParams(location.hash.slice(1)).get('error_description')||new URLSearchParams(location.search).get('error_description');
const initialRevision=authRevision;
client.auth.getSession().then(async({data,error})=>{if(authRevision!==initialRevision)return;if(error){await scheduleSession(null);status.textContent=authMessage(error)}else{await scheduleSession(data.session);if(urlError)status.textContent='No se pudo completar el acceso. Si cancelaste Google, vuelve a intentarlo; si usaste un enlace de correo, solicita uno nuevo.'}}).catch(e=>{status.textContent=authMessage(e);form.classList.remove('hide')});
})();

