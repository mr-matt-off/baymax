// ============================================================
//  BAYMAX — Kokoro TTS (100% browser, sem login, sem chave)
//  + Wikipedia API + Reconhecimento de Voz
//  Design original preservado 100%
// ============================================================

const input = document.querySelector('input[aria-label="Como posso ajudar?"]');

// -------- Injeta UI extras sem mexer no design original --------
function injectUI() {
  const wrapper = input.parentElement;

  const micBtn = document.createElement('button');
  micBtn.id = 'micBtn';
  micBtn.title = 'Falar com o Baymax';
  micBtn.innerHTML = `
    <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"
         stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
      <rect x="9" y="2" width="6" height="11" rx="3"/>
      <path d="M5 10a7 7 0 0 0 14 0"/>
      <line x1="12" y1="19" x2="12" y2="22"/>
      <line x1="9" y1="22" x2="15" y2="22"/>
    </svg>`;
  micBtn.style.cssText = `
    position:absolute;left:14px;top:50%;transform:translateY(-50%);
    background:rgba(255,255,255,0.15);border:1.5px solid rgba(255,255,255,0.4);
    border-radius:50%;width:40px;height:40px;cursor:pointer;
    display:flex;align-items:center;justify-content:center;
    color:rgba(255,255,255,0.85);transition:all 0.2s;z-index:20;
    backdrop-filter:blur(8px);
  `;
  wrapper.appendChild(micBtn);
  input.style.paddingLeft = '62px';

  const bubble = document.createElement('div');
  bubble.id = 'bayBubble';
  bubble.style.cssText = `
    position:fixed;bottom:calc(15vh + 90px);left:50%;transform:translateX(-50%);
    background:rgba(255,255,255,0.96);backdrop-filter:blur(14px);
    border-radius:22px;padding:16px 22px;
    max-width:min(88vw,420px);min-width:190px;
    box-shadow:0 8px 32px rgba(80,120,150,0.22);
    font-family:'Inter',sans-serif;font-size:14px;line-height:1.7;
    color:#2a3a4a;text-align:center;
    opacity:0;transition:opacity 0.35s ease;pointer-events:none;z-index:100;
  `;
  bubble.innerHTML = `
    <div id="bubbleSource" style="font-size:10px;color:#7a9db5;font-weight:600;
         letter-spacing:0.06em;text-transform:uppercase;margin-bottom:7px;display:none">
      📖 Wikipedia
    </div>
    <div id="bubbleText"></div>`;
  document.body.appendChild(bubble);

  const pill = document.createElement('div');
  pill.id = 'bayPill';
  pill.style.cssText = `
    position:fixed;bottom:calc(15vh + 16px);left:50%;transform:translateX(-50%);
    background:rgba(255,255,255,0.2);backdrop-filter:blur(8px);
    border:1px solid rgba(255,255,255,0.45);border-radius:20px;
    padding:5px 16px;font-size:11px;color:white;font-weight:600;
    letter-spacing:0.05em;text-transform:uppercase;
    display:flex;align-items:center;gap:8px;z-index:100;
  `;
  pill.innerHTML = `
    <div style="width:7px;height:7px;border-radius:50%;
         background:#7ded9a;box-shadow:0 0 8px #7ded9a;
         animation:dotPulse 2s infinite"></div>
    <span id="pillText">Carregando voz…</span>`;
  document.body.appendChild(pill);

  const wave = document.createElement('div');
  wave.id = 'bayWave';
  wave.style.cssText = `
    display:none;align-items:center;gap:3px;height:20px;
    position:fixed;bottom:calc(15vh + 20px);left:calc(50% + 110px);z-index:101;
  `;
  wave.innerHTML = [6,14,22,16,8].map((h,i)=>
    `<div style="width:3px;height:${h}px;border-radius:3px;
     background:rgba(255,255,255,0.85);
     animation:waveAnim 0.8s ${i*0.1}s infinite ease-in-out"></div>`
  ).join('');
  document.body.appendChild(wave);

  const s = document.createElement('style');
  s.textContent = `
    @keyframes dotPulse{0%,100%{opacity:1}50%{opacity:0.3}}
    @keyframes waveAnim{0%,100%{transform:scaleY(0.45);opacity:0.55}50%{transform:scaleY(1.2);opacity:1}}
    @keyframes micPulse{0%,100%{box-shadow:0 0 0 0 rgba(255,90,70,0.55)}50%{box-shadow:0 0 0 12px rgba(255,90,70,0)}}
    #micBtn:hover{background:rgba(255,255,255,0.28)!important;transform:translateY(-50%) scale(1.08)!important;}
    #micBtn.listening{
      background:rgba(200,50,30,0.45)!important;
      border-color:rgba(255,110,90,0.75)!important;
      animation:micPulse 0.75s infinite!important;
    }
  `;
  document.head.appendChild(s);

  return { micBtn, bubble, wave };
}

