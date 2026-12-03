/* termos.js — Seção "Termos e Condições": consulta e edição dos documentos legais
 * (Termos de Uso, Política de Privacidade, Política de Cookies).
 * Leitura: todos os perfis. Edição: níveis A (Administrador) e B (Editor).
 * Os textos ficam na coleção Firestore "documentosLegais" (id = slug do documento);
 * enquanto não houver versão salva, é exibido o modelo inicial de legal/legal-defaults.js. */

let _termosNivel   = null;
let _termosAtual   = 'termos-de-uso';
let _termosDoc     = null;   // documento carregado
let _termosEditing = false;

function _termosCanEdit() {
  return _termosNivel === 'A' || _termosNivel === 'B';
}

async function _termosLoadNivel() {
  const email = localStorage.getItem('plura-user-email') || '';
  try {
    if (!email) { _termosNivel = 'A'; return; }
    if (!firebase.apps.length) return;
    const snap = await firebase.firestore().collection('perfil')
      .where('email', '==', email).limit(1).get();
    _termosNivel = snap.empty ? 'A' : (snap.docs[0].data().nivel || 'A');
  } catch (err) {
    console.error('[termos] Erro ao carregar permissão:', err);
    _termosNivel = 'C';
  }
}

function initTermos() {
  const L  = window.PluraLegal;
  const el = document.getElementById('termos-content');

  el.innerHTML = `
    <div class="section-hero">
      <div class="section-tag">Termos de Uso | Política de Privacidade | Política de Cookies</div>
      <h1 class="section-heading">TERMOS E CONDIÇÕES</h1>
      <p class="section-desc">
        Documentos legais exibidos no rodapé da página inicial e da área de usuários.
        Consulte cada documento abaixo; perfis Administrador e Editor podem editar o texto.
        As alterações são publicadas imediatamente e a data de “Última atualização” é ajustada automaticamente.
      </p>
    </div>

    <div class="lg-admin-tabs" id="lgAdminTabs" role="tablist">
      ${L.DOCS.map(d => `<button type="button" class="filter-btn" role="tab" data-slug="${d.slug}">${d.label}</button>`).join('')}
    </div>

    <div class="lg-admin-card">
      <div class="lg-admin-bar">
        <div class="lg-admin-meta" id="lgAdminMeta"></div>
        <div class="lg-admin-actions" id="lgAdminActions"></div>
      </div>

      <div class="editor-toolbar lg-toolbar" id="lgToolbar" hidden>
        <button type="button" class="tb-btn" data-cmd="bold" title="Negrito"><b>B</b></button>
        <button type="button" class="tb-btn" data-cmd="italic" title="Itálico"><i>I</i></button>
        <button type="button" class="tb-btn" data-cmd="underline" title="Sublinhado"><u>U</u></button>
        <span class="tb-sep"></span>
        <button type="button" class="tb-btn" data-block="H2" title="Título de seção (entra no índice)">T1</button>
        <button type="button" class="tb-btn" data-block="H3" title="Subtítulo">T2</button>
        <button type="button" class="tb-btn" data-block="P"  title="Parágrafo normal">¶</button>
        <span class="tb-sep"></span>
        <button type="button" class="tb-btn" data-cmd="insertUnorderedList" title="Tópicos">•</button>
        <button type="button" class="tb-btn" data-cmd="insertOrderedList" title="Numeração">1.</button>
        <button type="button" class="tb-btn" data-cmd="indent" title="Aumentar recuo">→</button>
        <button type="button" class="tb-btn" data-cmd="outdent" title="Diminuir recuo">←</button>
        <span class="tb-sep"></span>
        <button type="button" class="tb-btn" data-action="link" title="Inserir link">🔗</button>
        <button type="button" class="tb-btn" data-cmd="unlink" title="Remover link">⛓</button>
        <button type="button" class="tb-btn" data-cmd="removeFormat" title="Limpar formatação">⨯</button>
        <span class="tb-sep"></span>
        <button type="button" class="tb-btn" data-cmd="undo" title="Desfazer">↶</button>
        <button type="button" class="tb-btn" data-cmd="redo" title="Refazer">↷</button>
      </div>

      <label class="lg-title-field" id="lgTitleField" hidden>
        <span class="pf-label">Título do documento</span>
        <input class="pf-input" type="text" id="lgTitleInput" maxlength="120">
      </label>

      <div class="lg-body lg-admin-body" id="lgAdminBody"></div>
    </div>
  `;

  el.querySelector('#lgAdminTabs').addEventListener('click', e => {
    const b = e.target.closest('[data-slug]');
    if (!b || b.dataset.slug === _termosAtual) return;
    if (_termosEditing && !confirm('Há uma edição em andamento. Descartar as alterações?')) return;
    _termosSelect(b.dataset.slug);
  });

  el.querySelector('#lgToolbar').addEventListener('mousedown', e => {
    // mantém a seleção no editor ao clicar nos botões
    if (e.target.closest('.tb-btn')) e.preventDefault();
  });
  el.querySelector('#lgToolbar').addEventListener('click', e => {
    const b = e.target.closest('.tb-btn');
    if (!b) return;
    document.getElementById('lgAdminBody').focus();
    if (b.dataset.cmd)   document.execCommand(b.dataset.cmd, false, null);
    if (b.dataset.block) document.execCommand('formatBlock', false, b.dataset.block);
    if (b.dataset.action === 'link') {
      const url = prompt('Endereço do link (https://..., mailto:...):', 'https://');
      if (url && url !== 'https://') document.execCommand('createLink', false, url.trim());
    }
  });

  window.addEventListener('beforeunload', e => {
    if (_termosEditing) { e.preventDefault(); e.returnValue = ''; }
  });

  _termosLoadNivel().then(() => _termosSelect(_termosAtual));
}

