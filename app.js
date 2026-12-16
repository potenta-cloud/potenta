/* Potenta · Revisión comercial — app estática; los datos comerciales llegan cifrados (ver auth.js) */
(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const A = () => window.PotentaAuth;

  // ---------- Avisos y diálogos (los usa también usuarios.js) ----------
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  const dlg = $('#dlg');
  let dlgSubmit = null;
  function openDialog({ title, body, ok = 'Guardar', onSubmit, onOpen }) {
    $('#dlg-title').textContent = title;
    $('#dlg-body').innerHTML = body;
    $('#dlg-ok').textContent = ok;
    $('#dlg-error').hidden = true;
    dlgSubmit = onSubmit;
    dlg.showModal();
    onOpen?.($('#dlg-body'));
    $('#dlg-body input, #dlg-body select, #dlg-body textarea')?.focus();
  }
  $('#dlg-cancel').addEventListener('click', () => dlg.close());
  $('#dlg-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!dlgSubmit) return dlg.close();
    const fd = Object.fromEntries(new FormData(e.target));
    const err = dlgSubmit(fd, $('#dlg-body'));
    if (err) { const p = $('#dlg-error'); p.textContent = err; p.hidden = false; return; }
    dlg.close(); render();
  });

  // ---------- Vistas ----------
  // Comercial, HubSpot y Tareas (vista 'marketing'): todos (el asesor solo recibe lo suyo). Actualizar datos y Usuarios: solo administradores.
  const views = {
    comercial: () => window.renderComercial($('#app')),
    hubspot: () => window.renderHubspot($('#app')),
    marketing: () => window.renderMarketing($('#app')),
    clientes: () => window.renderClientes($('#app')),
    importar: () => window.renderImportar($('#app')),
    usuarios: () => window.renderUsuarios($('#app')),
  };
  const soloAdmin = ['importar', 'usuarios'];
  // Según el área del usuario (Usuarios → Área): el asesor ve Comercial y HubSpot, solo Marketing, o las tres
  const permitida = (v) => views[v] && (soloAdmin.includes(v) ? A().esAdmin() : A().vistas().includes(v));
  // La ruta puede traer un detalle después de "/" (p. ej. #clientes/<cliente>)
  function currentView() {
    const v = location.hash.slice(1).split('/')[0];
    return permitida(v) ? v : A().vistas()[0] || 'comercial';
  }

  function render() {
    document.body.classList.toggle('sin-sesion', !A().sesion());
    if (!A().sesion()) { window.renderLogin($('#app'), () => { location.hash = '#comercial'; render(); }); return; }
    actualizarMenuSesion();
    const v = currentView();
    if (location.hash.slice(1).split('/')[0] !== v) history.replaceState(null, '', `#${v}`);
    $$('#tabs a').forEach((a) => a.classList.toggle('active', a.dataset.view === v));
    views[v]();
  }

  // Menú de sesión: usuario actual y opciones de administrador
  function actualizarMenuSesion() {
    const s = A().sesion();
    $('#menu-usuario').textContent = s ? `${s.usuario} · ${{ admin: 'Administrador', lector: 'Lector', asesor: s.area === 'marketing' ? 'Marketing' : `Asesor (${s.asesor})` }[s.rol] || s.rol}` : '';
    $$('[data-admin]').forEach((el) => { el.hidden = !A().esAdmin(); });
    $$('#tabs a[data-view]').forEach((a) => { if (!soloAdmin.includes(a.dataset.view)) a.hidden = !A().vistas().includes(a.dataset.view); });
    // Tareas: "Tareas" para administrador y lector; el asesor ve "Mis actividades de marketing / comerciales" según su área
    const tt = $('#tabs a[data-view="marketing"]'); if (tt && window.tituloTareas) tt.textContent = window.tituloTareas();
  }

  // ---------- Menú ----------
  const menu = $('#menu');
  $('#btn-menu').onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; };
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) menu.hidden = true; });
  menu.addEventListener('click', (e) => {
    const act = e.target.dataset.act; if (!act) return;
    menu.hidden = true;
    if (act === 'usuarios') location.hash = '#usuarios';
    else if (act === 'excel-comercial') location.hash = '#importar';
    else if (act === 'salir') { A().salir(); location.hash = ''; render(); toast('Sesión cerrada'); }
  });

  // ---------- Tema ----------
  const THEME_KEY = 'potenta-theme';
  try { const th = localStorage.getItem(THEME_KEY); if (th) document.documentElement.dataset.theme = th; } catch {}
  $('#btn-theme').onclick = () => {
    const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch {}
  };

  window.openDialog = openDialog;
  window.toast = toast;
  window.addEventListener('hashchange', render);
  $('#app').innerHTML = '<p class="muted" style="margin-top:32px">Cargando…</p>';
  A().restaurar().finally(render);

  // Revisa si hay datos nuevos (p. ej. del sincronizador de SAP) al volver a la pestaña y cada 40 s.
  // No refresca en Actualizar datos ni en Usuarios, para no perder lo que se esté escribiendo.
  let ultimoRefresco = Date.now();
  async function refrescar() {
    if (document.hidden || dlg.open || !['comercial', 'hubspot', 'marketing'].includes(currentView()) || Date.now() - ultimoRefresco < 20000) return;
    ultimoRefresco = Date.now();
    if (currentView() === 'marketing') { window.refrescarMarketing?.(); return; }
    if (await A().refrescar()) render();
  }
  document.addEventListener('visibilitychange', refrescar);
  setInterval(refrescar, 40000);
})();
