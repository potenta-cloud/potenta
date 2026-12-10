/* Potenta · Marketing: calendario semanal de actividades.
 * El administrador elige el día de la semana y le asigna la actividad a un responsable; el responsable marca si la
 * inició, si está en proceso o si la finalizó. Cada actividad se evalúa: cumplido (finalizada), en proceso (aún es su
 * día o no ha llegado) o bajo (pasó el día sin finalizarse). Una tarea larga va de un día de inicio a una fecha de cierre:
 * solo se marca iniciada y finalizada, y no cuenta como atrasada hasta que pase su cierre.
 * El responsable solo avanza el estado (iniciada → en proceso → finalizada) y solo en actividades de hoy en adelante;
 * regresar un estado o cambiar algo es del administrador.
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

  const admin = () => A().esAdmin();
  // Estados a los que puede pasar el responsable: solo hacia adelante y empezando por Iniciada.
  // El administrador puede elegir cualquiera (también regresar).
  const SIGUE = {
    dia: { pendiente: ['iniciada'], iniciada: ['iniciada', 'proceso', 'finalizada'], proceso: ['proceso', 'finalizada'], finalizada: [] },
    larga: { pendiente: ['iniciada'], iniciada: ['iniciada', 'finalizada'], proceso: ['finalizada'], finalizada: [] },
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
      const dc = dif(hoyS, t.vence);
      return `<div class="mk-act ${e} ${larga(t) ? 'larga' : ''}">
        <div class="mk-act-tit">${larga(t) ? '<span class="badge info">Tarea larga</span> ' : ''}${esc(t.titulo)}</div>
        ${larga(t) ? `<div class="mk-act-desc">📅 ${esc(fmt(inicioDe(t)))} → <b>${esc(fmt(t.vence))}</b>${e === 'cumplido' ? '' : dc > 0 ? ` · cierra en ${dc} d` : dc === 0 ? ' · cierra hoy' : ' · ya cerró'}</div>` : ''}
        ${larga(t) && p === 'pendiente' && inicioDe(t) < hoyS && e !== 'bajo' ? '<div class="mk-act-desc" style="color:var(--warn)">Aún no la marca como iniciada</div>' : ''}
        ${t.descripcion ? `<div class="muted mk-act-desc">${esc(t.descripcion)}</div>` : ''}
        ${asesor ? '' : `<div class="mk-act-resp">👤 ${esc(t.responsable || 'Sin asignar')}</div>`}
        <div class="mk-act-est"><span class="mk-prog ${p}">${PROG[p][2]} ${PROG[p][0]}</span> ${badge(e)}</div>
        ${e === 'cumplido' && t.cumplidoEl && t.cumplidoEl > t.vence ? '<div class="muted mk-act-desc">finalizada fuera de su día</div>' : ''}
        ${t.nota ? `<div class="mk-act-desc">📝 ${esc(t.nota)}</div>` : ''}
        <div class="mk-act-acc">${puedeMarcar(t) ? `<button class="small" data-marcar="${esc(t.id)}">${asesor ? 'Actualizar' : 'Estado'}</button>` : mia && !guardando ? `<span class="muted" style="font-size:.75rem" title="Solo el administrador puede cambiarla">🔒 ${p === 'finalizada' ? 'Finalizada' : 'Día cerrado'}</span>` : ''}${adm && !guardando ? ` <button class="small" data-editar="${esc(t.id)}" title="Editar">✎</button> <button class="small danger" data-borrar="${esc(t.id)}" title="Eliminar">🗑</button>` : ''}</div>
      </div>`; };

    const dias = Array.from({ length: 7 }, (_, i) => mas(f.semana, i));
    raiz.innerHTML = `
      <div class="page-head"><h1>${asesor ? 'Mis actividades de marketing' : 'Marketing · calendario semanal'}</h1>
        <span class="head-actions">${guardando ? '<span class="muted">Guardando…</span>' : ''}</span></div>
      ${!A().tareasActivas() && !adm ? '<div class="card" style="margin-bottom:16px"><p class="muted" style="margin:0">El administrador aún no activó las tareas compartidas.</p></div>' : ''}
      <div class="card filtros">
        <div class="frow"><span class="flabel">Semana</span><div class="chips">
          <button class="chip" data-nav="-7" title="Semana anterior">◀</button>
          <button class="chip ${f.semana === lunes(hoyS) ? 'on' : ''}" data-nav="0">Esta semana</button>
          <button class="chip" data-nav="7" title="Semana siguiente">▶</button>
          <span class="mk-semtxt"><b>${semTxt}</b></span></div></div>
        <div class="frow"><span class="flabel">Resumen</span><div class="chips">${chip('per', 'semana', f.periodo === 'semana', 'Semana')}${chip('per', 'mes', f.periodo === 'mes', 'Mes')}${chip('per', 'todo', f.periodo === 'todo', 'Todo')}</div></div>
        ${asesor ? '' : `<div class="frow"><span class="flabel">Responsable</span><select id="mk-resp" style="max-width:320px"><option value="">Todos</option>${resps.map((r) => `<option ${f.resp === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>`}
        <p class="muted" style="margin:4px 0 0;font-size:.8rem">${adm ? 'Toca <b>＋</b> en un día para asignarle una actividad del día o una <b>tarea larga</b> con fecha de cierre. ' : ''}El responsable primero marca <b>Iniciada</b> y luego avanza a <b>En proceso</b> (con el motivo) o <b>Finalizada</b>; no puede regresar ni cambiar días anteriores${adm ? ' (eso lo haces tú)' : ''}. Las tareas largas solo tienen Iniciada y Finalizada, y no cuentan como atrasadas hasta su cierre. Evaluación: <b>Cumplido</b> si se finalizó · <b>En proceso</b> mientras no pase su día · <b>Bajo</b> si pasó el día sin finalizarse. El <b>cumplimiento</b> promedia el avance (iniciada 25 %, en proceso 50 %, finalizada 100 %) de las actividades que ya debían estar listas.</p>
      </div>

      <div class="kpis">
        <div class="kpi card"><div class="label">Cumplimiento ${perTxt}</div><div class="value">${pct(k.cumpl)}</div><div class="sub">${kN ? badge(kN) : 'Sin actividades'}${k.n ? ` · avance general ${pct(k.prom)}` : ''}</div></div>
        <div class="kpi card"><div class="label">Cumplidas</div><div class="value">${k.c}</div><div class="sub">de ${k.n} actividades</div></div>
        <div class="kpi card"><div class="label">En proceso</div><div class="value">${k.p}</div><div class="sub">a tiempo</div></div>
        <div class="kpi card"><div class="label">Bajo</div><div class="value" style="${k.b ? 'color:var(--bad)' : ''}">${k.b}</div><div class="sub">pasó su día sin finalizarse</div></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <h2>Semana del ${semTxt}</h2>
        ${!cargadoUna && A().tareasActivas() ? '<p class="muted">Cargando actividades…</p>' : `${largasSem.length ? `<div class="mk-largas-tit"><b>Tareas largas</b> <span class="muted">· de su inicio a su cierre</span></div><div class="mk-largas">${largasSem.map((t) => {
            const a = Math.max(0, dif(f.semana, inicioDe(t))) + 1, z = Math.min(6, dif(f.semana, t.vence)) + 1;
            return `<div class="mk-larga" style="grid-column:${a} / ${z + 1}">${tarjeta(t)}</div>`; }).join('')}</div>` : ''}<div class="mk-cal">${dias.map((d, i) => { const ts = enSemana.filter((t) => !larga(t) && t.vence === d).sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));
          return `<div class="mk-dia ${d === hoyS ? 'hoy' : ''} ${d < hoyS ? 'pasado' : ''}">
            <div class="mk-dia-head"><span><b>${SEMANA[i]}</b> <span class="muted">${fecha(d).getDate()} ${MESES[fecha(d).getMonth()]}</span>${d === hoyS ? ' <span class="badge info">Hoy</span>' : ''}</span>${adm && !guardando ? `<button class="small mk-mas" data-nueva="${d}" title="Asignar actividad el ${SEMANA[i].toLowerCase()}">＋</button>` : ''}</div>
            ${ts.map(tarjeta).join('') || '<div class="muted mk-vacio">—</div>'}
          </div>`; }).join('')}</div>`}
      </div>

      ${atrasadas.length ? `<div class="card" style="margin-bottom:16px"><h2>Pendientes de semanas anteriores</h2><p class="muted" style="margin-top:0;font-size:.85rem">Actividades cuyo día ya pasó y no se finalizaron.</p>
        <div class="mk-lista">${atrasadas.map((t) => `<div class="mk-fila"><span class="mk-fila-f"><b>${esc(fmt(t.vence))}</b></span>${tarjeta(t)}</div>`).join('')}</div></div>` : ''}

      ${asesor || porResp.length < 2 ? '' : `<div class="card" style="margin-bottom:16px"><h2>Por responsable <span class="muted" style="font-weight:400;font-size:.85rem">· ${perTxt}</span></h2><div style="overflow-x:auto"><table class="mini">
        <thead><tr><th class="nosort">Responsable</th><th class="nosort num">Actividades</th><th class="nosort num">Cumplidas</th><th class="nosort num">En proceso</th><th class="nosort num">Bajo</th><th class="nosort" style="min-width:160px">Cumplimiento</th><th class="nosort"></th></tr></thead>
        <tbody>${porResp.map((x) => { const nv = nivel(x); return `<tr><td><a href="#marketing" data-fresp="${esc(x.r)}">${esc(x.r)}</a></td><td class="num">${x.n}</td><td class="num">${x.c}</td><td class="num">${x.p}</td><td class="num">${x.b}</td><td>${x.cumpl == null ? '<span class="muted">aún a tiempo</span>' : `${barra(x.cumpl, nv)} <span class="muted">${pct(x.cumpl)}</span>`}</td><td>${nv ? badge(nv) : ''}</td></tr>`; }).join('')}</tbody>
      </table></div></div>`}`;

    $$('[data-nav]', raiz).forEach((b) => b.onclick = () => { const n = Number(b.dataset.nav); f.semana = n ? mas(f.semana, n) : lunes(hoy()); pintar(); });
    $$('[data-per]', raiz).forEach((b) => b.onclick = () => { f.periodo = b.dataset.per; pintar(); });
    $$('[data-fresp]', raiz).forEach((a) => a.onclick = (e) => { e.preventDefault(); f.resp = a.dataset.fresp === '(Sin asignar)' ? '' : a.dataset.fresp; pintar(); });
    const sr = $('#mk-resp', raiz); if (sr) sr.onchange = () => { f.resp = sr.value; pintar(); };
    const porId = (id) => todas.find((t) => t.id === id);
    $$('[data-nueva]', raiz).forEach((b) => b.onclick = () => dlgTarea(null, todas, b.dataset.nueva));
    $$('[data-marcar]', raiz).forEach((b) => b.onclick = () => dlgEstado(porId(b.dataset.marcar)));
    $$('[data-editar]', raiz).forEach((b) => b.onclick = () => dlgTarea(porId(b.dataset.editar), todas));
    $$('[data-borrar]', raiz).forEach((b) => b.onclick = () => { const t = porId(b.dataset.borrar);
      if (t && confirm(`¿Eliminar la actividad "${t.titulo}"? No se puede deshacer.`)) guardar((xs) => xs.filter((x) => x.id !== t.id), `Marketing: elimina "${t.titulo}"`, 'Actividad eliminada'); });
  }

  const conProgreso = (p) => ({ progreso: p, avance: PROG[p][1], estado: p === 'finalizada' ? 'hecho' : p === 'pendiente' ? 'pendiente' : 'progreso' });

  // Nueva actividad (desde el ＋ de un día) o edición; el día se elige entre los de esa semana
  function dlgTarea(t, todas, dia) {
    const x = t || { titulo: '', descripcion: '', responsable: f.resp || '', vence: dia };
    const ini = inicioDe(x), sem = lunes(ini), opts = Array.from({ length: 7 }, (_, i) => mas(sem, i));
    window.openDialog({
      title: t ? 'Editar actividad' : `Nueva actividad · ${SEMANA[(fecha(ini).getDay() + 6) % 7]} ${fecha(ini).getDate()} ${MESES[fecha(ini).getMonth()]}`,
      body: `<div class="form-grid">
        <div class="full"><label for="mk-t">Actividad</label><input id="mk-t" name="titulo" required maxlength="140" value="${esc(x.titulo)}"></div>
        <div class="full"><label for="mk-d">Descripción</label><textarea id="mk-d" name="descripcion" rows="2" maxlength="500">${esc(x.descripcion)}</textarea></div>
        <div><label for="mk-r">Responsable</label><input id="mk-r" name="responsable" list="mk-rl" required value="${esc(x.responsable)}" placeholder="Usuario de la app"><datalist id="mk-rl">${responsables(todas).map((r) => `<option value="${esc(r)}">`).join('')}</datalist></div>
        <div><label for="mk-tipo">Tipo</label><select id="mk-tipo" name="tipo"><option value="dia">Actividad del día</option><option value="larga" ${larga(x) ? 'selected' : ''}>Tarea larga (con fecha de cierre)</option></select></div>
        <div><label for="mk-v" id="mk-v-lbl">Día</label><select id="mk-v" name="vence">${opts.map((d, i) => `<option value="${d}" ${d === ini ? 'selected' : ''}>${SEMANA[i]} ${fecha(d).getDate()} ${MESES[fecha(d).getMonth()]}</option>`).join('')}</select></div>
        <div id="mk-cierre-box"><label for="mk-c">Fecha de cierre</label><input id="mk-c" name="cierre" type="date" value="${larga(x) ? esc(x.vence) : ''}"></div>
        ${t ? '' : `<div class="full" id="mk-rep-box"><label for="mk-rep">Repetir</label><select id="mk-rep" name="repetir"><option value="0">Solo este día</option><option value="1">También la semana siguiente</option><option value="3">También las 3 semanas siguientes</option><option value="7">También las 7 semanas siguientes</option></select></div>`}
      </div>
      <p class="muted" style="font-size:.8rem;margin:8px 0 0" id="mk-tipo-ayuda"></p>
      <p class="muted" style="font-size:.8rem;margin:8px 0 0">Si el responsable es un usuario con rol Asesor, verá la actividad y marcará su avance. Si no tiene usuario, lo marca el administrador.</p>`,
      onOpen: (b) => {
        const tipo = $('#mk-tipo', b), ver = () => { const lg = tipo.value === 'larga';
          $('#mk-cierre-box', b).hidden = !lg; $('#mk-c', b).required = lg; $('#mk-c', b).min = mas($('#mk-v', b).value, 1);
          $('#mk-v-lbl', b).textContent = lg ? 'Inicia' : 'Día'; const rp = $('#mk-rep-box', b); if (rp) rp.hidden = lg;
          $('#mk-tipo-ayuda', b).textContent = lg ? 'Tarea larga: el responsable la marca como Iniciada y luego Finalizada. No cuenta como atrasada hasta la fecha de cierre.' : 'Actividad del día: Iniciada → En proceso (con el motivo) → Finalizada. Si pasa el día sin finalizarse, queda en Bajo.'; };
        tipo.onchange = ver; $('#mk-v', b).onchange = ver; ver();
      },
      onSubmit: (fd) => {
        const titulo = fd.titulo.trim(), responsable = fd.responsable.trim(), lg = fd.tipo === 'larga';
        if (!titulo || !responsable || !fd.vence) return 'Completa la actividad y el responsable.';
        if (lg && !(fd.cierre > fd.vence)) return 'La fecha de cierre debe ser posterior al día de inicio.';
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
        <p class="muted" style="font-size:.8rem;margin:8px 0 0">${adm ? 'Como administrador puedes poner cualquier estado, también regresar uno.' : 'El estado solo avanza: primero <b>Iniciada</b>, luego <b>En proceso</b> o <b>Finalizada</b>. Para regresarlo, pídeselo al administrador.'}</p>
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
