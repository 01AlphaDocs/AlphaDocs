// ═══════════════════════════════════════
//  PIX DEPOSIT MODULE
// ═══════════════════════════════════════
// Pix e créditos passam pela Edge Function 'credits'. A chave do provedor fica no servidor.
const CREDITS_FN_URL = SUPA_URL + '/functions/v1/credits';
let PD_CREDIT_VAL  = 1;    // R$ por crédito — valor padrão (fallback); o admin pode
                            // mudar isso pelo painel (tabela app_settings), sem precisar
                            // de deploy novo. _carregarPrecoCredito() busca o valor real.
const PD_EXPIRY_SEC  = 900;  // 15 min

async function _carregarPrecoCredito(){
  try{
    const { data, error } = await _supa.from('app_settings').select('value').eq('key','credito_valor_reais').maybeSingle();
    if(error || !data) return; // mantém o valor padrão (fallback)
    const v = Number(data.value);
    if(!isNaN(v) && v > 0){ PD_CREDIT_VAL = v; if(typeof pdUpdateBalanceUI==='function') pdUpdateBalanceUI(); }
  }catch(e){
    if(typeof _logSystemError === 'function') _logSystemError('preco_credito_carregar', (e&&e.message)||String(e), '');
  }
}
window._carregarPrecoCredito = _carregarPrecoCredito;

// helpers de storage (usa sessão do alphaDocs)
function pdGetSession(){ try{ return JSON.parse(_adStore.get('ad_sess')||'null'); }catch(e){return null;} }
function pdGetUserKey(){ const s=pdGetSession(); return s?(s.cpf||s.email||'guest'):'guest'; }
function pdGetHistKey(){ return 'adhist_pix_'+pdGetUserKey(); }

// Saldo vem do servidor (tabela wallets). O navegador só guarda uma cópia para exibir.
let _pdBal=0;
function pdGetBalance(){ return _pdBal; }
async function creditsApi(action,body){
  const {data:{session}}=await _supa.auth.getSession();
  if(!session){ throw new Error('Entre na sua conta para continuar.'); }
  const resp=await fetch(CREDITS_FN_URL,{method:'POST',headers:{'Content-Type':'application/json','apikey':SUPA_KEY,'Authorization':'Bearer '+session.access_token},body:JSON.stringify(Object.assign({action},body||{}))});
  const data=await resp.json().catch(()=>({}));
  if(!resp.ok){
    let msg=data.error||('Erro '+resp.status);
    if(data.debug) msg+=' | OniPay '+data.debug.status+': '+data.debug.body;
    if(data.onipay_status) msg+=' | OniPay '+data.onipay_status+': '+data.onipay_body;
    throw new Error(msg);
  }
  return data;
}
async function pdRefreshBalance(){
  try{ const r=await creditsApi('balance'); _pdBal=Number(r.balance)||0; pdUpdateBalanceUI(); _updateHomeCredPill(); }
  catch(e){ console.warn('[créditos]',e.message); }
}
function pdGetHistory(){ try{ return JSON.parse(_adStore.get(pdGetHistKey())||'[]'); }catch(e){return [];} }
function pdSaveHistEntry(e){ const h=pdGetHistory(); h.unshift(e); _adStore.set(pdGetHistKey(),JSON.stringify(h.slice(0,100))); }
function pdUpdateHistEntry(id,status){ const h=pdGetHistory(); const i=h.findIndex(e=>e.id===id||e.correlationID===id); if(i>=0){h[i].status=status;} _adStore.set(pdGetHistKey(),JSON.stringify(h)); }

// UI state
let _pdSelVal=0, _pdCurrentCharge=null, _pdPollTimer=null, _pdCdTimer=null, _pdCdSec=PD_EXPIRY_SEC;