const { micBtn, bubble, wave } = injectUI();

// -------- Estado --------
let isListening  = false;
let isSpeaking   = false;
let kokoroTTS    = null;  // instância do Kokoro
let audioCtx     = null;
let currentSource= null;
let recognition  = null;

function setPill(t){ document.getElementById('pillText').textContent = t; }
function showBubble(text, wiki=false){
  document.getElementById('bubbleText').textContent = text;
  document.getElementById('bubbleSource').style.display = wiki?'block':'none';
  bubble.style.opacity='1';
}
function hideBubble(){ bubble.style.opacity='0'; }

function stopAudio(){
  if(currentSource){ try{ currentSource.stop(); }catch{} currentSource=null; }
  isSpeaking=false;
  wave.style.display='none';
  if(!isListening) setPill('Pronto — fale ou digite');
}

// -------- Carrega Kokoro via CDN (ESM + transformers.js) --------
async function loadKokoro(){
  setPill('Carregando voz IA… (1x só)');
  try {
    // Importa kokoro-js via CDN (ESM)
    const { KokoroTTS } = await import(
      'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.0/dist/kokoro.js'
    );

    kokoroTTS = await KokoroTTS.from_pretrained(
      'onnx-community/Kokoro-82M-v1.0-ONNX',
      { dtype: 'q8' }  // qualidade alta, tamanho reduzido (~85MB, baixa 1x)
    );

    setPill('Pronto — fale ou digite');
    console.log('✅ Kokoro TTS carregado!');

    // Saudação após carregar
    saudacao();

  } catch(err){
    console.warn('Kokoro falhou, usando fallback:', err);
    setPill('Pronto — fale ou digite');
    saudacao(); // saudação com voz do browser
  }
}

// -------- Converte AudioData do Kokoro → toca no browser --------
async function playKokoroAudio(audioData){
  if(!audioCtx) audioCtx = new AudioContext();

  // Kokoro retorna Float32Array de samples a 24kHz
  const samples     = audioData.data;
  const sampleRate  = audioData.sampling_rate || 24000;
  const buffer      = audioCtx.createBuffer(1, samples.length, sampleRate);
  buffer.copyToChannel(samples, 0);

  const source = audioCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(audioCtx.destination);
  currentSource = source;

  return new Promise(resolve => {
    source.onended = resolve;
    source.start();
  });
}

// -------- TTS principal: Kokoro --------
async function speakKokoro(text){
  if(!kokoroTTS) return false;
  try {
    // Divide em sentenças para playback progressivo (mais natural)
    const sentences = text.match(/[^.!?]+[.!?]*/g) || [text];

    for(const sentence of sentences){
      if(!isSpeaking) break; // parou externamente
      const s = sentence.trim();
      if(!s) continue;

      // bm_daniel = masculino britânico suave (mais próximo do Baymax)
      const audio = await kokoroTTS.generate(s, {
        voice: 'bm_daniel',
        speed: 0.88   // levemente mais lento = mais gentil e pausado
      });
      if(!isSpeaking) break;
      await playKokoroAudio(audio);
    }
    stopAudio();
    return true;
  } catch(e){
    console.warn('Kokoro generate falhou:', e);
    return false;
  }
}

// -------- Fallback: Web Speech API --------
function speakFallback(text){
  window.speechSynthesis.cancel();
  const sentences = text.match(/[^.!?]+[.!?]*/g) || [text];
  let i = 0;
  function next(){
    if(i >= sentences.length || !isSpeaking){ stopAudio(); return; }
    const utt = new SpeechSynthesisUtterance(sentences[i].trim());
    utt.lang='pt-BR'; utt.rate=0.82; utt.pitch=0.78; utt.volume=1;
    const vs = speechSynthesis.getVoices();
    const v  = vs.find(v=>v.lang.startsWith('pt')) || vs[0];
    if(v) utt.voice=v;
    utt.onend=()=>{ i++; next(); };
    utt.onerror=()=>{ i++; next(); };
    speechSynthesis.speak(utt);
  }
  setTimeout(next, 100);
}

