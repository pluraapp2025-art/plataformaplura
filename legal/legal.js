/* legal.js — Documentos legais da PLURA (Termos de Uso, Política de Privacidade,
 * Política de Cookies): rodapé institucional, banner/preferências de cookies e
 * carregamento dos documentos (Firestore → fallback para legal-defaults.js).
 *
 * Uso: incluir legal-defaults.js e depois legal.js em qualquer página.
 *   - Um <footer data-plura-footer></footer> é preenchido automaticamente.
 *   - O banner de cookies aparece na primeira visita.
 *   - Qualquer elemento com [data-cookie-settings] abre o painel de preferências.
 */
(function () {
  'use strict';

  /* ─── CAMINHO BASE (raiz do site, relativo a esta página) ─── */
  const _script = document.currentScript;
  const BASE = (_script && _script.getAttribute('src') || '').replace(/legal\/legal\.js(\?.*)?$/, '');

  const DOCS = [
    { slug: 'termos-de-uso',           label: 'Termos de Uso' },
    { slug: 'politica-de-privacidade', label: 'Política de Privacidade' },
    { slug: 'politica-de-cookies',     label: 'Política de Cookies' },
  ];
  const COLLECTION   = 'documentosLegais';
  const CONSENT_KEY  = 'plura-cookie-consent';
  const CONSENT_VER  = 1;

  const FIREBASE_CONFIG = {
    apiKey: "AIzaSyBsU21aZjTUqdCvu8rNQGLXEVFVRgmG9dI",
    authDomain: "plura-249ba.firebaseapp.com",
    projectId: "plura-249ba",
    storageBucket: "plura-249ba.firebasestorage.app",
    messagingSenderId: "212726352993",
    appId: "1:212726352993:web:46683ca58ad37686ff6e20"
  };

  function docUrl(slug) { return BASE + 'legal/documento.html?doc=' + encodeURIComponent(slug); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ─── SANITIZAÇÃO (o HTML vem do editor e é exibido publicamente) ─── */
  const ALLOWED_TAGS = new Set(['P','BR','STRONG','B','EM','I','U','UL','OL','LI','H2','H3','H4',
    'A','BLOCKQUOTE','HR','SPAN','DIV','TABLE','THEAD','TBODY','TR','TD','TH']);
  const ALLOWED_ATTRS = { A: ['href', 'target', 'rel'], '*': ['class', 'style'] };

  function sanitize(html) {
    const doc = new DOMParser().parseFromString('<div>' + (html || '') + '</div>', 'text/html');
    const root = doc.body.firstChild;
    (function walk(node) {
      Array.from(node.childNodes).forEach(ch => {
        if (ch.nodeType === 3) return;
        if (ch.nodeType !== 1) { ch.remove(); return; }
        if (!ALLOWED_TAGS.has(ch.tagName)) {
          if (['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','FORM','INPUT','BUTTON','SVG','MATH','TEMPLATE'].includes(ch.tagName)) {
            ch.remove();
          } else {
            walk(ch);
            ch.replaceWith(...Array.from(ch.childNodes));
          }
          return;
        }
        const ok = (ALLOWED_ATTRS[ch.tagName] || []).concat(ALLOWED_ATTRS['*']);
        Array.from(ch.attributes).forEach(a => {
          if (!ok.includes(a.name.toLowerCase())) ch.removeAttribute(a.name);
        });
        if (ch.hasAttribute('style')) {
          // só mantém alinhamento e cor de texto
          const kept = (ch.getAttribute('style') || '').split(';')
            .map(s => s.trim()).filter(s => /^(text-align|color)\s*:\s*[#\w\s(),.%-]+$/i.test(s));
          kept.length ? ch.setAttribute('style', kept.join('; ')) : ch.removeAttribute('style');
        }
        if (ch.tagName === 'A') {
          const href = (ch.getAttribute('href') || '').trim();
          if (!/^(https?:|mailto:|tel:|#|\/|\.\.?\/|[\w-]+\.html)/i.test(href)) ch.removeAttribute('href');
          if (ch.getAttribute('target') === '_blank') ch.setAttribute('rel', 'noopener noreferrer');
        }
        walk(ch);
      });
    })(root);
    return root.innerHTML;
  }

  /* ─── DATA POR EXTENSO ─── */
  const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
  function dataExtenso(d) {
    d = d || new Date();
    return String(d.getDate()).padStart(2, '0') + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear();
  }

  /* ─── FIRESTORE ─── */
  function db() {
    if (typeof firebase === 'undefined' || !firebase.firestore) return null;
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    return firebase.firestore();
  }

  function defaultDoc(slug) {
    const d = (window.PLURA_LEGAL_DEFAULTS || {})[slug];
    return d ? { slug, titulo: d.titulo, html: d.html, atualizadoEm: d.atualizadoEm, origem: 'modelo' } : null;
  }

  /** Retorna { slug, titulo, html (sanitizado), atualizadoEm, origem: 'banco' | 'modelo' } */
  async function loadDoc(slug) {
    const fallback = defaultDoc(slug);
    const store = db();
    if (store) {
      try {
        const snap = await store.collection(COLLECTION).doc(slug).get();
        if (snap.exists) {
          const d = snap.data();
          return {
            slug,
            titulo: d.titulo || (fallback && fallback.titulo) || slug,
            html: sanitize(d.html || ''),
            atualizadoEm: d.atualizadoEm || '',
            atualizadoPor: d.atualizadoPor || '',
            origem: 'banco',
          };
        }
      } catch (err) {
        console.warn('[legal] Falha ao ler documento do Firestore, usando modelo:', err);
      }
    }
    return fallback ? Object.assign({}, fallback, { html: sanitize(fallback.html) }) : null;
  }

  async function saveDoc(slug, { titulo, html, autor }) {
    const store = db();
    if (!store) throw new Error('Firestore indisponível');
    const data = {
      titulo,
      html: sanitize(html),
      atualizadoEm: dataExtenso(new Date()),
      atualizadoEmTs: firebase.firestore.FieldValue.serverTimestamp(),
      atualizadoPor: autor || '',
    };
    await store.collection(COLLECTION).doc(slug).set(data);
    return data;
  }

  async function resetDoc(slug) {
    const store = db();
    if (!store) throw new Error('Firestore indisponível');
    await store.collection(COLLECTION).doc(slug).delete();
  }

  /* ─── CONSENTIMENTO DE COOKIES ─── */
  function getConsent() {
    try {
      const c = JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null');
      return c && c.v === CONSENT_VER ? c : null;
    } catch (_) { return null; }
  }

  function setConsent(prefs) {
    const c = {
      v: CONSENT_VER,
      essenciais: true,
      analiticos: !!prefs.analiticos,
      funcionalidade: !!prefs.funcionalidade,
      data: new Date().toISOString(),
    };
    localStorage.setItem(CONSENT_KEY, JSON.stringify(c));
    document.dispatchEvent(new CustomEvent('plura:cookie-consent', { detail: c }));
    return c;
  }

  function hideBanner() {
    const b = document.getElementById('pluraCookieBanner');
    if (b) b.remove();
  }

  function showBanner() {
    if (document.getElementById('pluraCookieBanner')) return;
    const el = document.createElement('div');
    el.id = 'pluraCookieBanner';
    el.className = 'cookie-banner';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Aviso de cookies');
    el.innerHTML = `
      <div class="cookie-banner-text">
        <strong>Usamos cookies</strong>
        <p>A PLURA utiliza cookies essenciais para o funcionamento da plataforma e, com a sua permissão,
        cookies analíticos e de funcionalidade para melhorar sua experiência e memorizar seus filtros de acessibilidade.
        Saiba mais na nossa <a href="${docUrl('politica-de-cookies')}">Política de Cookies</a> e na
        <a href="${docUrl('politica-de-privacidade')}">Política de Privacidade</a>.</p>
      </div>
      <div class="cookie-banner-actions">
        <button type="button" class="cookie-btn cookie-btn--ghost" data-ck="custom">Personalizar</button>
        <button type="button" class="cookie-btn cookie-btn--ghost" data-ck="reject">Rejeitar não essenciais</button>
        <button type="button" class="cookie-btn cookie-btn--primary" data-ck="accept">Aceitar todos</button>
      </div>`;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-ck]');
      if (!b) return;
      if (b.dataset.ck === 'accept') { setConsent({ analiticos: true, funcionalidade: true }); hideBanner(); }
      if (b.dataset.ck === 'reject') { setConsent({ analiticos: false, funcionalidade: false }); hideBanner(); }
      if (b.dataset.ck === 'custom') openSettings();
    });
    document.body.appendChild(el);
  }

  function openSettings() {
    let ov = document.getElementById('pluraCookieModal');
    const cur = getConsent() || { analiticos: false, funcionalidade: false };
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'pluraCookieModal';
      ov.className = 'cookie-modal-overlay';
      ov.innerHTML = `
        <div class="cookie-modal" role="dialog" aria-modal="true" aria-labelledby="ckModalTitle">
          <div class="cookie-modal-hdr">
            <span class="cookie-modal-title" id="ckModalTitle">Gerenciar cookies</span>
            <button type="button" class="cookie-modal-close" data-ck="close" aria-label="Fechar">✕</button>
          </div>
          <div class="cookie-modal-body">
            <p class="cookie-modal-intro">Escolha quais categorias de cookies a PLURA pode utilizar neste navegador.
            Você pode alterar essa escolha a qualquer momento pelo link “Gerenciar cookies” no rodapé.
            Detalhes na <a href="${docUrl('politica-de-cookies')}">Política de Cookies</a>.</p>

            <div class="cookie-cat">
              <div class="cookie-cat-hdr">
                <span class="cookie-cat-name">Cookies essenciais</span>
                <span class="cookie-cat-always">Sempre ativos</span>
              </div>
              <p>Indispensáveis para o funcionamento e a segurança da plataforma: navegação básica, login em áreas seguras,
              permissões de perfis e integridade das requisições.</p>
            </div>

            <div class="cookie-cat">
              <div class="cookie-cat-hdr">
                <label class="cookie-cat-name" for="ckAnaliticos">Cookies analíticos e de desempenho</label>
                <label class="cookie-switch"><input type="checkbox" id="ckAnaliticos"><span></span></label>
              </div>
              <p>Coletam, de forma estatística e agregada, informações sobre páginas visitadas, rotas de navegação e erros.</p>
            </div>

            <div class="cookie-cat">
              <div class="cookie-cat-hdr">
                <label class="cookie-cat-name" for="ckFuncionalidade">Cookies de funcionalidade</label>
                <label class="cookie-switch"><input type="checkbox" id="ckFuncionalidade"><span></span></label>
              </div>
              <p>Memorizam suas escolhas e preferências, como filtros de acessibilidade física, alimentar ou para neurodivergência.</p>
            </div>
          </div>
          <div class="cookie-modal-footer">
            <button type="button" class="cookie-btn cookie-btn--ghost" data-ck="reject">Rejeitar não essenciais</button>
            <button type="button" class="cookie-btn cookie-btn--ghost" data-ck="save">Salvar preferências</button>
            <button type="button" class="cookie-btn cookie-btn--primary" data-ck="accept">Aceitar todos</button>
          </div>
        </div>`;
      ov.addEventListener('click', e => {
        if (e.target === ov) return closeSettings();
        const b = e.target.closest('[data-ck]');
        if (!b) return;
        if (b.dataset.ck === 'close') return closeSettings();
        if (b.dataset.ck === 'accept') setConsent({ analiticos: true, funcionalidade: true });
        if (b.dataset.ck === 'reject') setConsent({ analiticos: false, funcionalidade: false });
        if (b.dataset.ck === 'save') setConsent({
          analiticos: ov.querySelector('#ckAnaliticos').checked,
          funcionalidade: ov.querySelector('#ckFuncionalidade').checked,
        });
        hideBanner();
        closeSettings();
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && ov.classList.contains('open')) closeSettings();
      });
      document.body.appendChild(ov);
    }
    ov.querySelector('#ckAnaliticos').checked = !!cur.analiticos;
    ov.querySelector('#ckFuncionalidade').checked = !!cur.funcionalidade;
    ov.classList.add('open');
    ov.querySelector('.cookie-modal-close').focus();
  }

  function closeSettings() {
    const ov = document.getElementById('pluraCookieModal');
    if (ov) ov.classList.remove('open');
  }

  /* ─── RODAPÉ INSTITUCIONAL ─── */
  const ICON_MAIL = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><polyline points="3 7 12 13 21 7"/></svg>';
  const ICON_GLOBE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>';
  const ICON_PIN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';

  function renderFooter(el) {
    const home = el.dataset.home || (BASE + 'index.html');
    el.classList.add('site-footer');
    el.innerHTML = `
      <div class="site-footer-grid">
        <div class="site-footer-brand">
          <div class="site-footer-logo">PLURA</div>
          <p>Turismo e lazer acessíveis: conectando pessoas a lugares preparados para recebê-las.</p>
        </div>

        <nav class="site-footer-col" aria-label="Institucional">
          <div class="site-footer-title">Institucional</div>
          <ul>
            <li><a href="${home}">Início</a></li>
            ${DOCS.map(d => `<li><a href="${docUrl(d.slug)}">${d.label}</a></li>`).join('')}
            <li><a href="#" data-cookie-settings>Gerenciar cookies</a></li>
          </ul>
        </nav>

        <div class="site-footer-col">
          <div class="site-footer-title">Contato</div>
          <ul class="site-footer-contact">
            <li>${ICON_MAIL}<a href="mailto:lgpd@plura.app.br">lgpd@plura.app.br</a> <span class="site-footer-muted">(DPO / LGPD)</span></li>
            <li>${ICON_GLOBE}<a href="https://www.plura.app.br/" target="_blank" rel="noopener noreferrer">www.plura.app.br</a></li>
            <li>${ICON_PIN}<span>Maceió/AL</span></li>
          </ul>
        </div>
      </div>
      <div class="site-footer-bottom">
        <span>© ${new Date().getFullYear()} PLURA — Plataforma de Gerenciamento de projeto</span>
        <span>Criada por Master Educação LTDA.</span>
      </div>`;
  }

  /* ─── INIT ─── */
  function init() {
    document.querySelectorAll('footer[data-plura-footer]').forEach(renderFooter);
    document.addEventListener('click', e => {
      const t = e.target.closest('[data-cookie-settings]');
      if (t) { e.preventDefault(); openSettings(); }
    });
    if (!getConsent()) showBanner();
  }

  window.PluraLegal = {
    DOCS, COLLECTION, docUrl, loadDoc, saveDoc, resetDoc, sanitize, dataExtenso, esc,
    getConsent, setConsent, openCookieSettings: openSettings,
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
