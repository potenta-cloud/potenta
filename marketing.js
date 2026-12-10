/* Potenta · Tareas (Marketing / actividades): calendario semanal de lunes a viernes.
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

  const f = { resp: '', semana: null, periodo: 'semana' };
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
    const l = fecha(f.semana), d7 = fecha(mas(f.semana, 6));
    const semTxt = `${l.getDate()} ${MESES[l.getMonth()]} – ${d7.getDate()} ${MESES[d7.getMonth()]} ${d7.getFullYear()}`;
    window.openDialog({
      title: 'Reporte PDF de tareas',
      ok: 'Generar PDF',
      body: `<div class="form-grid">
        <div><label for="rp-area">Área</label><select id="rp-area" name="area">${Object.entries(AREA_TXT).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
        <div><label for="rp-resp">Responsable</label><select id="rp-resp" name="resp"></select></div>
        <div class="full"><label for="rp-per">Periodo</label><select id="rp-per" name="per">
          <option value="semana" ${f.periodo === 'semana' ? 'selected' : ''}>Semana del ${semTxt}</option>
          <option value="mes" ${f.periodo === 'mes' ? 'selected' : ''}>Mes de ${MESES_L[l.getMonth()]} ${l.getFullYear()}</option>
          <option value="todo" ${f.periodo === 'todo' ? 'selected' : ''}>Todo el cronograma</option></select></div>
      </div>
      <p class="muted" style="font-size:.8rem;margin:8px 0 0">El área sale del usuario del responsable (Usuarios → Área que ve). Incluye los indicadores y el detalle de las tareas sin finalizar, también las de semanas anteriores.</p>`,
      onOpen: (b) => { const ar = $('#rp-area', b), rs = $('#rp-resp', b);
        const llenar = () => { const prev = rs.value || f.resp;
          const lista = resps.filter((r) => ar.value === 'todas' || areasDe(r).includes(ar.value));
          rs.innerHTML = `<option value="">Todos</option>${lista.map((r) => `<option ${r === prev ? 'selected' : ''}>${esc(r)}</option>`).join('')}`; };
        ar.onchange = llenar; llenar(); },
      onSubmit: (fd) => {
        const html = reporte(tareasMk(), fd.area, fd.resp, fd.per);
        if (!html) return 'No hay actividades para esa área, responsable y periodo.';
        repHTML = html; pintar();
        const perN = { semana: `semana ${semTxt}`, mes: `${MESES_L[l.getMonth()]} ${l.getFullYear()}`, todo: 'todo' }[fd.per];
        setTimeout(() => imprimir(`Reporte de tareas - ${AREA_TXT[fd.area]}${fd.resp ? ` - ${fd.resp}` : ''} - ${perN}`), 100);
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

  window.renderMarketing = (root) => { raiz = root; pintar(); cargar(!cargadoUna); };
  window.refrescarMarketing = () => cargar(false);
})();
