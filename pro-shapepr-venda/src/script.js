/* ============================================================

   PRO SHAPE - script.js (Scroll + Contador + Form -> Google Sheets)

   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {

  /* ============ CONFIG ============

     Cole aqui a URL do seu Web App do Google Apps Script (passo 2 abaixo)

  ================================== */

  const scriptURL = 'https://script.google.com/macros/s/AKfycbyoKo_fijWOtKgX_5axZEMAPRHSgWAkxjiRhPIkzliog3FZiHQbkxBl2y-bp1IrRu90/exec';

  /* ============================================================

     A) CONTADOR FAKE DE VAGAS (37 -> para entre 3 e 5, aleatório)

     ============================================================ */

  (function vagasCounter(){

    const selectors = ['#contador', '#contador2', '#contador3', '.contador-vagas', '.contador strong', '.contador span'];

    const nodes = selectors.flatMap(sel => Array.from(document.querySelectorAll(sel)));

    // valor inicial ~37 (permite override via ?vagas=XX)

    const qs = new URLSearchParams(location.search);

    let vagas = parseInt(qs.get('vagas') || 37, 10);

    // alvo final aleatório entre 3 e 5

    const minStop = Math.floor(Math.random() * 3) + 3; // 3..5

    function render() {

      // Atualiza somente os <span id="contadorX"> quando existirem, senão tenta o container

      const ids = ['contador', 'contador2', 'contador3'];

      ids.forEach(id => {

        const el = document.getElementById(id);

        if (el) el.textContent = String(vagas);

      });

      nodes.forEach(n => {

        // se for um span numérico já tratado, não duplicar

        if (n.id && ids.includes(n.id)) return;

        // se for um container "contador", não sobrescrever a frase, só o número se achar <span>

        if (n.closest && n.closest('.contador')) return;

      });

    }

    function tick() {

      if (vagas <= minStop) return; // parou

      // cair 1 ou 2 na maioria; 10% chance de cair 3

      const r = Math.random();

      let dec = (r < 0.10) ? 3 : (Math.floor(Math.random()*2) + 1);

      vagas = Math.max(minStop, vagas - dec);

      render();

      // proxima queda entre 4s e 11s

      const next = Math.floor(Math.random() * (11000 - 4000 + 1)) + 4000;

      setTimeout(tick, next);

    }

    render();

    setTimeout(tick, 5000); // começa a cair após 5s

  })();

  /* ============================================================

     B) SCROLL SUAVE (CTA -> formulário ou final da página)

     ============================================================ */

  (function smoothScroll(){

    const formEl = document.querySelector('#lead-form') || document.querySelector('form');

    const ctas = Array.from(document.querySelectorAll('.cta'));

    function goToFormOrBottom() {

      if (formEl) {

        formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });

        // foca no primeiro campo

        const first = formEl.querySelector('input,select,textarea');

        if (first) setTimeout(() => first.focus({ preventScroll: true }), 400);

      } else {

        window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });

      }

    }

    ctas.forEach(btn => {

      // não intercepta submit do próprio form

      if (btn.closest('form')) return;

      btn.addEventListener('click', (e) => {

        // se for link âncora válido, usa o comportamento anchor

        if (btn.tagName.toLowerCase() === 'a') {

          const href = btn.getAttribute('href') || '';

          if (href.startsWith('#') && document.querySelector(href)) return;

        }

        e.preventDefault();

        goToFormOrBottom();

      });

    });

  })();

  /* ============================================================

     C) FORM -> GOOGLE SHEETS via Google Apps Script Web App

     - Fila offline + retry

     ============================================================ */

  (function formHandler(){

    const form = document.querySelector('#lead-form') || document.querySelector('form');

    if (!form) return;

    // Elementos de UX

    const submitBtn = form.querySelector('button[type="submit"], .cta[type="submit"]') || form.querySelector('button');

    const originalBtnText = submitBtn ? submitBtn.textContent : null;

    // util: extrai utms e metadados

    function getMeta() {

      const qs = new URLSearchParams(location.search);

      const utms = {};

      ['utm_source','utm_medium','utm_campaign','utm_term','utm_content'].forEach(k => utms[k] = qs.get(k) || '');

      return {

        page_url: location.href,

        referrer: document.referrer || '',

        ts: new Date().toISOString(),

        ...utms

      };

    }

    // fila offline para não perder lead

    function enqueue(payload) {

      const key = 'proshape_queue';

      const arr = JSON.parse(localStorage.getItem(key) || '[]');

      arr.push(payload);

      localStorage.setItem(key, JSON.stringify(arr));

    }

    async function flushQueue() {

      const key = 'proshape_queue';

      let arr = JSON.parse(localStorage.getItem(key) || '[]');

      if (!arr.length) return;

      const keep = [];

      for (const item of arr) {

        try {

          const ok = await sendToWebApp(item);

          if (!ok) keep.push(item);

        } catch {

          keep.push(item);

        }

      }

      localStorage.setItem(key, JSON.stringify(keep));

    }

    // tenta reenviar a cada 30s

    setInterval(flushQueue, 30000);

    window.addEventListener('online', flushQueue);

    async function sendToWebApp(payload){

      if (!WEB_APP_URL || WEB_APP_URL.includes('[COLE_AQUI_SUA_WEB_APP_URL]')) {

        console.warn('WEB_APP_URL não configurada.');

        return false;

      }

      const res = await fetch(WEB_APP_URL, {

        method: 'POST',

        mode: 'cors',

        headers: {'Content-Type': 'application/json'},

        body: JSON.stringify(payload)

      });

      if (!res.ok) return false;

      const data = await res.json().catch(() => ({}));

      return !!(data && (data.status === 'success' || data.ok === true));

    }

    form.addEventListener('submit', async (e) => {

      e.preventDefault();

      // coleta dados do form

      const fd = new FormData(form);

      const data = Object.fromEntries(fd.entries());

      // normalizações simples

      data.whatsapp = (data.whatsapp || '').trim();

      data.nome = (data.nome || '').trim();

      data.email = (data.email || '').trim();

      data.interesse = (data.interesse || '').trim();

      const payload = {

        lead: data,

        meta: getMeta()

      };

      // UX: trava botão

      if (submitBtn) {

        submitBtn.disabled = true;

        submitBtn.textContent = 'Enviando...';

      }

      // envia

      let ok = false;

      try {

        ok = await sendToWebApp(payload);

        if (!ok) enqueue(payload);

      } catch {

        enqueue(payload);

      }

      // UX: feedback

      if (ok) {

        if (submitBtn && originalBtnText) submitBtn.textContent = 'Recebido! ✅';

        // limpa form depois de um tempo

        setTimeout(() => {

          form.reset();

          if (submitBtn && originalBtnText) {

            submitBtn.disabled = false;

            submitBtn.textContent = originalBtnText;

          }

        }, 1200);

      } else {

        if (submitBtn) {

          submitBtn.disabled = false;

          submitBtn.textContent = originalBtnText || 'Enviar';

        }

        alert('Recebemos seus dados (modo offline). Assim que a conexão estabilizar, enviaremos automaticamente.');

      }

      // tentativa de flush assíncrona

      setTimeout(flushQueue, 2000);

    });

    // flush inicial caso exista algo pendente

    flushQueue();

  })();

});