async function _termosSelect(slug) {
  const L = window.PluraLegal;
  _termosAtual = slug;
  _termosEditing = false;
  document.querySelectorAll('#lgAdminTabs [data-slug]').forEach(b => {
    const on = b.dataset.slug === slug;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on);
  });
  const body = document.getElementById('lgAdminBody');
  body.innerHTML = '<div class="lg-loading">Carregando…</div>';
  _termosDoc = await L.loadDoc(slug);
  _termosRenderView();
}

function _termosRenderView() {
  const L    = window.PluraLegal;
  const d    = _termosDoc;
  const body = document.getElementById('lgAdminBody');

  _termosEditing = false;
  body.contentEditable = 'false';
  body.classList.remove('lg-editing');
  body.innerHTML = d ? d.html : '<p>Documento não encontrado.</p>';
  document.getElementById('lgToolbar').hidden = true;
  document.getElementById('lgTitleField').hidden = true;

  document.getElementById('lgAdminMeta').innerHTML = d ? `
    <div class="lg-admin-title">${L.esc(d.titulo)}</div>
    <div class="lg-updated">
      ${d.atualizadoEm ? 'Última atualização em ' + L.esc(d.atualizadoEm) : ''}
      ${d.origem === 'modelo'
        ? '<span class="lg-badge">Modelo inicial — ainda não editado</span>'
        : (d.atualizadoPor ? ' · por ' + L.esc(d.atualizadoPor) : '')}
    </div>` : '';

  const pub = L.docUrl(_termosAtual);
  document.getElementById('lgAdminActions').innerHTML = `
    <a class="lg-btn" href="${pub}" target="_blank" rel="noopener">Ver página pública ↗</a>
    ${_termosCanEdit() ? `
      ${d && d.origem === 'banco' ? '<button type="button" class="lg-btn" id="lgResetBtn">Restaurar modelo</button>' : ''}
      <button type="button" class="lg-btn lg-btn--primary" id="lgEditBtn">Editar documento</button>` : ''}
  `;

  const editBtn = document.getElementById('lgEditBtn');
  if (editBtn) editBtn.addEventListener('click', _termosStartEdit);
  const resetBtn = document.getElementById('lgResetBtn');
  if (resetBtn) resetBtn.addEventListener('click', _termosReset);
}

function _termosStartEdit() {
  if (!_termosCanEdit() || !_termosDoc) return;
  _termosEditing = true;
  const body = document.getElementById('lgAdminBody');
  body.contentEditable = 'true';
  body.classList.add('lg-editing');
  document.getElementById('lgToolbar').hidden = false;
  document.getElementById('lgTitleField').hidden = false;
  document.getElementById('lgTitleInput').value = _termosDoc.titulo;
  document.getElementById('lgAdminActions').innerHTML = `
    <button type="button" class="btn-modal-cancel" id="lgCancelBtn">Cancelar</button>
    <button type="button" class="btn-modal-save" id="lgSaveBtn">Salvar e publicar</button>
  `;
  document.getElementById('lgCancelBtn').addEventListener('click', () => {
    if (confirm('Descartar as alterações feitas neste documento?')) _termosRenderView();
  });
  document.getElementById('lgSaveBtn').addEventListener('click', _termosSave);
  body.focus();
}

async function _termosSave() {
  const L   = window.PluraLegal;
  const btn = document.getElementById('lgSaveBtn');
  const titulo = document.getElementById('lgTitleInput').value.trim() || _termosDoc.titulo;
  const html   = document.getElementById('lgAdminBody').innerHTML;
  if (!document.getElementById('lgAdminBody').textContent.trim()) {
    alert('O documento não pode ficar vazio.');
    return;
  }
  btn.disabled = true;
  btn.textContent = 'Salvando…';
  try {
    const saved = await L.saveDoc(_termosAtual, {
      titulo, html, autor: localStorage.getItem('plura-user-nome') || localStorage.getItem('plura-user-email') || '',
    });
    _termosDoc = Object.assign({ slug: _termosAtual, origem: 'banco' }, saved);
    _termosRenderView();
  } catch (err) {
    console.error('[termos] Erro ao salvar:', err);
    alert('Não foi possível salvar o documento. Verifique sua conexão e tente novamente.');
    btn.disabled = false;
    btn.textContent = 'Salvar e publicar';
  }
}

async function _termosReset() {
  if (!confirm('Restaurar o texto do modelo inicial? A versão editada será apagada e não poderá ser recuperada.')) return;
  try {
    await window.PluraLegal.resetDoc(_termosAtual);
    _termosSelect(_termosAtual);
  } catch (err) {
    console.error('[termos] Erro ao restaurar:', err);
    alert('Não foi possível restaurar o modelo.');
  }
}