function pdUpdateBalanceUI(){
  const b=pdGetBalance();
  const hc=document.getElementById('pdHeroCreditos'); if(hc) hc.textContent=b;
  const hs=document.getElementById('pdHeroSub'); if(hs) hs.textContent='créditos · equivale a R$ '+(b*PD_CREDIT_VAL).toLocaleString('pt-BR',{minimumFractionDigits:2});
  const bp=document.getElementById('pdBalPill'); if(bp) bp.textContent='💎 '+b+(b===1?' crédito':' créditos');
}

function pdSwitchTab(tab){
  pdRefreshBalance();
  const isDep=tab==='dep';
  document.getElementById('pdScreenDep').style.display=isDep?'':'none';
  document.getElementById('pdScreenHist').style.display=isDep?'none':'';
  document.getElementById('pdTabDep').classList.toggle('active',isDep);
  document.getElementById('pdTabHist').classList.toggle('active',!isDep);
  if(!isDep) pdRenderHist();
}

function pdSelVal(v,el){
  document.querySelectorAll('.pd-vbtn').forEach(b=>b.classList.remove('sel'));
  el.classList.add('sel');
  const isCustom=(v===0);
  document.getElementById('pdCustomWrap').style.display=isCustom?'':'none';
  if(!isCustom){ _pdSelVal=v; pdUpdateResumo(); }
  else{ _pdSelVal=0; document.getElementById('pdResumo').style.display='none'; document.getElementById('pdCustomVal').focus(); }
}

function pdOnCustomInput(){
  const v=parseFloat(document.getElementById('pdCustomVal').value)||0;
  _pdSelVal=v>=1?v:0;
  if(_pdSelVal) pdUpdateResumo(); else document.getElementById('pdResumo').style.display='none';
}

function pdUpdateResumo(){
  if(!_pdSelVal){ document.getElementById('pdResumo').style.display='none'; return; }
  const cred=Math.floor(_pdSelVal/PD_CREDIT_VAL);
  document.getElementById('pdResumo').style.display='';
  document.getElementById('pdResumoCred').textContent=cred+(cred===1?' crédito':' créditos');
  document.getElementById('pdResumoVal').textContent='R$ '+_pdSelVal.toLocaleString('pt-BR',{minimumFractionDigits:2});
}

let _pdPixLastCall=0;
async function pdGerarPix(){
  // Debounce: 5s entre chamadas
  if(Date.now()-_pdPixLastCall<5000){ pdToast('Aguarde antes de tentar novamente',true); return; }
  _pdPixLastCall=Date.now();

  const sess=pdGetSession();
  if(!sess||!sess.email){ pdToast('Entre na sua conta para depositar.',true); return; }
  if(!_pdSelVal||_pdSelVal<1){ pdToast('Selecione ou insira um valor válido',true); return; }
  const creditos=Math.floor(_pdSelVal/PD_CREDIT_VAL);
  if(creditos<1){ pdToast('Valor mínimo: R$ 1',true); return; }

  const errBox=document.getElementById('pdErrBox');
  if(errBox) errBox.style.display='none';
  const btn=document.getElementById('pdBtnGerar');
  btn.disabled=true; btn.textContent='Gerando…';

  try{
    const amountCents=Math.round(_pdSelVal*100);
    const correlationID='dep_'+Date.now()+'_'+Math.random().toString(36).slice(2,8);

    const r=await creditsApi('create',{valor_cents:amountCents});
    const id=r.id, brcode=r.brcode, qrImg=r.qrImg;
    const creditos=r.creditos;

    _pdCurrentCharge={id,valor:_pdSelVal,creditos,brcode,qrImg,correlationID};
    pdShowPixBox(brcode,qrImg,_pdSelVal,creditos);
    pdStartPolling(id,creditos);
    pdStartCountdown();

    pdSaveHistEntry({id,valor:_pdSelVal,creditos,status:'pending',data:new Date().toISOString(),correlationID});

  }catch(e){
    console.error('[Pix]',e);
    // Alerta visível para debug em iOS (sem DevTools)
    const errBox = document.getElementById('pdErrBox');
    if(errBox){ errBox.textContent = '❌ ' + e.message; errBox.style.display='block'; }
    pdToast('Erro: '+e.message,true);
  }finally{
    btn.disabled=false;
    btn.innerHTML='<span>⚡</span> Gerar QR Code Pix';
  }
}