// -------- Orquestrador de voz --------
async function speak(text){
  stopAudio();
  isSpeaking=true;
  wave.style.display='flex';
  setPill('Falando…');

  if(kokoroTTS){
    const ok = await speakKokoro(text);
    if(!ok) speakFallback(text); // fallback se kokoro falhar em runtime
  } else {
    speakFallback(text);
  }
}

// -------- Wikipedia API --------
async function searchWikipedia(query){
  const base='https://pt.wikipedia.org/w/api.php';
  const sRes = await fetch(`${base}?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*&srlimit=1`);
  const sData= await sRes.json();
  const hits = sData.query?.search;
  if(!hits?.length) return null;

  const title = hits[0].title;
  const eRes  = await fetch(`${base}?action=query&prop=extracts&exintro&explaintext&titles=${encodeURIComponent(title)}&format=json&origin=*`);
  const eData = await eRes.json();
  const page  = Object.values(eData.query.pages)[0];
  if(!page?.extract) return null;

  const frases = page.extract
    .replace(/\n+/g,' ')
    .split(/(?<=[.!?])\s+/)
    .filter(f=>f.trim().length>30)
    .slice(0,3)
    .join(' ');

  return { title, text: frases };
}

// -------- Processa pergunta --------
async function processQuery(query){
  query=query.trim();
  if(query.length<2) return;
  stopAudio();
  hideBubble();
  setPill('Buscando…');
  input.value='';

  try {
    const result = await searchWikipedia(query);
    if(result){
      const reply=`Sobre ${result.title}: ${result.text}`;
      showBubble(reply,true);
      speak(reply);
    } else {
      const msg='Hmm, não encontrei nada sobre isso. Tente reformular a pergunta!';
      showBubble(msg); speak(msg);
    }
  } catch {
    const msg='Tive um problema de conexão. Pode tentar de novo?';
    showBubble(msg); speak(msg);
  }
}

// -------- Reconhecimento de voz --------
function setupRecognition(){
  const SR = window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){
    micBtn.style.opacity='0.35';
    micBtn.style.cursor='not-allowed';
    micBtn.title='Use o Chrome para reconhecimento de voz';
    return null;
  }
  const rec=new SR();
  rec.lang='pt-BR'; rec.continuous=false; rec.interimResults=true;

  rec.onstart=()=>{
    isListening=true;
    micBtn.classList.add('listening');
    input.placeholder='Ouvindo… fale agora 🎙️';
    setPill('Ouvindo…');
  };
  rec.onresult=e=>{
    const t=Array.from(e.results).map(r=>r[0].transcript).join('');
    input.value=t;
    if(e.results[e.results.length-1].isFinal){ finishListening(); processQuery(t); }
  };
  rec.onerror=e=>{
    finishListening();
    if(e.error==='not-allowed') setPill('Microfone bloqueado');
    else if(e.error!=='no-speech') setPill('Não entendi, tente de novo');
    else setPill('Pronto — fale ou digite');
  };
  rec.onend=finishListening;
  return rec;
}

function finishListening(){
  isListening=false;
  micBtn.classList.remove('listening');
  input.placeholder='Como posso ajudar?';
  if(!isSpeaking) setPill('Pronto — fale ou digite');
}

recognition=setupRecognition();

// -------- Eventos --------
micBtn.addEventListener('click',()=>{
  if(!recognition) return;
  if(isListening){ recognition.stop(); return; }
  if(isSpeaking) stopAudio();
  try{ recognition.start(); }catch{ setTimeout(()=>recognition.start(),300); }
});

input.addEventListener('keydown',e=>{
  if(e.key==='Enter') processQuery(input.value);
});

const stetho=document.querySelector('.absolute.right-5');
if(stetho){
  stetho.style.cursor='pointer';
  stetho.addEventListener('click',()=>processQuery(input.value));
}

document.addEventListener('touchmove',e=>{
  if(e.target.tagName!=='INPUT') e.preventDefault();
},{passive:false});

// -------- Saudação --------
function saudacao(){
  const texto='Olá! Sou o Beymax, seu assistente pessoal. Pode me falar ou digitar qualquer coisa!';
  showBubble(texto);
  speak(texto);
}

// -------- Inicia: carrega Kokoro primeiro --------
loadKokoro();