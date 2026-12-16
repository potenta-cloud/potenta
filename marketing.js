/* Potenta · Tareas (Marketing / actividades) y Visitas de campo de los técnicos: calendarios semanales de lunes a viernes.
 * El administrador elige el día de la semana y le asigna la actividad a un responsable; el responsable marca si la
 * inició, si está en proceso o si la finalizó. Cada actividad se evalúa: cumplido (finalizada), en proceso (aún es su
 * día o no ha llegado) o bajo (pasó el día sin finalizarse). Una tarea larga va de un día de inicio a una fecha de cierre:
 * solo se marca iniciada y finalizada, y no cuenta como atrasada hasta que pase su cierre.
 * El responsable solo avanza el estado (iniciada → en proceso o finalizada) y solo en actividades de hoy en adelante;
 * al guardar En proceso o Finalizada ya no puede cambiarla: regresar un estado o cambiar algo es del administrador.
 * Sábado y domingo no son laborables: no aparecen en el calendario (salvo que tengan actividades) ni cuentan en los días.
 * Las tareas se guardan cifradas en el repositorio de tareas (ver auth.js → guardarTareas), con area 'marketing'. */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const A = () => window.PotentaAuth;
  const aviso = (m) => (window.toast ? window.toast(m) : alert(m));

  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  // Lo que marca el responsable y cuánto avance representa
  const PROG = { pendiente: ['Sin iniciar', 0, '○'], iniciada: ['Iniciada', 25, '▶'], proceso: ['En proceso', 50, '⏳'], finalizada: ['Finalizada', 100, '✔'] };
  // Evaluación frente al día asignado
  const ESTADOS = { bajo: ['Bajo', 'bad'], proceso: ['En proceso', 'warn'], cumplido: ['Cumplido', 'ok'] };

  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hoy = () => iso(new Date());
  const fecha = (s) => new Date(`${s}T12:00`);
  const mas = (s, n) => { const d = fecha(s); d.setDate(d.getDate() + n); return iso(d); };
  const lunes = (s) => { const d = fecha(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
  const fmt = (s) => { if (!s) return '—'; const d = fecha(s); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`; };
  const larga = (t) => t.tipo === 'larga';
  const inicioDe = (t) => (larga(t) && t.inicio) || t.vence;
  const dif = (a, b) => Math.round((fecha(b) - fecha(a)) / 864e5);
  const finde = (s) => [0, 6].includes(fecha(s).getDay());
  // Días hábiles (lunes a viernes) desde a (sin contarlo) hasta b; negativo si b ya pasó
  const habiles = (a, b) => { if (b < a) return -habiles(b, a); let n = 0; for (let d = mas(a, 1); d <= b; d = mas(d, 1)) if (!finde(d)) n++; return n; };
  // Nombre de la sección según quién entra
  const titulo = () => { const s = A().sesion() || {}; if (s.rol !== 'asesor') return 'Tareas';
    return { marketing: 'Mis actividades de marketing', comercial: 'Mis actividades comerciales' }[s.area] || 'Mis actividades'; };
  window.tituloTareas = titulo;
  const progDe = (t) => (PROG[t.progreso] ? t.progreso : Number(t.avance) >= 100 ? 'finalizada' : Number(t.avance) > 0 ? 'proceso' : 'pendiente');
  const avance = (t) => PROG[progDe(t)][1];
  const estadoDe = (t) => (progDe(t) === 'finalizada' ? 'cumplido' : t.vence && t.vence < hoy() ? 'bajo' : 'proceso');
  // Cumplimiento: promedio del avance de las actividades que ya debían estar listas (cumplidas o vencidas).
  // Cumplido: todo listo · en proceso: 60 % o más, o al día con actividades aún a tiempo · bajo: menos de 60 %.
  const nivel = (r) => (!r.n ? null : r.cumpl == null ? 'proceso' : r.cumpl >= 100 ? (r.p ? 'proceso' : 'cumplido') : r.cumpl >= 60 ? 'proceso' : 'bajo');
  const pct = (v) => (v == null ? '—' : `${Math.round(v)} %`);
  const resumen = (ts) => {
    const n = ts.length, c = ts.filter((t) => estadoDe(t) === 'cumplido').length, b = ts.filter((t) => estadoDe(t) === 'bajo').length;
    const exig = ts.filter((t) => estadoDe(t) !== 'proceso');
    return { n, c, b, p: n - c - b, cumpl: exig.length ? exig.reduce((s, t) => s + avance(t), 0) / exig.length : null,
      prom: n ? ts.reduce((s, t) => s + avance(t), 0) / n : null };
  };
  const badge = (k) => `<span class="badge ${ESTADOS[k][1]}">${ESTADOS[k][0]}</span>`;
  const barra = (v, k) => `<div class="mk-bar" title="${pct(v)}"><span class="${k}" style="width:${v}%"></span></div>`;

  const f = { resp: '', semana: null, periodo: 'semana', modo: 'act', tec: '' }; // modo: 'act' actividades · 'campo' visitas de campo
  let guardando = false, cargadoUna = false, cargando = false;
  let raiz = null;
  let repHTML = ''; // reporte armado para imprimir (se vuelve a pintar si la pantalla se refresca mientras se imprime)

  const admin = () => A().esAdmin();
  // Estados a los que puede pasar el responsable: solo hacia adelante y empezando por Iniciada; En proceso y Finalizada lo cierran.
  // El administrador puede elegir cualquiera (también regresar).
  const SIGUE = {
    dia: { pendiente: ['iniciada'], iniciada: ['iniciada', 'proceso', 'finalizada'], proceso: [], finalizada: [] },
    larga: { pendiente: ['iniciada'], iniciada: ['iniciada', 'finalizada'], proceso: [], finalizada: [] },
  };
  const estadosDe = (t) => (larga(t) ? ['pendiente', 'iniciada', 'finalizada'] : Object.keys(PROG));
  const opcionesDe = (t) => (admin() ? estadosDe(t) : SIGUE[larga(t) ? 'larga' : 'dia'][progDe(t)] || []);
  // El responsable solo cambia actividades de hoy en adelante (o una tarea larga hasta su cierre) y que no estén finalizadas
  const puedeMarcar = (t) => !guardando && (admin() ? true
    : A().tareasActivas() && A().puedeEditarTarea(t) && t.vence >= hoy() && opcionesDe(t).length > 0);
  const yo = () => A().sesion()?.usuario || '';

  async function guardar(cambiar, mensaje, ok) {
    if (!A().tareasActivas() && !A().token()) { aviso('Falta el token de GitHub: pégalo en Menú → Usuarios.'); return false; }
    guardando = true; pintar();
    try { await A().guardarTareas(cambiar, mensaje, A().token()); aviso(ok); return true; }
    catch (e) { aviso(e.message || String(e)); return false; }
    finally { guardando = false; pintar(); }
  }
  async function cargar(forzar) {
    if (cargando || !A().tareasActivas()) return;
    cargando = true;
    try { const cambio = await A().cargarTareas(forzar); cargadoUna = true; if (cambio || forzar) pintar(); }
    catch (e) { cargadoUna = true; aviso(e.message || String(e)); }
    finally { cargando = false; }
  }
  // Responsables: los usuarios de la app más los ya usados
  const responsables = (ts) => [...new Set([...A().cuentas().map((c) => c.usuario), ...ts.map((t) => t.responsable)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

  function pintar() {
    if (!raiz || location.hash.slice(1) !== 'marketing') return;
    if (!f.semana) f.semana = lunes(hoy());
    if (f.modo === 'campo' && esTecnico()) return pintarCampo();
    const todas = A().tareas().filter((t) => t.area === 'marketing');
    const asesor = A().esAsesor(), adm = admin(), hoyS = hoy();
    if (!f.semana) f.semana = lunes(hoyS);
    const resps = [...new Set(todas.map((t) => t.responsable).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    if (f.resp && !resps.includes(f.resp)) f.resp = '';
    const deResp = todas.filter((t) => !f.resp || t.responsable === f.resp);
    const fin = mas(f.semana, 6), mesSem = f.semana.slice(0, 7);
    // Del día: las de esta semana; tareas largas: las que se cruzan con esta semana
    const largasSem = deResp.filter((t) => larga(t) && inicioDe(t) <= fin && t.vence >= f.semana).sort((a, b) => inicioDe(a).localeCompare(inicioDe(b)) || a.vence.localeCompare(b.vence));
    const enSemana = [...deResp.filter((t) => !larga(t) && t.vence >= f.semana && t.vence <= fin), ...largasSem];
    const periodo = f.periodo === 'semana' ? enSemana : f.periodo === 'mes' ? deResp.filter((t) => (t.vence || '').startsWith(mesSem)) : deResp;
    const k = resumen(periodo), kN = nivel(k);
    const atrasadas = deResp.filter((t) => t.vence < f.semana && estadoDe(t) === 'bajo').sort((a, b) => a.vence.localeCompare(b.vence));
    const porResp = [...new Set(periodo.map((t) => t.responsable || '(Sin asignar)'))].map((r) => ({ r, ...resumen(periodo.filter((t) => (t.responsable || '(Sin asignar)') === r)) }))
      .sort((a, b) => (a.cumpl ?? 101) - (b.cumpl ?? 101) || a.r.localeCompare(b.r, 'es'));
    const chip = (attr, val, cur, label) => `<button class="chip ${cur ? 'on' : ''}" data-${attr}="${esc(val)}">${esc(label)}</button>`;
    const l = fecha(f.semana), d7 = fecha(fin);
    const semTxt = `${l.getDate()} ${MESES[l.getMonth()]} – ${d7.getDate()} ${MESES[d7.getMonth()]} ${d7.getFullYear()}`;
    const perTxt = { semana: 'de la semana', mes: `de ${MESES_L[l.getMonth()]}`, todo: 'de todo el cronograma' }[f.periodo];

    const tarjeta = (t) => { const e = estadoDe(t), p = progDe(t), mia = A().esAsesor() && A().puedeEditarTarea(t);
      const dc = habiles(hoyS, t.vence);
      return `<div class="mk-act ${e} ${larga(t) ? 'larga' : ''}">
        <div class="mk-act-tit">${larga(t) ? '<span class="badge info">Tarea larga</span> ' : ''}${esc(t.titulo)}</div>
        ${larga(t) ? `<div class="mk-act-desc">📅 ${esc(fmt(inicioDe(t)))} → <b>${esc(fmt(t.vence))}</b>${e === 'cumplido' ? '' : t.vence === hoyS ? ' · cierra hoy' : t.vence < hoyS ? ' · ya cerró' : ` · cierra en ${dc} día${dc === 1 ? '' : 's'} hábil${dc === 1 ? '' : 'es'}`}</div>` : ''}
        ${larga(t) && p === 'pendiente' && inicioDe(t) < hoyS && e !== 'bajo' ? '<div class="mk-act-desc" style="color:var(--warn)">Aún no la marca como iniciada</div>' : ''}
        ${t.descripcion ? `<div class="muted mk-act-desc">${esc(t.descripcion)}</div>` : ''}
        ${asesor ? '' : `<div class="mk-act-resp">👤 ${esc(t.responsable || 'Sin asignar')}</div>`}
        <div class="mk-act-est"><span class="mk-prog ${p}">${PROG[p][2]} ${PROG[p][0]}</span> ${badge(e)}</div>
        ${e === 'cumplido' && t.cumplidoEl && t.cumplidoEl > t.vence ? '<div class="muted mk-act-desc">finalizada fuera de su día</div>' : ''}
        ${t.nota ? `<div class="mk-act-desc">📝 ${esc(t.nota)}</div>` : ''}
        <div class="mk-act-acc">${puedeMarcar(t) ? `<button class="small" data-marcar="${esc(t.id)}">${asesor ? 'Actualizar' : 'Estado'}</button>` : mia && !guardando ? `<span class="muted" style="font-size:.75rem" title="Solo el administrador puede cambiarla">🔒 ${p === 'finalizada' ? 'Finalizada' : p === 'proceso' && t.vence >= hoyS ? 'Guardada en proceso · solo el administrador la cambia' : 'Día cerrado'}</span>` : ''}${adm && !guardando ? ` <button class="small" data-editar="${esc(t.id)}" title="Editar">✎</button> <button class="small danger" data-borrar="${esc(t.id)}" title="Eliminar">🗑</button>` : ''}</div>
      </div>`; };

    const dias = Array.from({ length: 7 }, (_, i) => mas(f.semana, i)).filter((d, i) => i < 5 || enSemana.some((t) => !larga(t) && t.vence === d));
    const col = (s, ini) => { const i = ini ? dias.findIndex((d) => d >= s) : dias.length - 1 - [...dias].reverse().findIndex((d) => d <= s); return i < 0 || i >= dias.length ? (ini ? 0 : dias.length - 1) : i; };
    raiz.innerHTML = `
      <div class="page-head"><h1>${esc(titulo())}${asesor ? '' : ' · calendario semanal'}</h1>
        <span class="head-actions">${guardando ? '<span class="muted">Guardando…</span> ' : ''}${adm ? '<button class="small-btn" id="mk-pdf" title="Reporte para imprimir o guardar en PDF: indicadores y detalle de tareas sin finalizar, por área y responsable">🖨 Reporte PDF</button>' : ''}</span></div>
      ${!A().tareasActivas() && !adm ? '<div class="card" style="margin-bottom:16px"><p class="muted" style="margin:0">El administrador aún no activó las tareas compartidas.</p></div>' : ''}
      <div class="card filtros">
        ${modoChips()}
        <div class="frow"><span class="flabel">Semana</span><div class="chips">
          <button class="chip" data-nav="-7" title="Semana anterior">◀</button>
          <button class="chip ${f.semana === lunes(hoyS) ? 'on' : ''}" data-nav="0">Esta semana</button>
          <button class="chip" data-nav="7" title="Semana siguiente">▶</button>
          <span class="mk-semtxt"><b>${semTxt}</b></span></div></div>
        <div class="frow"><span class="flabel">Resumen</span><div class="chips">${chip('per', 'semana', f.periodo === 'semana', 'Semana')}${chip('per', 'mes', f.periodo === 'mes', 'Mes')}${chip('per', 'todo', f.periodo === 'todo', 'Todo')}</div></div>
        ${asesor ? '' : `<div class="frow"><span class="flabel">Responsable</span><select id="mk-resp" style="max-width:320px"><option value="">Todos</option>${resps.map((r) => `<option ${f.resp === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>`}
        <p class="muted" style="margin:4px 0 0;font-size:.8rem">${adm ? 'Toca <b>＋</b> en un día para asignarle una actividad del día o una <b>tarea larga</b> con fecha de cierre. ' : ''}Semana laboral de lunes a viernes. El responsable primero marca <b>Iniciada</b> y luego <b>En proceso</b> (con el motivo) o <b>Finalizada</b>; una vez guardada en proceso o finalizada ya no puede cambiarla, ni tampoco días anteriores${adm ? ' (eso lo haces tú)' : ''}. Las tareas largas solo tienen Iniciada y Finalizada, y no cuentan como atrasadas hasta su cierre. Evaluación: <b>Cumplido</b> si se finalizó · <b>En proceso</b> mientras no pase su día · <b>Bajo</b> si pasó el día sin finalizarse. El <b>cumplimiento</b> promedia el avance (iniciada 25 %, en proceso 50 %, finalizada 100 %) de las actividades que ya debían estar listas.</p>
      </div>

      <div class="kpis">
        <div class="kpi card"><div class="label">Cumplimiento ${perTxt}</div><div class="value">${pct(k.cumpl)}</div><div class="sub">${kN ? badge(kN) : 'Sin actividades'}${k.n ? ` · avance general ${pct(k.prom)}` : ''}</div></div>
        <div class="kpi card"><div class="label">Cumplidas</div><div class="value">${k.c}</div><div class="sub">de ${k.n} actividades</div></div>
        <div class="kpi card"><div class="label">En proceso</div><div class="value">${k.p}</div><div class="sub">a tiempo</div></div>
        <div class="kpi card"><div class="label">Bajo</div><div class="value" style="${k.b ? 'color:var(--bad)' : ''}">${k.b}</div><div class="sub">pasó su día sin finalizarse</div></div>
      </div>

      <div class="card no-print" style="margin-bottom:16px">
        <h2>Semana del ${semTxt}</h2>
        ${!cargadoUna && A().tareasActivas() ? '<p class="muted">Cargando actividades…</p>' : `${largasSem.length ? `<div class="mk-largas-tit"><b>Tareas largas</b> <span class="muted">· de su inicio a su cierre</span></div><div class="mk-largas" style="--mk-cols:${dias.length}">${largasSem.map((t) => {
            const a = col(inicioDe(t), true) + 1, z = Math.max(a, col(t.vence, false) + 1);
            return `<div class="mk-larga" style="grid-column:${a} / ${z + 1}">${tarjeta(t)}</div>`; }).join('')}</div>` : ''}<div class="mk-cal" style="--mk-cols:${dias.length}">${dias.map((d, i) => { const ts = enSemana.filter((t) => !larga(t) && t.vence === d).sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));
          return `<div class="mk-dia ${d === hoyS ? 'hoy' : ''} ${d < hoyS ? 'pasado' : ''}">
            <div class="mk-dia-head"><span><b>${SEMANA[(fecha(d).getDay() + 6) % 7]}</b> <span class="muted">${fecha(d).getDate()} ${MESES[fecha(d).getMonth()]}</span>${d === hoyS ? ' <span class="badge info">Hoy</span>' : ''}</span>${adm && !guardando ? `<button class="small mk-mas" data-nueva="${d}" title="Asignar actividad el ${SEMANA[(fecha(d).getDay() + 6) % 7].toLowerCase()}">＋</button>` : ''}</div>
            ${ts.map(tarjeta).join('') || '<div class="muted mk-vacio">—</div>'}
          </div>`; }).join('')}</div>`}
      </div>

      ${asesor || porResp.length < 2 ? '' : `<div class="card" style="margin-bottom:16px"><h2>Por responsable <span class="muted" style="font-weight:400;font-size:.85rem">· ${perTxt}</span></h2><div style="overflow-x:auto"><table class="mini">
        <thead><tr><th class="nosort">Responsable</th><th class="nosort num">Actividades</th><th class="nosort num">Cumplidas</th><th class="nosort num">En proceso</th><th class="nosort num">Bajo</th><th class="nosort" style="min-width:160px">Cumplimiento</th><th class="nosort"></th></tr></thead>
        <tbody>${porResp.map((x) => { const nv = nivel(x); return `<tr><td><a href="#marketing" data-fresp="${esc(x.r)}">${esc(x.r)}</a></td><td class="num">${x.n}</td><td class="num">${x.c}</td><td class="num">${x.p}</td><td class="num">${x.b}</td><td>${x.cumpl == null ? '<span class="muted">aún a tiempo</span>' : `${barra(x.cumpl, nv)} <span class="muted">${pct(x.cumpl)}</span>`}</td><td>${nv ? badge(nv) : ''}</td></tr>`; }).join('')}</tbody>
      </table></div></div>`}

      ${atrasadas.length ? `<div class="card no-print" style="margin-bottom:16px"><h2>Pendientes de semanas anteriores</h2><p class="muted" style="margin-top:0;font-size:.85rem">Actividades cuyo día ya pasó y no se finalizaron.</p>
        <div class="mk-lista">${atrasadas.map((t) => `<div class="mk-fila"><span class="mk-fila-f"><b>${esc(fmt(t.vence))}</b></span>${tarjeta(t)}</div>`).join('')}</div></div>` : ''}
      ${repHTML ? `<div id="mk-rep" class="mk-print">${repHTML}</div>` : ''}`;

    $$('[data-nav]', raiz).forEach((b) => b.onclick = () => { const n = Number(b.dataset.nav); f.semana = n ? mas(f.semana, n) : lunes(hoy()); pintar(); });
    $$('[data-per]', raiz).forEach((b) => b.onclick = () => { f.periodo = b.dataset.per; pintar(); });
    $$('[data-modo]', raiz).forEach((b) => b.onclick = () => { f.modo = b.dataset.modo; pintar(); });
    $$('[data-fresp]', raiz).forEach((a) => a.onclick = (e) => { e.preventDefault(); f.resp = a.dataset.fresp === '(Sin asignar)' ? '' : a.dataset.fresp; pintar(); });
    const sr = $('#mk-resp', raiz); if (sr) sr.onchange = () => { f.resp = sr.value; pintar(); };
    const bp = $('#mk-pdf', raiz); if (bp) bp.onclick = dlgReporte;
    const porId = (id) => todas.find((t) => t.id === id);
    $$('[data-nueva]', raiz).forEach((b) => b.onclick = () => dlgTarea(null, todas, b.dataset.nueva));
    $$('[data-marcar]', raiz).forEach((b) => b.onclick = () => dlgEstado(porId(b.dataset.marcar)));
    $$('[data-editar]', raiz).forEach((b) => b.onclick = () => dlgTarea(porId(b.dataset.editar), todas));
    $$('[data-borrar]', raiz).forEach((b) => b.onclick = () => { const t = porId(b.dataset.borrar);
      if (t && confirm(`¿Eliminar la actividad "${t.titulo}"? No se puede deshacer.`)) guardar((xs) => xs.filter((x) => x.id !== t.id), `Marketing: elimina "${t.titulo}"`, 'Actividad eliminada'); });
  }

  // ---------- Reporte PDF (solo administrador) ----------
  // Área de un responsable según su usuario: asesor de Marketing, de Comercial o de ambas; los demás no tienen área
  const AREA_TXT = { todas: 'Todas', comercial: 'Comercial', marketing: 'Marketing' };
  function areasDe(usuario) {
    const c = A().cuentas().find((x) => (x.usuario || '').toLowerCase() === (usuario || '').toLowerCase());
    if (!c || c.rol !== 'asesor') return [];
    return c.area === 'marketing' ? ['marketing'] : c.area === 'ambas' ? ['comercial', 'marketing'] : ['comercial'];
  }
  const tareasMk = () => A().tareas().filter((t) => t.area === 'marketing');
  function dlgReporte() {
    const resps = [...new Set(tareasMk().map((t) => t.responsable).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    const tecs = [...new Set(visitas().map((t) => t.responsable).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    const l = fecha(f.semana), d7 = fecha(mas(f.semana, 6));
    const semTxt = `${l.getDate()} ${MESES[l.getMonth()]} – ${d7.getDate()} ${MESES[d7.getMonth()]} ${d7.getFullYear()}`;
    window.openDialog({
      title: 'Reporte PDF',
      ok: 'Generar PDF',
      body: `<div class="form-grid">
        <div class="full"><label for="rp-cont">Contenido</label><select id="rp-cont" name="cont"><option value="act">Actividades (marketing / comerciales)</option><option value="campo" ${f.modo === 'campo' ? 'selected' : ''}>Visitas de campo</option></select></div>
        <div id="rp-area-box"><label for="rp-area">Área</label><select id="rp-area" name="area">${Object.entries(AREA_TXT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div><label for="rp-resp" id="rp-resp-lbl">Responsable</label><select id="rp-resp" name="resp"></select></div>
        <div class="full"><label for="rp-per">Periodo</label><select id="rp-per" name="per">
          <option value="semana" ${f.periodo === 'semana' ? 'selected' : ''}>Semana del ${semTxt}</option>
          <option value="mes" ${f.periodo === 'mes' ? 'selected' : ''}>Mes de ${MESES_L[l.getMonth()]} ${l.getFullYear()}</option>
          <option value="todo" ${f.periodo === 'todo' ? 'selected' : ''}>Todo el cronograma</option></select></div>
      </div>
      <p class="muted" style="font-size:.8rem;margin:8px 0 0" id="rp-ayuda"></p>`,
      onOpen: (b) => { const co = $('#rp-cont', b), ar = $('#rp-area', b), rs = $('#rp-resp', b);
        const llenar = () => { const campo = co.value === 'campo', prev = rs.value || (campo ? f.tec : f.resp);
          $('#rp-area-box', b).hidden = campo; $('#rp-resp-lbl', b).textContent = campo ? 'Técnico' : 'Responsable';
          $('#rp-ayuda', b).textContent = campo ? 'Incluye los indicadores (finalizadas, negocios creados, reagendadas) y el detalle de cada visita con su estado e informe, también las pendientes de semanas anteriores.'
            : 'El área sale del usuario del responsable (Usuarios → Área que ve). Incluye los indicadores y el detalle de las tareas sin finalizar, también las de semanas anteriores.';
          const lista = campo ? tecs : resps.filter((r) => ar.value === 'todas' || areasDe(r).includes(ar.value));
          rs.innerHTML = `<option value="">Todos</option>${lista.map((r) => `<option ${r === prev ? 'selected' : ''}>${esc(r)}</option>`).join('')}`; };
        ar.onchange = llenar; co.onchange = () => { rs.value = ''; llenar(); }; llenar(); },
      onSubmit: (fd) => {
        const campo = fd.cont === 'campo';
        const html = campo ? reporteCampo(fd.resp, fd.per) : reporte(tareasMk(), fd.area, fd.resp, fd.per);
        if (!html) return campo ? 'No hay visitas para ese técnico y periodo.' : 'No hay actividades para esa área, responsable y periodo.';
        repHTML = html; pintar();
        const perN = { semana: `semana ${semTxt}`, mes: `${MESES_L[l.getMonth()]} ${l.getFullYear()}`, todo: 'todo' }[fd.per];
        setTimeout(() => imprimir(campo ? `Reporte de visitas de campo${fd.resp ? ` - ${fd.resp}` : ''} - ${perN}`
          : `Reporte de tareas - ${AREA_TXT[fd.area]}${fd.resp ? ` - ${fd.resp}` : ''} - ${perN}`), 100);
      },
    });
  }
  function reporte(todas, area, resp, per) {
    const ini = per === 'semana' ? f.semana : per === 'mes' ? `${f.semana.slice(0, 7)}-01` : '';
    const fin = per === 'semana' ? mas(f.semana, 6) : per === 'mes' ? `${f.semana.slice(0, 7)}-31` : '9999-12-31';
    const ts = todas.filter((t) => (area === 'todas' || areasDe(t.responsable).includes(area)) && (!resp || t.responsable === resp));
    // Del periodo: actividades del día dentro del periodo y tareas largas que se cruzan con él
    const delPer = ts.filter((t) => (larga(t) ? inicioDe(t) <= fin && t.vence >= ini : t.vence >= ini && t.vence <= fin));
    // Detalle: lo del periodo que no se ha finalizado, más lo que quedó pendiente de antes del periodo
    const detalle = [...delPer.filter((t) => estadoDe(t) !== 'cumplido'), ...ts.filter((t) => t.vence < ini && estadoDe(t) === 'bajo')]
      .sort((a, b) => a.vence.localeCompare(b.vence) || (a.responsable || '').localeCompare(b.responsable || '', 'es'));
    if (!delPer.length && !detalle.length) return '';
    const k = resumen(delPer), kN = nivel(k), l = fecha(f.semana), d7 = fecha(mas(f.semana, 6));
    const perTxt = { semana: `Semana del ${l.getDate()} ${MESES[l.getMonth()]} – ${d7.getDate()} ${MESES[d7.getMonth()]} ${d7.getFullYear()}`, mes: `${MESES_L[l.getMonth()]} ${l.getFullYear()}`, todo: 'Todo el cronograma' }[per];
    const porResp = [...new Set(delPer.map((t) => t.responsable || '(Sin asignar)'))].map((r) => ({ r, ...resumen(delPer.filter((t) => (t.responsable || '(Sin asignar)') === r)) }))
      .sort((a, b) => (a.cumpl ?? 101) - (b.cumpl ?? 101) || a.r.localeCompare(b.r, 'es'));
    const ahora = new Date(), conResp = !resp, conArea = area === 'todas';
    const areaTd = (t) => { const a = areasDe(t.responsable); return a.length ? a.map((x) => AREA_TXT[x]).join(' y ') : '—'; };
    return `
      <div class="print-head">
        <img src="assets/potenta-icono.svg" alt="" width="34" height="37">
        <div><div class="ph-name">POTENTA</div><div class="ph-sub">Reporte de tareas</div></div>
        <div class="ph-meta">Generado el ${esc(ahora.toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }))} ${esc(ahora.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }))}<br>por ${esc(yo())}</div>
      </div>
      <p class="print-filtros"><b>Área:</b> ${AREA_TXT[area]} · <b>Responsable:</b> ${esc(resp || 'Todos')} · <b>Periodo:</b> ${esc(perTxt)}</p>
      <div class="page-head"><h1>Tareas · ${AREA_TXT[area] === 'Todas' ? 'todas las áreas' : AREA_TXT[area]}${resp ? ` · ${esc(resp)}` : ''}</h1></div>
      <div class="kpis">
        <div class="kpi card"><div class="label">Cumplimiento</div><div class="value">${pct(k.cumpl)}</div><div class="sub">${kN ? badge(kN) : 'Sin actividades'}${k.n ? ` · avance general ${pct(k.prom)}` : ''}</div></div>
        <div class="kpi card"><div class="label">Cumplidas</div><div class="value">${k.c}</div><div class="sub">de ${k.n} actividades</div></div>
        <div class="kpi card"><div class="label">En proceso</div><div class="value">${k.p}</div><div class="sub">a tiempo</div></div>
        <div class="kpi card"><div class="label">Bajo</div><div class="value" style="${k.b ? 'color:var(--bad)' : ''}">${k.b}</div><div class="sub">pasó su día sin finalizarse</div></div>
      </div>
      ${conResp && porResp.length > 1 ? `<div class="card mk-porresp" style="margin-bottom:16px"><h2>Por responsable</h2><table class="mini">
        <thead><tr><th>Responsable</th><th class="num">Actividades</th><th class="num">Cumplidas</th><th class="num">En proceso</th><th class="num">Bajo</th><th>Cumplimiento</th><th></th></tr></thead>
        <tbody>${porResp.map((x) => { const nv = nivel(x); return `<tr><td>${esc(x.r)}</td><td class="num">${x.n}</td><td class="num">${x.c}</td><td class="num">${x.p}</td><td class="num">${x.b}</td><td>${x.cumpl == null ? '<span class="muted">aún a tiempo</span>' : `${barra(x.cumpl, nv)} ${pct(x.cumpl)}`}</td><td>${nv ? badge(nv) : ''}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
      <div class="card mk-det" style="margin-bottom:16px"><h2>Detalle de tareas sin finalizar <span class="muted" style="font-weight:400">· ${detalle.length}</span></h2>
        <p class="muted">Las del periodo que aún no se finalizan y las pendientes de semanas anteriores.</p>
        ${detalle.length ? `<table class="mini"><thead><tr><th>Día / cierre</th><th>Actividad</th>${conResp ? '<th>Responsable</th>' : ''}${conArea ? '<th>Área</th>' : ''}<th>Estado</th><th>Evaluación</th><th>Nota / motivo</th></tr></thead>
        <tbody>${detalle.map((t) => `<tr><td>${larga(t) ? `${esc(fmt(inicioDe(t)))} → ${esc(fmt(t.vence))}` : esc(fmt(t.vence))}</td><td>${larga(t) ? '<b>Tarea larga:</b> ' : ''}${esc(t.titulo)}</td>${conResp ? `<td>${esc(t.responsable || 'Sin asignar')}</td>` : ''}${conArea ? `<td>${areaTd(t)}</td>` : ''}<td>${PROG[progDe(t)][2]} ${PROG[progDe(t)][0]}</td><td>${badge(estadoDe(t))}</td><td>${esc(t.nota || '')}</td></tr>`).join('')}</tbody></table>` : '<p>Todas las actividades están finalizadas. ✔</p>'}
      </div>`;
  }

  // Impresión del navegador ("Guardar como PDF"), en tema claro, solo con el reporte y con nombre de archivo
  function imprimir(nombre) {
    const html = document.documentElement, tema = html.getAttribute('data-theme'), tit = document.title;
    html.setAttribute('data-theme', 'light'); document.body.classList.add('mk-imprimiendo');
    document.title = nombre.replace(/[\\/:*?"<>|]/g, '-');
    const fin = () => { if (tema == null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', tema);
      document.title = tit; document.body.classList.remove('mk-imprimiendo'); repHTML = ''; pintar(); window.removeEventListener('afterprint', fin); };
    window.addEventListener('afterprint', fin);
    setTimeout(() => window.print(), 50);
  }

  const conProgreso = (p) => ({ progreso: p, avance: PROG[p][1], estado: p === 'finalizada' ? 'hecho' : p === 'pendiente' ? 'pendiente' : 'progreso' });

  // Nueva actividad (desde el ＋ de un día) o edición; el día se elige entre los de esa semana
  function dlgTarea(t, todas, dia) {
    const x = t || { titulo: '', descripcion: '', responsable: f.resp || '', vence: dia };
    const ini = inicioDe(x), sem = lunes(ini), opts = Array.from({ length: 7 }, (_, i) => mas(sem, i)).filter((d, i) => i < 5 || d === ini);
    window.openDialog({
      title: t ? 'Editar actividad' : `Nueva actividad · ${SEMANA[(fecha(ini).getDay() + 6) % 7]} ${fecha(ini).getDate()} ${MESES[fecha(ini).getMonth()]}`,
      body: `<div class="form-grid">
        <div class="full"><label for="mk-t">Actividad</label><input id="mk-t" name="titulo" required maxlength="140" value="${esc(x.titulo)}"></div>
        <div class="full"><label for="mk-d">Descripción</label><textarea id="mk-d" name="descripcion" rows="2" maxlength="500">${esc(x.descripcion)}</textarea></div>
        <div><label for="mk-r">Responsable</label><input id="mk-r" name="responsable" list="mk-rl" required value="${esc(x.responsable)}" placeholder="Usuario de la app"><datalist id="mk-rl">${responsables(todas).map((r) => `<option value="${esc(r)}">`).join('')}</datalist></div>
        <div><label for="mk-tipo">Tipo</label><select id="mk-tipo" name="tipo"><option value="dia">Actividad del día</option><option value="larga" ${larga(x) ? 'selected' : ''}>Tarea larga (con fecha de cierre)</option></select></div>
        <div><label for="mk-v" id="mk-v-lbl">Día</label><select id="mk-v" name="vence">${opts.map((d) => `<option value="${d}" ${d === ini ? 'selected' : ''}>${SEMANA[(fecha(d).getDay() + 6) % 7]} ${fecha(d).getDate()} ${MESES[fecha(d).getMonth()]}</option>`).join('')}</select></div>
        <div id="mk-cierre-box"><label for="mk-c">Fecha de cierre</label><input id="mk-c" name="cierre" type="date" value="${larga(x) ? esc(x.vence) : ''}"></div>
        ${t ? '' : `<div class="full" id="mk-rep-box"><label for="mk-rep">Repetir</label><select id="mk-rep" name="repetir"><option value="0">Solo este día</option><option value="1">También la semana siguiente</option><option value="3">También las 3 semanas siguientes</option><option value="7">También las 7 semanas siguientes</option></select></div>`}
      </div>
      <p class="muted" style="font-size:.8rem;margin:8px 0 0" id="mk-tipo-ayuda"></p>
      <p class="muted" style="font-size:.8rem;margin:8px 0 0">Si el responsable es un usuario con rol Asesor, verá la actividad y marcará su avance. Si no tiene usuario, lo marca el administrador.</p>`,
      onOpen: (b) => {
        const tipo = $('#mk-tipo', b), ver = () => { const lg = tipo.value === 'larga';
          $('#mk-cierre-box', b).hidden = !lg; $('#mk-c', b).required = lg; $('#mk-c', b).min = mas($('#mk-v', b).value, 1);
          $('#mk-v-lbl', b).textContent = lg ? 'Inicia' : 'Día'; const rp = $('#mk-rep-box', b); if (rp) rp.hidden = lg;
          $('#mk-tipo-ayuda', b).textContent = lg ? 'Tarea larga: el responsable la marca como Iniciada y luego Finalizada. No cuenta como atrasada hasta la fecha de cierre (de lunes a viernes).' : 'Actividad del día: Iniciada → En proceso (con el motivo) o Finalizada. Si pasa el día sin finalizarse, queda en Bajo.'; };
        tipo.onchange = ver; $('#mk-v', b).onchange = ver; ver();
      },
      onSubmit: (fd) => {
        const titulo = fd.titulo.trim(), responsable = fd.responsable.trim(), lg = fd.tipo === 'larga';
        if (!titulo || !responsable || !fd.vence) return 'Completa la actividad y el responsable.';
        if (lg && !(fd.cierre > fd.vence)) return 'La fecha de cierre debe ser posterior al día de inicio.';
        if (lg && finde(fd.cierre)) return 'La fecha de cierre cae en sábado o domingo: elige un día de lunes a viernes.';
        const datos = { titulo, descripcion: fd.descripcion.trim(), responsable, tipo: lg ? 'larga' : 'dia', inicio: fd.vence, vence: lg ? fd.cierre : fd.vence, actualizado: new Date().toISOString() };
        if (t && lg && progDe(t) === 'proceso') Object.assign(datos, conProgreso('iniciada'));
        if (t) { guardar((xs) => xs.map((y) => (y.id === t.id ? { ...y, ...datos } : y)), `Marketing: edita "${titulo}"`, 'Actividad actualizada'); return; }
        const veces = lg ? 1 : 1 + (Number(fd.repetir) || 0), base = Date.now().toString(36);
        const nuevas = Array.from({ length: veces }, (_, i) => ({ id: `mk-${base}-${i}-${Math.random().toString(36).slice(2, 6)}`, area: 'marketing', creadoPor: yo(), creado: new Date().toISOString(),
          ...datos, ...(lg ? {} : { inicio: mas(fd.vence, 7 * i), vence: mas(fd.vence, 7 * i) }), ...conProgreso('pendiente') }));
        guardar((xs) => [...xs, ...nuevas], `Marketing: asigna "${titulo}" a ${responsable}`, veces > 1 ? `${veces} actividades asignadas a ${responsable}` : `Actividad asignada a ${responsable}`);
      },
    });
  }

  // El responsable marca el estado de su actividad
  function dlgEstado(t) {
    if (!t) return;
    const actual = progDe(t), ok = opcionesDe(t), adm = admin();
    const sel = ok.includes(actual) ? actual : ok[0];
    window.openDialog({
      title: t.titulo,
      ok: 'Guardar estado',
      body: `<p class="muted" style="margin-top:0">${larga(t) ? `Tarea larga: <b>${esc(fmt(inicioDe(t)))} → ${esc(fmt(t.vence))}</b>` : `Día: <b>${esc(fmt(t.vence))}</b>`} · Responsable: <b>${esc(t.responsable)}</b></p>
        <div class="mk-opciones">${estadosDe(t).map((p) => { const [n, v, ic] = PROG[p], si = ok.includes(p);
          return `<label class="mk-op ${p} ${si ? '' : 'no'}"><input type="radio" name="progreso" value="${p}" ${p === sel ? 'checked' : ''} ${si ? '' : 'disabled'}><span>${ic} ${n}</span><small class="muted">${v} %</small></label>`; }).join('')}</div>
        <p class="muted" style="font-size:.8rem;margin:8px 0 0">${adm ? 'Como administrador puedes poner cualquier estado, también regresar uno.' : 'El estado solo avanza: primero <b>Iniciada</b>, luego <b>En proceso</b> o <b>Finalizada</b>. <b>Al guardar En proceso o Finalizada ya no podrás cambiarla</b>; solo el administrador puede hacerlo.'}</p>
        <label for="mk-n" style="margin-top:10px;display:block" id="mk-n-lbl">Nota</label><input id="mk-n" name="nota" maxlength="200" value="${esc(t.nota || '')}" placeholder="Ej.: falta la aprobación del diseño">`,
      onOpen: (b) => { const lbl = $('#mk-n-lbl', b), upd = () => { const p = $('input[name=progreso]:checked', b)?.value;
          lbl.innerHTML = p === 'proceso' ? 'Motivo por el que queda en proceso y no se finaliza <b style="color:var(--bad)">*</b>' : 'Nota (opcional)'; };
        $$('input[name=progreso]', b).forEach((r) => { r.onchange = upd; }); upd(); },
      onSubmit: (fd) => {
        const p = fd.progreso;
        if (!p || !ok.includes(p)) return 'Elige un estado.';
        if (p === 'proceso' && !fd.nota.trim()) return 'Escribe el motivo por el que queda en proceso y no se finaliza.';
        const cambios = { ...conProgreso(p), nota: fd.nota.trim(), actualizado: new Date().toISOString(),
          cumplidoEl: p === 'finalizada' ? (t.cumplidoEl || hoy()) : '', ...(p !== 'pendiente' && !t.iniciadoEl ? { iniciadoEl: hoy() } : {}) };
        guardar((xs) => xs.map((y) => (y.id === t.id ? { ...y, ...cambios } : y)), `Marketing: "${t.titulo}" → ${PROG[p][0]}`, `Marcada como ${PROG[p][0].toLowerCase()}`);
      },
    });
  }

  // ---------- Visitas de campo (técnicos) ----------
  // Cada visita: cliente, dirección, contacto, tipo, técnico (responsable) y día. El técnico marca
  // Visita (cuando va) → Finalizado (con su informe y si se creó el negocio), o Reagendado (si el cliente
  // la reagenda: motivo y nueva fecha; se crea la visita en esa fecha). Solo avanza; corregir es del administrador.
  const VEST = { programada: ['Programada', '📅'], visita: ['Visita', '🚗'], reagendado: ['Reagendado', '↻'], finalizado: ['Finalizado', '✔'] };
  const VSIGUE = { programada: ['visita', 'reagendado'], visita: ['finalizado', 'reagendado'], reagendado: [], finalizado: [] };
  const TIPOS_V = ['Levantamiento de información', 'Presentación de catálogo', 'Seguimiento', 'Servicio técnico', 'Garantía'];
  const esTecnico = () => !A().esAsesor() || !!A().sesion()?.tecnico; // admin y lector ven las visitas; el asesor solo si es técnico
  const visitas = () => A().tareas().filter((t) => t.area === 'campo');
  const vEstDe = (t) => (VEST[t.visita] ? t.visita : 'programada');
  // Evaluación: cumplido (finalizada) · reagendada (no cuenta) · bajo (pasó su día sin finalizarse) · en proceso
  const vEvalDe = (t) => (vEstDe(t) === 'finalizado' ? 'cumplido' : vEstDe(t) === 'reagendado' ? 'reagendado' : t.vence < hoy() ? 'bajo' : 'proceso');
  const vBadge = (k) => (k === 'reagendado' ? '<span class="badge info">Reagendada</span>' : badge(k));
  const vOpciones = (t) => (admin() ? Object.keys(VEST) : VSIGUE[vEstDe(t)] || []);
  const vPuede = (t) => !guardando && (admin() || (A().tareasActivas() && A().puedeEditarTarea(t) && t.vence >= hoy() && vOpciones(t).length > 0));
  const vResumen = (ts) => {
    const n = ts.length, c = ts.filter((t) => vEvalDe(t) === 'cumplido').length, b = ts.filter((t) => vEvalDe(t) === 'bajo').length;
    const rea = ts.filter((t) => vEvalDe(t) === 'reagendado').length, neg = ts.filter((t) => vEvalDe(t) === 'cumplido' && t.negocio).length;
    return { n, c, b, rea, p: n - c - b - rea, neg, cumpl: c + b ? (c / (c + b)) * 100 : null };
  };
  const vNivel = (x) => (!x.n ? null : x.cumpl == null ? 'proceso' : x.cumpl >= 100 ? (x.p ? 'proceso' : 'cumplido') : x.cumpl >= 60 ? 'proceso' : 'bajo');
  const tecnicos = (ts) => [...new Set([...A().cuentas().filter((c) => c.tecnico).map((c) => c.usuario), ...ts.map((t) => t.responsable)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const modoChips = () => (esTecnico() ? `<div class="frow"><span class="flabel">Ver</span><div class="chips"><button class="chip ${f.modo === 'act' ? 'on' : ''}" data-modo="act">Actividades</button><button class="chip ${f.modo === 'campo' ? 'on' : ''}" data-modo="campo">🚗 Visitas de campo</button></div></div>` : '');
  const vKpis = (k, perTxt) => `<div class="kpis">
        <div class="kpi card"><div class="label">Cumplimiento ${perTxt}</div><div class="value">${pct(k.cumpl)}</div><div class="sub">${vNivel(k) ? badge(vNivel(k)) : 'Sin visitas'} · finalizadas de las que ya debían cerrarse</div></div>
        <div class="kpi card"><div class="label">Visitas finalizadas</div><div class="value">${k.c}</div><div class="sub">de ${k.n} programadas${k.p ? ` · ${k.p} a tiempo` : ''}</div></div>
        <div class="kpi card"><div class="label">Negocios creados</div><div class="value">${k.neg}</div><div class="sub">${k.c ? `${pct((k.neg / k.c) * 100)} de las visitas finalizadas` : 'aún sin visitas finalizadas'}</div></div>
        <div class="kpi card"><div class="label">Bajo / reagendadas</div><div class="value"><span style="${k.b ? 'color:var(--bad)' : ''}">${k.b}</span> <span class="muted" style="font-size:.6em">/ ${k.rea}</span></div><div class="sub">sin finalizar en su día / el cliente reagendó</div></div>
      </div>`;

  function pintarCampo() {
    const todas = visitas(), asesor = A().esAsesor(), adm = admin(), hoyS = hoy();
    const tecs = [...new Set(todas.map((t) => t.responsable).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    if (f.tec && !tecs.includes(f.tec)) f.tec = '';
    const deTec = todas.filter((t) => !f.tec || t.responsable === f.tec);
    const fin = mas(f.semana, 6), mesSem = f.semana.slice(0, 7);
    const enSemana = deTec.filter((t) => t.vence >= f.semana && t.vence <= fin);
    const periodo = f.periodo === 'semana' ? enSemana : f.periodo === 'mes' ? deTec.filter((t) => t.vence.startsWith(mesSem)) : deTec;
    const k = vResumen(periodo);
    const atrasadas = deTec.filter((t) => t.vence < f.semana && vEvalDe(t) === 'bajo').sort((a, b) => a.vence.localeCompare(b.vence));
    const porTec = [...new Set(periodo.map((t) => t.responsable || '(Sin asignar)'))].map((r) => ({ r, ...vResumen(periodo.filter((t) => (t.responsable || '(Sin asignar)') === r)) }))
      .sort((a, b) => (a.cumpl ?? 101) - (b.cumpl ?? 101) || a.r.localeCompare(b.r, 'es'));
    const l = fecha(f.semana), d7 = fecha(fin);
    const semTxt = `${l.getDate()} ${MESES[l.getMonth()]} – ${d7.getDate()} ${MESES[d7.getMonth()]} ${d7.getFullYear()}`;
    const perTxt = { semana: 'de la semana', mes: `de ${MESES_L[l.getMonth()]}`, todo: 'de todo el calendario' }[f.periodo];
    const chip = (attr, val, cur, label) => `<button class="chip ${cur ? 'on' : ''}" data-${attr}="${esc(val)}">${esc(label)}</button>`;
    const tarjeta = (t) => { const e = vEvalDe(t), s = vEstDe(t), mia = asesor && A().puedeEditarTarea(t);
      return `<div class="mk-act vc ${e === 'reagendado' ? '' : e}">
        <div class="mk-act-tit">${esc(t.cliente || t.titulo)}</div>
        <div class="mk-act-desc"><span class="badge">${esc(t.tipo || 'Visita')}</span></div>
        ${t.direccion ? `<div class="mk-act-desc">📍 ${esc(t.direccion)}</div>` : ''}
        ${t.contacto ? `<div class="muted mk-act-desc">☎ ${esc(t.contacto)}</div>` : ''}
        ${t.descripcion ? `<div class="muted mk-act-desc">${esc(t.descripcion)}</div>` : ''}
        ${asesor ? '' : `<div class="mk-act-resp">👷 ${esc(t.responsable || 'Sin asignar')}</div>`}
        ${t.reagendadaDe ? `<div class="muted mk-act-desc">↻ Reagendada desde el ${esc(fmt(t.reagendadaDesdeEl))}</div>` : ''}
        <div class="mk-act-est"><span class="mk-prog vc-${s}">${VEST[s][1]} ${VEST[s][0]}</span> ${vBadge(e)}</div>
        ${s === 'finalizado' ? `<div class="mk-act-desc">${t.negocio ? '💼 <b>Negocio creado</b>' : '<span class="muted">Sin negocio creado</span>'}</div>` : ''}
        ${s === 'reagendado' && t.reagendaPara ? `<div class="mk-act-desc">↻ Para el <b>${esc(fmt(t.reagendaPara))}</b></div>` : ''}
        ${t.informe ? `<div class="mk-act-desc">📝 ${esc(t.informe)}</div>` : ''}
        ${t.nota ? `<div class="mk-act-desc">💬 ${esc(t.nota)}</div>` : ''}
        <div class="mk-act-acc">${vPuede(t) ? `<button class="small" data-vmarcar="${esc(t.id)}">${asesor ? 'Actualizar' : 'Estado'}</button>` : mia && !guardando ? `<span class="muted" style="font-size:.75rem" title="Solo el administrador puede cambiarla">🔒 ${s === 'finalizado' || s === 'reagendado' ? VEST[s][0] : 'Día cerrado'}</span>` : ''}${adm && !guardando ? ` <button class="small" data-veditar="${esc(t.id)}" title="Editar">✎</button> <button class="small danger" data-vborrar="${esc(t.id)}" title="Eliminar">🗑</button>` : ''}</div>
      </div>`; };
    const dias = Array.from({ length: 7 }, (_, i) => mas(f.semana, i)).filter((d, i) => i < 5 || enSemana.some((t) => t.vence === d));
    raiz.innerHTML = `
      <div class="page-head"><h1>${asesor ? 'Mis visitas de campo' : 'Visitas de campo · calendario semanal'}</h1>
        <span class="head-actions">${guardando ? '<span class="muted">Guardando…</span> ' : ''}${adm ? '<button class="small-btn" id="mk-pdf" title="Reporte para imprimir o guardar en PDF">🖨 Reporte PDF</button>' : ''}</span></div>
      ${!A().tareasActivas() && !adm ? '<div class="card" style="margin-bottom:16px"><p class="muted" style="margin:0">El administrador aún no activó las tareas compartidas.</p></div>' : ''}
      <div class="card filtros">
        ${modoChips()}
        <div class="frow"><span class="flabel">Semana</span><div class="chips">
          <button class="chip" data-nav="-7" title="Semana anterior">◀</button>
          <button class="chip ${f.semana === lunes(hoyS) ? 'on' : ''}" data-nav="0">Esta semana</button>
          <button class="chip" data-nav="7" title="Semana siguiente">▶</button>
          <span class="mk-semtxt"><b>${semTxt}</b></span></div></div>
        <div class="frow"><span class="flabel">Resumen</span><div class="chips">${chip('per', 'semana', f.periodo === 'semana', 'Semana')}${chip('per', 'mes', f.periodo === 'mes', 'Mes')}${chip('per', 'todo', f.periodo === 'todo', 'Todo')}</div></div>
        ${asesor ? '' : `<div class="frow"><span class="flabel">Técnico</span><select id="vc-tec" style="max-width:320px"><option value="">Todos</option>${tecs.map((r) => `<option ${f.tec === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>`}
        <p class="muted" style="margin:4px 0 0;font-size:.8rem">${adm ? 'Toca <b>＋</b> en un día para programar una visita a un técnico. ' : ''}El técnico marca <b>Visita</b> cuando va donde el cliente y luego <b>Finalizado</b> con su informe y si se creó el negocio; si el cliente la reagenda marca <b>Reagendado</b> con el motivo y la nueva fecha (la visita se pasa a ese día). Solo avanza y solo el día de la visita${adm ? '; corregir es tuyo' : ''}. <b>Cumplimiento:</b> visitas finalizadas de las que ya debían cerrarse (las reagendadas no cuentan).</p>
      </div>
      ${vKpis(k, perTxt)}
      <div class="card" style="margin-bottom:16px">
        <h2>Semana del ${semTxt}</h2>
        ${!cargadoUna && A().tareasActivas() ? '<p class="muted">Cargando visitas…</p>' : `<div class="mk-cal" style="--mk-cols:${dias.length}">${dias.map((d) => { const ts = enSemana.filter((t) => t.vence === d).sort((a, b) => (a.responsable || '').localeCompare(b.responsable || '', 'es') || (a.cliente || '').localeCompare(b.cliente || '', 'es'));
          return `<div class="mk-dia ${d === hoyS ? 'hoy' : ''} ${d < hoyS ? 'pasado' : ''}">
            <div class="mk-dia-head"><span><b>${SEMANA[(fecha(d).getDay() + 6) % 7]}</b> <span class="muted">${fecha(d).getDate()} ${MESES[fecha(d).getMonth()]}</span>${d === hoyS ? ' <span class="badge info">Hoy</span>' : ''}</span>${adm && !guardando ? `<button class="small mk-mas" data-vnueva="${d}" title="Programar visita">＋</button>` : ''}</div>
            ${ts.map(tarjeta).join('') || '<div class="muted mk-vacio">—</div>'}
          </div>`; }).join('')}</div>`}
      </div>
      ${asesor || porTec.length < 2 ? '' : `<div class="card" style="margin-bottom:16px"><h2>Por técnico <span class="muted" style="font-weight:400;font-size:.85rem">· ${perTxt}</span></h2><div style="overflow-x:auto"><table class="mini">
        <thead><tr><th class="nosort">Técnico</th><th class="nosort num">Visitas</th><th class="nosort num">Finalizadas</th><th class="nosort num">Negocios</th><th class="nosort num">Reagendadas</th><th class="nosort num">Bajo</th><th class="nosort" style="min-width:160px">Cumplimiento</th><th class="nosort"></th></tr></thead>
        <tbody>${porTec.map((x) => { const nv = vNivel(x); return `<tr><td><a href="#marketing" data-ftec="${esc(x.r)}">${esc(x.r)}</a></td><td class="num">${x.n}</td><td class="num">${x.c}</td><td class="num">${x.neg}</td><td class="num">${x.rea}</td><td class="num">${x.b}</td><td>${x.cumpl == null ? '<span class="muted">aún a tiempo</span>' : `${barra(x.cumpl, nv)} <span class="muted">${pct(x.cumpl)}</span>`}</td><td>${nv ? badge(nv) : ''}</td></tr>`; }).join('')}</tbody>
      </table></div></div>`}
      ${atrasadas.length ? `<div class="card" style="margin-bottom:16px"><h2>Visitas pendientes de semanas anteriores</h2><p class="muted" style="margin-top:0;font-size:.85rem">Su día ya pasó y no se finalizaron.</p>
        <div class="mk-lista">${atrasadas.map((t) => `<div class="mk-fila"><span class="mk-fila-f"><b>${esc(fmt(t.vence))}</b></span>${tarjeta(t)}</div>`).join('')}</div></div>` : ''}
      ${repHTML ? `<div id="mk-rep" class="mk-print">${repHTML}</div>` : ''}`;

    $$('[data-modo]', raiz).forEach((b) => b.onclick = () => { f.modo = b.dataset.modo; pintar(); });
    $$('[data-nav]', raiz).forEach((b) => b.onclick = () => { const n = Number(b.dataset.nav); f.semana = n ? mas(f.semana, n) : lunes(hoy()); pintar(); });
    $$('[data-per]', raiz).forEach((b) => b.onclick = () => { f.periodo = b.dataset.per; pintar(); });
    $$('[data-ftec]', raiz).forEach((a) => a.onclick = (e) => { e.preventDefault(); f.tec = a.dataset.ftec === '(Sin asignar)' ? '' : a.dataset.ftec; pintar(); });
    const st = $('#vc-tec', raiz); if (st) st.onchange = () => { f.tec = st.value; pintar(); };
    const bp = $('#mk-pdf', raiz); if (bp) bp.onclick = dlgReporte;
    const porId = (id) => todas.find((t) => t.id === id);
    $$('[data-vnueva]', raiz).forEach((b) => b.onclick = () => dlgVisita(null, todas, b.dataset.vnueva));
    $$('[data-veditar]', raiz).forEach((b) => b.onclick = () => dlgVisita(porId(b.dataset.veditar), todas));
    $$('[data-vmarcar]', raiz).forEach((b) => b.onclick = () => dlgEstadoVisita(porId(b.dataset.vmarcar)));
    $$('[data-vborrar]', raiz).forEach((b) => b.onclick = () => { const t = porId(b.dataset.vborrar);
      if (t && confirm(`¿Eliminar la visita a "${t.cliente}"? No se puede deshacer.`)) guardar((xs) => xs.filter((x) => x.id !== t.id), `Visitas: elimina "${t.cliente}"`, 'Visita eliminada'); });
  }

  // Programar o editar una visita (administrador)
  function dlgVisita(t, todas, dia) {
    const x = t || { cliente: '', direccion: '', contacto: '', tipo: TIPOS_V[0], descripcion: '', responsable: f.tec || '', vence: dia };
    const sem = lunes(x.vence), opts = Array.from({ length: 7 }, (_, i) => mas(sem, i)).filter((d, i) => i < 5 || d === x.vence);
    window.openDialog({
      title: t ? 'Editar visita' : `Nueva visita · ${SEMANA[(fecha(x.vence).getDay() + 6) % 7]} ${fecha(x.vence).getDate()} ${MESES[fecha(x.vence).getMonth()]}`,
      body: `<div class="form-grid">
        <div class="full"><label for="vc-c">Cliente</label><input id="vc-c" name="cliente" required maxlength="140" value="${esc(x.cliente)}"></div>
        <div class="full"><label for="vc-d">Dirección / ciudad</label><input id="vc-d" name="direccion" required maxlength="200" value="${esc(x.direccion)}"></div>
        <div><label for="vc-ct">Contacto / teléfono <span class="muted">(opcional)</span></label><input id="vc-ct" name="contacto" maxlength="120" value="${esc(x.contacto)}"></div>
        <div><label for="vc-t">Tipo de visita</label><select id="vc-t" name="tipo">${[...TIPOS_V, ...(x.tipo && !TIPOS_V.includes(x.tipo) ? [x.tipo] : [])].map((v) => `<option ${v === x.tipo ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div><label for="vc-r">Técnico</label><input id="vc-r" name="responsable" list="vc-rl" required value="${esc(x.responsable)}" placeholder="Usuario de la app"><datalist id="vc-rl">${tecnicos(todas).map((r) => `<option value="${esc(r)}">`).join('')}</datalist></div>
        <div><label for="vc-v">Día</label><select id="vc-v" name="vence">${opts.map((d) => `<option value="${d}" ${d === x.vence ? 'selected' : ''}>${SEMANA[(fecha(d).getDay() + 6) % 7]} ${fecha(d).getDate()} ${MESES[fecha(d).getMonth()]}</option>`).join('')}</select></div>
        <div class="full"><label for="vc-de">Detalle <span class="muted">(opcional)</span></label><textarea id="vc-de" name="descripcion" rows="2" maxlength="500">${esc(x.descripcion)}</textarea></div>
      </div>
      <p class="muted" style="font-size:.8rem;margin:8px 0 0">Los técnicos se marcan en Usuarios → "Técnico de campo". El técnico verá la visita en su calendario y marcará Visita, Finalizado o Reagendado.</p>`,
      onSubmit: (fd) => {
        const cliente = fd.cliente.trim(), responsable = fd.responsable.trim();
        if (!cliente || !fd.direccion.trim() || !responsable) return 'Completa el cliente, la dirección y el técnico.';
        const datos = { cliente, titulo: `Visita: ${cliente}`, direccion: fd.direccion.trim(), contacto: fd.contacto.trim(), tipo: fd.tipo, descripcion: fd.descripcion.trim(), responsable, vence: fd.vence, actualizado: new Date().toISOString() };
        if (t) { guardar((xs) => xs.map((y) => (y.id === t.id ? { ...y, ...datos } : y)), `Visitas: edita "${cliente}"`, 'Visita actualizada'); return; }
        const nueva = { id: `vc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, area: 'campo', creadoPor: yo(), creado: new Date().toISOString(), visita: 'programada', ...datos };
        guardar((xs) => [...xs, nueva], `Visitas: programa "${cliente}" a ${responsable}`, `Visita programada a ${responsable}`);
      },
    });
  }

  // El técnico marca el estado de la visita
  function dlgEstadoVisita(t) {
    if (!t) return;
    const actual = vEstDe(t), ok = vOpciones(t), adm = admin();
    const sel = ok.includes(actual) ? actual : ok[0];
    window.openDialog({
      title: `Visita: ${t.cliente}`,
      ok: 'Guardar estado',
      body: `<p class="muted" style="margin-top:0">${esc(t.tipo || 'Visita')} · <b>${esc(fmt(t.vence))}</b> · ${esc(t.direccion || '')} · Técnico: <b>${esc(t.responsable)}</b></p>
        <div class="mk-opciones">${Object.keys(VEST).filter((p) => adm || p !== 'programada').map((p) => { const si = ok.includes(p);
          return `<label class="mk-op ${si ? '' : 'no'}"><input type="radio" name="visita" value="${p}" ${p === sel ? 'checked' : ''} ${si ? '' : 'disabled'}><span>${VEST[p][1]} ${VEST[p][0]}</span></label>`; }).join('')}</div>
        <p class="muted" style="font-size:.8rem;margin:8px 0 0">${adm ? 'Como administrador puedes poner cualquier estado, también regresar uno.' : 'Primero marca <b>Visita</b> cuando llegues donde el cliente y luego <b>Finalizado</b>. <b>Reagendado</b> solo si el cliente la reagenda. Una vez guardado Finalizado o Reagendado ya no podrás cambiarla.'}</p>
        <div id="vc-fin" hidden>
          <label for="vc-inf" style="margin-top:10px;display:block">Informe del técnico <b style="color:var(--bad)">*</b></label><textarea id="vc-inf" name="informe" rows="3" maxlength="1000" placeholder="Qué se hizo, hallazgos, si requiere otra visita…">${esc(t.informe || '')}</textarea>
          <label class="mk-check" style="margin-top:8px"><input type="checkbox" name="negocio" ${t.negocio ? 'checked' : ''}> 💼 Se creó el negocio</label>
        </div>
        <div id="vc-rea" hidden>
          <label for="vc-mot" style="margin-top:10px;display:block">Motivo por el que el cliente la reagenda <b style="color:var(--bad)">*</b></label><input id="vc-mot" name="motivo" maxlength="200" value="${esc(t.motivo || '')}">
          <label for="vc-nf" style="margin-top:8px;display:block">Nueva fecha <b style="color:var(--bad)">*</b></label><input id="vc-nf" name="nueva" type="date" min="${hoy()}" value="${esc(t.reagendaPara || '')}">
        </div>
        <div id="vc-nota"><label for="vc-n" style="margin-top:10px;display:block">Nota <span class="muted">(opcional)</span></label><input id="vc-n" name="nota" maxlength="200" value="${esc(t.nota || '')}"></div>`,
      onOpen: (b) => { const upd = () => { const p = $('input[name=visita]:checked', b)?.value;
          $('#vc-fin', b).hidden = p !== 'finalizado'; $('#vc-rea', b).hidden = p !== 'reagendado'; $('#vc-nota', b).hidden = p === 'finalizado' || p === 'reagendado'; };
        $$('input[name=visita]', b).forEach((r) => { r.onchange = upd; }); upd(); },
      onSubmit: (fd) => {
        const p = fd.visita;
        if (!p || !ok.includes(p)) return 'Elige un estado.';
        const ahora = new Date().toISOString(), cambios = { visita: p, actualizado: ahora };
        let nueva = null;
        if (p === 'finalizado') {
          if (!fd.informe.trim()) return 'Escribe el informe de la visita.';
          Object.assign(cambios, { informe: fd.informe.trim(), negocio: !!fd.negocio, finalizadoEl: t.finalizadoEl || hoy() });
        } else if (p === 'reagendado') {
          if (!fd.motivo.trim()) return 'Escribe el motivo por el que el cliente la reagenda.';
          if (!fd.nueva || fd.nueva < hoy() || fd.nueva === t.vence) return 'Elige la nueva fecha de la visita (de hoy en adelante y distinta a la actual).';
          if (finde(fd.nueva)) return 'La nueva fecha cae en sábado o domingo: elige un día de lunes a viernes.';
          Object.assign(cambios, { motivo: fd.motivo.trim(), reagendaPara: fd.nueva, nota: `Reagendada: ${fd.motivo.trim()}` });
          nueva = { ...t, id: `vc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, vence: fd.nueva, visita: 'programada', reagendadaDe: t.id, reagendadaDesdeEl: t.vence,
            informe: '', negocio: false, motivo: '', reagendaPara: '', nota: '', finalizadoEl: '', visitaEl: '', creadoPor: yo(), creado: ahora, actualizado: ahora };
          delete nueva._f;
        } else {
          Object.assign(cambios, { nota: (fd.nota || '').trim(), ...(p === 'visita' && !t.visitaEl ? { visitaEl: hoy() } : {}) });
        }
        guardar((xs) => [...xs.map((y) => (y.id === t.id ? { ...y, ...cambios } : y)), ...(nueva ? [nueva] : [])], `Visitas: "${t.cliente}" → ${VEST[p][0]}`,
          nueva ? `Visita reagendada para el ${fmt(nueva.vence)}` : `Visita marcada: ${VEST[p][0].toLowerCase()}`);
      },
    });
  }

  // Reporte PDF de visitas: indicadores, por técnico y el detalle de cada visita del periodo
  function reporteCampo(tec, per) {
    const ini = per === 'semana' ? f.semana : per === 'mes' ? `${f.semana.slice(0, 7)}-01` : '';
    const fin = per === 'semana' ? mas(f.semana, 6) : per === 'mes' ? `${f.semana.slice(0, 7)}-31` : '9999-12-31';
    const ts = visitas().filter((t) => !tec || t.responsable === tec);
    const delPer = ts.filter((t) => t.vence >= ini && t.vence <= fin);
    const detalle = [...delPer, ...ts.filter((t) => t.vence < ini && vEvalDe(t) === 'bajo')]
      .sort((a, b) => a.vence.localeCompare(b.vence) || (a.responsable || '').localeCompare(b.responsable || '', 'es'));
    if (!detalle.length) return '';
    const k = vResumen(delPer), l = fecha(f.semana), d7 = fecha(mas(f.semana, 6));
    const perTxt = { semana: `Semana del ${l.getDate()} ${MESES[l.getMonth()]} – ${d7.getDate()} ${MESES[d7.getMonth()]} ${d7.getFullYear()}`, mes: `${MESES_L[l.getMonth()]} ${l.getFullYear()}`, todo: 'Todo el calendario' }[per];
    const porTec = [...new Set(delPer.map((t) => t.responsable || '(Sin asignar)'))].map((r) => ({ r, ...vResumen(delPer.filter((t) => (t.responsable || '(Sin asignar)') === r)) }))
      .sort((a, b) => (a.cumpl ?? 101) - (b.cumpl ?? 101) || a.r.localeCompare(b.r, 'es'));
    const ahora = new Date();
    return `
      <div class="print-head">
        <img src="assets/potenta-icono.svg" alt="" width="34" height="37">
        <div><div class="ph-name">POTENTA</div><div class="ph-sub">Reporte de visitas de campo</div></div>
        <div class="ph-meta">Generado el ${esc(ahora.toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }))} ${esc(ahora.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }))}<br>por ${esc(yo())}</div>
      </div>
      <p class="print-filtros"><b>Técnico:</b> ${esc(tec || 'Todos')} · <b>Periodo:</b> ${esc(perTxt)}</p>
      <div class="page-head"><h1>Visitas de campo${tec ? ` · ${esc(tec)}` : ''}</h1></div>
      ${vKpis(k, '')}
      ${!tec && porTec.length > 1 ? `<div class="card mk-porresp" style="margin-bottom:16px"><h2>Por técnico</h2><table class="mini">
        <thead><tr><th>Técnico</th><th class="num">Visitas</th><th class="num">Finalizadas</th><th class="num">Negocios</th><th class="num">Reagendadas</th><th class="num">Bajo</th><th>Cumplimiento</th><th></th></tr></thead>
        <tbody>${porTec.map((x) => { const nv = vNivel(x); return `<tr><td>${esc(x.r)}</td><td class="num">${x.n}</td><td class="num">${x.c}</td><td class="num">${x.neg}</td><td class="num">${x.rea}</td><td class="num">${x.b}</td><td>${x.cumpl == null ? '<span class="muted">aún a tiempo</span>' : `${barra(x.cumpl, nv)} ${pct(x.cumpl)}`}</td><td>${nv ? badge(nv) : ''}</td></tr>`; }).join('')}</tbody></table></div>` : ''}
      <div class="card mk-det" style="margin-bottom:16px"><h2>Detalle de visitas <span class="muted" style="font-weight:400">· ${detalle.length}</span></h2>
        <p class="muted">Todas las visitas del periodo y las pendientes de semanas anteriores.</p>
        <table class="mini"><thead><tr><th>Día</th>${tec ? '' : '<th>Técnico</th>'}<th>Cliente</th><th>Tipo</th><th>Estado</th><th>Evaluación</th><th>Negocio</th><th>Informe / motivo</th></tr></thead>
        <tbody>${detalle.map((t) => { const s = vEstDe(t); return `<tr><td>${esc(fmt(t.vence))}</td>${tec ? '' : `<td>${esc(t.responsable || 'Sin asignar')}</td>`}<td>${esc(t.cliente || t.titulo)}${t.direccion ? `<br><span class="muted">${esc(t.direccion)}</span>` : ''}</td><td>${esc(t.tipo || '')}</td><td>${VEST[s][1]} ${VEST[s][0]}${s === 'reagendado' && t.reagendaPara ? ` al ${esc(fmt(t.reagendaPara))}` : ''}</td><td>${vBadge(vEvalDe(t))}</td><td>${s === 'finalizado' ? (t.negocio ? '💼 Sí' : 'No') : '—'}</td><td>${esc(t.informe || t.motivo || t.nota || '')}</td></tr>`; }).join('')}</tbody></table>
      </div>`;
  }

  window.renderMarketing = (root) => { raiz = root; pintar(); cargar(!cargadoUna); };
  window.refrescarMarketing = () => cargar(false);
})();