function pdShowPixBox(brcode,qrImgUrl,valor,creditos){
  document.getElementById('pdFormCard').style.display='none';
  document.getElementById('pdPixBox').classList.add('show');
  document.getElementById('pdSuccessCard').classList.remove('show');
  document.getElementById('pdPixTitle').textContent='Pagar R$ '+valor.toLocaleString('pt-BR',{minimumFractionDigits:2})+' → '+creditos+(creditos===1?' crédito':' créditos');
  document.getElementById('pdPixCode').value=brcode;
  document.getElementById('pdStatusRow').className='pd-status-row pending';
  document.getElementById('pdStatusTxt').textContent='Aguardando pagamento…';

  const qrImg=document.getElementById('pdQrImg');
  const qrCanvas=document.getElementById('pdQrCanvas');
  if(qrImgUrl){
    qrImg.src=qrImgUrl; qrImg.style.display='block'; qrCanvas.style.display='none';
    qrImg.onerror=function(){ pdGenerateQRCanvas(brcode); qrImg.style.display='none'; };
  } else { pdGenerateQRCanvas(brcode); }
}

function pdGenerateQRCanvas(text){
  const canvas=document.getElementById('pdQrCanvas');
  document.getElementById('pdQrImg').style.display='none';
  canvas.style.display='block';
  if(typeof qrcode==='undefined') return;
  const qr=qrcode(0,'M');
  qr.addData(text,'Byte'); qr.make();
  const size=qr.getModuleCount(), CELL=5, QUIET=4;
  const total=(size+QUIET*2)*CELL;
  canvas.width=total; canvas.height=total;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff'; ctx.fillRect(0,0,total,total);
  ctx.fillStyle='#000';
  for(let r=0;r<size;r++) for(let c=0;c<size;c++)
    if(qr.isDark(r,c)) ctx.fillRect((c+QUIET)*CELL,(r+QUIET)*CELL,CELL,CELL);
}

function pdCopyPix(){
  const code=document.getElementById('pdPixCode').value;
  navigator.clipboard.writeText(code).then(()=>{
    const btn=document.getElementById('pdBtnCopy');
    btn.textContent='✅ Copiado!'; btn.classList.add('ok');
    setTimeout(()=>{ btn.textContent='📋 Copiar'; btn.classList.remove('ok'); },2500);
  }).catch(()=>{
    document.getElementById('pdPixCode').select();
    document.execCommand('copy');
    pdToast('Código copiado!');
  });
}

function pdStartPolling(chargeId,creditos){
  pdStopPolling();
  _pdPollTimer=setInterval(async()=>{
    try{
      const r=await creditsApi('status',{charge_id:chargeId});
      if(r.status==='paid') pdOnPaid(creditos,chargeId);
      else if(r.status==='expired') pdOnExpired();
    }catch(e){}
  },3000);
}

function pdStopPolling(){ if(_pdPollTimer) clearInterval(_pdPollTimer); _pdPollTimer=null; }

function pdOnPaid(creditos,chargeId){
  pdStopPolling(); pdStopCountdown();
  pdRefreshBalance();
  pdUpdateHistEntry(chargeId,'paid');
  try{ const _ch=new BroadcastChannel('alphadocs_live'); _ch.postMessage({type:'pixPaid',label:'PIX confirmado R$'+creditos}); _ch.close(); }catch(_){}
  document.getElementById('pdPixBox').classList.remove('show');
  const sc=document.getElementById('pdSuccessCard');
  sc.classList.add('show');
  document.getElementById('pdSuccessCred').textContent='+'+creditos;
  pdToast('✅ Pagamento confirmado! +'+creditos+(creditos===1?' crédito':' créditos'));
}

function pdOnExpired(){
  pdStopPolling(); pdStopCountdown();
  const sr=document.getElementById('pdStatusRow');
  sr.className='pd-status-row expired';
  document.getElementById('pdStatusTxt').textContent='Cobrança expirada. Gere um novo Pix.';
  document.getElementById('pdTimerTxt').textContent='';
}

function pdStartCountdown(){
  _pdCdSec=PD_EXPIRY_SEC; pdStopCountdown();
  _pdCdTimer=setInterval(()=>{
    _pdCdSec--;
    if(_pdCdSec<=0){ pdStopCountdown(); pdOnExpired(); return; }
    const m=String(Math.floor(_pdCdSec/60)).padStart(2,'0');
    const s=String(_pdCdSec%60).padStart(2,'0');
    document.getElementById('pdTimerTxt').textContent=m+':'+s;
  },1000);
}
function pdStopCountdown(){ if(_pdCdTimer) clearInterval(_pdCdTimer); _pdCdTimer=null; }

function pdCancelarPix(){
  pdStopPolling(); pdStopCountdown();
  document.getElementById('pdPixBox').classList.remove('show');
  document.getElementById('pdFormCard').style.display='';
  _pdCurrentCharge=null;
}

function pdNovoDeposito(){
  document.getElementById('pdSuccessCard').classList.remove('show');
  document.getElementById('pdFormCard').style.display='';
  _pdCurrentCharge=null;
  document.querySelectorAll('.pd-vbtn').forEach(b=>b.classList.remove('sel'));
  document.getElementById('pdCustomWrap').style.display='none';
  document.getElementById('pdResumo').style.display='none';
  _pdSelVal=0;
}

function pdRenderHist(){
  const h=pdGetHistory();
  const el=document.getElementById('pdHistList');
  if(!h.length){ el.innerHTML='<div style="text-align:center;padding:32px 20px;color:var(--mt);font-size:13px"><div style="font-size:36px;margin-bottom:10px">📭</div>Nenhum depósito ainda.</div>'; return; }
  const fmtDate=iso=>{ const d=new Date(iso); return d.toLocaleDateString('pt-BR')+' '+d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}); };
  const sm={paid:{ic:'✅',cls:'ok',label:'Confirmado'},pending:{ic:'⏳',cls:'pend',label:'Pendente'},expired:{ic:'❌',cls:'exp',label:'Expirado'},cancelled:{ic:'❌',cls:'exp',label:'Cancelado'}};
  el.innerHTML=h.map(e=>{
    const s=sm[e.status]||sm.pending;
    return `<div class="pd-hist-item"><div class="pd-hist-ic ${s.cls}">${s.ic}</div><div style="flex:1;min-width:0"><div style="font-size:14px;font-weight:700">R$ ${parseFloat(e.valor).toLocaleString('pt-BR',{minimumFractionDigits:2})}</div><div style="font-size:11px;color:var(--mt);margin-top:1px">${fmtDate(e.data)} · ${s.label}</div></div><div style="font-size:13px;font-weight:700;color:${e.status==='paid'?'var(--g2)':'var(--mt)'};text-align:right;white-space:nowrap">${e.status==='paid'?'+':''}${e.creditos} ${e.creditos===1?'crédito':'créditos'}</div></div>`;
  }).join('');
}

function pdToast(msg,err=false){
  const el=document.createElement('div');
  el.textContent=msg;
  el.style.cssText='position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:'+(err?'#ef4444':'#3b82f6')+';color:#fff;padding:10px 22px;border-radius:999px;font-family:Inter,sans-serif;font-size:13px;font-weight:700;z-index:9999;white-space:nowrap;box-shadow:0 4px 20px rgba(0,0,0,.3);pointer-events:none';
  document.body.appendChild(el);
  setTimeout(()=>{ el.style.transition='opacity .4s'; el.style.opacity='0'; setTimeout(()=>el.remove(),400); },2800);
}

// init pix balance UI when screen opens
function pdInitScreen(){ pdUpdateBalanceUI(); pdSwitchTab('dep'); }
