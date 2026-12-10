/* Potenta · Marketing: cronograma de tareas con fecha límite y avance (bajo / en proceso / cumplido).
 * Las tareas se guardan cifradas en el repositorio de tareas (ver auth.js → guardarTareas), con area 'marketing'.
 * El administrador crea, edita y elimina; el responsable (si es asesor) actualiza el avance de las suyas; el lector solo ve. */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const A = () => window.PotentaAuth;
  const aviso = (m) => (window.toast ? window.toast(m) : alert(m));

  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const ESTADOS = { bajo: ['Bajo', 'bad'], proceso: ['En proceso', 'warn'], cumplido: ['Cumplido', 'ok'] };
  const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const fecha = (s) => new Date(`${s}T12:00`);
  const fmt = (s) => { if (!s) return '—'; const d = fecha(s); return `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()].toLowerCase()}`; };
  const avance = (t) => Math.max(0, Math.min(100, Number(t.avance) || 0));
  // Cumplido: avance 100 %. Bajo: pasó la fecha límite sin cumplirse. En proceso: aún está a tiempo.
  const estadoDe = (t) => (avance(t) >= 100 ? 'cumplido' : t.vence && t.vence < hoy() ? 'bajo' : 'proceso');
  // Cumplimiento de un grupo: promedio del avance de las tareas que ya debían estar listas (cumplidas o vencidas).
  // Cumplido: todo listo · en proceso: 60 % o más, o al día con tareas aún a tiempo · bajo: menos de 60 %.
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
  // Lunes de la semana de una fecha
  const lunes = (s) => { const d = fecha(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const f = { resp: '', estado: '', mes: 'todos' };
  let guardando = false, cargadoUna = false, cargando = false;
  let raiz = null;

  const puedeAdmin = () => A().esAdmin();
  const puedeAvance = (t) => !guardando && (A().tareasActivas() ? A().puedeEditarTarea(t) : puedeAdmin());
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

  // Responsables: los usuarios de la app más los ya usados en el cronograma
  const responsables = (ts) => [...new Set([...A().cuentas().map((c) => c.usuario), ...ts.map((t) => t.responsable)].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

  function pintar() {
    if (!raiz || location.hash.slice(1) !== 'marketing') return;
    const todas = A().tareas().filter((t) => t.area === 'marketing');
    const asesor = A().esAsesor(), admin = puedeAdmin();
    const meses = [...new Set(todas.map((t) => (t.vence || '').slice(0, 7)).filter(Boolean))].sort();
    if (f.mes !== 'todos' && !meses.includes(f.mes)) f.mes = 'todos';
    const resps = [...new Set(todas.map((t) => t.responsable).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    if (f.resp && !resps.includes(f.resp)) f.resp = '';
    const enMes = todas.filter((t) => f.mes === 'todos' || (t.vence || '').startsWith(f.mes));
    const base = enMes.filter((t) => !f.resp || t.responsable === f.resp);
    const vis = base.filter((t) => !f.estado || estadoDe(t) === f.estado).sort((a, b) => (a.vence || '9999').localeCompare(b.vence || '9999') || a.titulo.localeCompare(b.titulo, 'es'));
    const k = resumen(base);
    // Semanas del cronograma
    const semanas = new Map();
    vis.forEach((t) => { const key = t.vence ? iso(lunes(t.vence)) : 'sin'; if (!semanas.has(key)) semanas.set(key, []); semanas.get(key).push(t); });
    const semLabel = (key) => { if (key === 'sin') return 'Sin fecha'; const l = fecha(key), d = new Date(l); d.setDate(d.getDate() + 6);
      return `Semana del ${l.getDate()} ${MESES[l.getMonth()].toLowerCase()} al ${d.getDate()} ${MESES[d.getMonth()].toLowerCase()}`; };
    const hoyS = hoy(), semHoy = iso(lunes(hoyS));
    const porResp = [...new Set(enMes.map((t) => t.responsable || '(Sin asignar)'))].map((r) => ({ r, ...resumen(enMes.filter((t) => (t.responsable || '(Sin asignar)') === r)) }))
      .sort((a, b) => (a.cumpl ?? -1) - (b.cumpl ?? -1) || a.r.localeCompare(b.r, 'es'));
    const chip = (attr, val, cur, label) => `<button class="chip ${cur ? 'on' : ''}" data-${attr}="${esc(val)}">${esc(label)}</button>`;
    const kN = nivel(k);

    raiz.innerHTML = `
      <div class="page-head"><h1>${asesor ? 'Mis tareas de marketing' : 'Marketing · cronograma'}</h1>
        <span class="head-actions">${guardando ? '<span class="muted">Guardando…</span> ' : ''}${admin ? `<button class="primary" id="mk-nueva" ${guardando ? 'disabled' : ''}>+ Nueva tarea</button>` : ''}</span></div>
      ${!A().tareasActivas() && !admin ? '<div class="card" style="margin-bottom:16px"><p class="muted" style="margin:0">El administrador aún no activó las tareas compartidas.</p></div>' : ''}
      <div class="card filtros">
        <div class="frow"><span class="flabel">Mes</span><div class="chips">${chip('mes', 'todos', f.mes === 'todos', 'Todos')}${meses.map((m) => chip('mes', m, f.mes === m, `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`)).join('')}</div></div>
        <div class="frow"><span class="flabel">Estado</span><div class="chips">${chip('estado', '', !f.estado, 'Todos')}${Object.entries(ESTADOS).map(([e, [n]]) => chip('estado', e, f.estado === e, n)).join('')}</div></div>
        ${asesor ? '' : `<div class="frow"><span class="flabel">Responsable</span><select id="mk-resp" style="max-width:320px"><option value="">Todos</option>${resps.map((r) => `<option ${f.resp === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>`}
        <p class="muted" style="margin:4px 0 0;font-size:.8rem"><b>Cumplido</b>: avance 100 %. <b>En proceso</b>: aún dentro de la fecha límite. <b>Bajo</b>: pasó la fecha límite sin cumplirse. El <b>cumplimiento</b> es el promedio del avance de las tareas que ya debían estar listas (cumplidas o vencidas): <b>cumplido</b> si todo está listo, <b>en proceso</b> con 60 % o más (o al día con tareas aún a tiempo), <b>bajo</b> con menos de 60 %.</p>
      </div>

      <div class="kpis">
        <div class="kpi card"><div class="label">Cumplimiento</div><div class="value">${pct(k.cumpl)}</div><div class="sub">${kN ? badge(kN) : 'Sin tareas'}${k.n ? ` · avance general ${pct(k.prom)}` : ''}</div></div>
        <div class="kpi card"><div class="label">Cumplidas</div><div class="value">${k.c}</div><div class="sub">de ${k.n} tareas</div></div>
        <div class="kpi card"><div class="label">En proceso</div><div class="value">${k.p}</div><div class="sub">a tiempo</div></div>
        <div class="kpi card"><div class="label">Bajo</div><div class="value" style="${k.b ? 'color:var(--bad)' : ''}">${k.b}</div><div class="sub">vencidas sin cumplir</div></div>
      </div>

      ${asesor || porResp.length < 2 ? '' : `<div class="card" style="margin-bottom:16px"><h2>Por responsable</h2><div style="overflow-x:auto"><table class="mini">
        <thead><tr><th class="nosort">Responsable</th><th class="nosort num">Tareas</th><th class="nosort num">Cumplidas</th><th class="nosort num">En proceso</th><th class="nosort num">Bajo</th><th class="nosort" style="min-width:160px">Cumplimiento</th><th class="nosort"></th></tr></thead>
        <tbody>${porResp.map((x) => { const nv = nivel(x); return `<tr><td><a href="#marketing" data-fresp="${esc(x.r)}">${esc(x.r)}</a></td><td class="num">${x.n}</td><td class="num">${x.c}</td><td class="num">${x.p}</td><td class="num">${x.b}</td><td>${x.cumpl == null ? '<span class="muted">aún a tiempo</span>' : `${barra(x.cumpl, nv)} <span class="muted">${pct(x.cumpl)}</span>`}</td><td>${nv ? badge(nv) : ''}</td></tr>`; }).join('')}</tbody>
      </table></div></div>`}

      <div class="card">
        <h2>Cronograma</h2>
        ${!cargadoUna && A().tareasActivas() ? '<p class="muted">Cargando tareas…</p>' : vis.length ? [...semanas.entries()].map(([key, ts]) => { const r = resumen(ts), nv = nivel(r); return `
          <div class="mk-sem ${key === semHoy ? 'actual' : ''}">
            <div class="mk-sem-head"><b>${semLabel(key)}</b>${key === semHoy ? ' <span class="badge info">Esta semana</span>' : ''} <span class="muted">· ${ts.length} ${ts.length === 1 ? 'tarea' : 'tareas'}${r.cumpl == null ? '' : ` · cumplimiento ${pct(r.cumpl)}`}</span> ${nv ? badge(nv) : ''}</div>
            <div style="overflow-x:auto"><table class="mini mk-tabla"><tbody>${ts.map((t) => { const e = estadoDe(t), v = avance(t), dias = t.vence ? Math.round((fecha(t.vence) - fecha(hoyS)) / 864e5) : null; return `
              <tr class="${e}">
                <td class="mk-fecha"><b>${esc(fmt(t.vence))}</b>${e !== 'cumplido' && dias != null ? `<div class="muted" style="font-size:.75rem">${dias < 0 ? `venció hace ${-dias} d` : dias === 0 ? 'vence hoy' : `faltan ${dias} d`}</div>` : ''}</td>
                <td><b>${esc(t.titulo)}</b>${t.descripcion ? `<div class="muted" style="font-size:.8rem">${esc(t.descripcion)}</div>` : ''}${t.nota ? `<div style="font-size:.8rem">📝 ${esc(t.nota)}</div>` : ''}</td>
                ${asesor ? '' : `<td class="mk-resp">${esc(t.responsable || 'Sin asignar')}</td>`}
                <td class="mk-av">${barra(v, e)} <span class="muted">${v} %</span></td>
                <td class="mk-est">${badge(e)}${e === 'cumplido' && t.cumplidoEl && t.vence && t.cumplidoEl > t.vence ? '<div class="muted" style="font-size:.75rem">fuera de fecha</div>' : ''}</td>
                <td class="mk-acc">${puedeAvance(t) ? `<button class="small" data-avance="${esc(t.id)}">Avance</button>` : ''}${admin && !guardando ? ` <button class="small" data-editar="${esc(t.id)}">✎</button> <button class="small danger" data-borrar="${esc(t.id)}" title="Eliminar">🗑</button>` : ''}</td>
              </tr>`; }).join('')}</tbody></table></div>
          </div>`; }).join('') : `<p class="muted" style="margin:0">${todas.length ? 'No hay tareas con estos filtros.' : admin ? 'Todavía no hay tareas. Crea la primera con “+ Nueva tarea”.' : 'Todavía no tienes tareas de marketing.'}</p>`}
      </div>`;

    $$('[data-mes]', raiz).forEach((b) => b.onclick = () => { f.mes = b.dataset.mes; pintar(); });
    $$('[data-estado]', raiz).forEach((b) => b.onclick = () => { f.estado = b.dataset.estado; pintar(); });
    $$('[data-fresp]', raiz).forEach((a) => a.onclick = (e) => { e.preventDefault(); f.resp = a.dataset.fresp === '(Sin asignar)' ? '' : a.dataset.fresp; pintar(); });
    const sr = $('#mk-resp', raiz); if (sr) sr.onchange = () => { f.resp = sr.value; pintar(); };
    const nb = $('#mk-nueva', raiz); if (nb) nb.onclick = () => dlgTarea(null, todas);
    const porId = (id) => todas.find((t) => t.id === id);
    $$('[data-avance]', raiz).forEach((b) => b.onclick = () => dlgAvance(porId(b.dataset.avance)));
    $$('[data-editar]', raiz).forEach((b) => b.onclick = () => dlgTarea(porId(b.dataset.editar), todas));
    $$('[data-borrar]', raiz).forEach((b) => b.onclick = () => { const t = porId(b.dataset.borrar);
      if (t && confirm(`¿Eliminar la tarea "${t.titulo}"? No se puede deshacer.`)) guardar((l) => l.filter((x) => x.id !== t.id), `Marketing: elimina "${t.titulo}"`, 'Tarea eliminada'); });
  }

  function dlgTarea(t, todas) {
    const x = t || { titulo: '', descripcion: '', responsable: '', vence: '', avance: 0 };
    window.openDialog({
      title: t ? 'Editar tarea de marketing' : 'Nueva tarea de marketing',
      body: `<div class="form-grid">
        <div class="full"><label for="mk-t">Tarea</label><input id="mk-t" name="titulo" required maxlength="140" value="${esc(x.titulo)}"></div>
        <div class="full"><label for="mk-d">Descripción</label><textarea id="mk-d" name="descripcion" rows="2" maxlength="500">${esc(x.descripcion)}</textarea></div>
        <div><label for="mk-r">Responsable</label><input id="mk-r" name="responsable" list="mk-rl" required value="${esc(x.responsable)}" placeholder="Usuario de la app"><datalist id="mk-rl">${responsables(todas).map((r) => `<option value="${esc(r)}">`).join('')}</datalist></div>
        <div><label for="mk-v">Fecha límite</label><input id="mk-v" name="vence" type="date" required value="${esc(x.vence)}"></div>
        <div><label for="mk-a">Avance (%)</label><input id="mk-a" name="avance" type="number" min="0" max="100" step="5" value="${avance(x)}"></div>
      </div>
      <p class="muted" style="font-size:.8rem;margin:8px 0 0">Si el responsable es un usuario con rol Asesor, verá la tarea y podrá actualizar su avance. Si no tiene usuario, el avance lo actualiza el administrador.</p>`,
      onSubmit: (fd) => {
        const titulo = fd.titulo.trim(), responsable = fd.responsable.trim();
        if (!titulo || !responsable || !fd.vence) return 'Completa la tarea, el responsable y la fecha límite.';
        const datos = { titulo, descripcion: fd.descripcion.trim(), responsable, vence: fd.vence, avance: Math.max(0, Math.min(100, Number(fd.avance) || 0)), actualizado: new Date().toISOString() };
        datos.estado = datos.avance >= 100 ? 'hecho' : datos.avance > 0 ? 'progreso' : 'pendiente';
        if (t) guardar((l) => l.map((y) => (y.id === t.id ? { ...y, ...datos } : y)), `Marketing: edita "${titulo}"`, 'Tarea actualizada');
        else guardar((l) => [...l, { id: `mk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, area: 'marketing', creadoPor: yo(), creado: new Date().toISOString(), ...datos }],
          `Marketing: asigna "${titulo}" a ${responsable}`, `Tarea asignada a ${responsable}`);
      },
    });
  }

  function dlgAvance(t) {
    if (!t) return;
    window.openDialog({
      title: `Avance · ${t.titulo}`,
      body: `<p class="muted" style="margin-top:0">Fecha límite: <b>${esc(fmt(t.vence))}</b> · Responsable: <b>${esc(t.responsable)}</b></p>
        <label for="mk-av">Avance: <b id="mk-avv">${avance(t)} %</b></label>
        <input id="mk-av" name="avance" type="range" min="0" max="100" step="5" value="${avance(t)}" style="width:100%">
        <div class="chips" style="margin:8px 0">${[0, 25, 50, 75, 100].map((v) => `<button type="button" class="chip" data-v="${v}">${v === 100 ? 'Cumplida (100 %)' : `${v} %`}</button>`).join('')}</div>
        <label for="mk-n">Nota (opcional)</label><input id="mk-n" name="nota" maxlength="200" value="${esc(t.nota || '')}">`,
      onOpen: (b) => { const r = $('#mk-av', b), out = $('#mk-avv', b);
        r.oninput = () => { out.textContent = `${r.value} %`; };
        $$('[data-v]', b).forEach((c) => c.onclick = () => { r.value = c.dataset.v; r.oninput(); }); },
      onSubmit: (fd) => {
        const v = Math.max(0, Math.min(100, Number(fd.avance) || 0));
        const cambios = { avance: v, nota: fd.nota.trim(), estado: v >= 100 ? 'hecho' : v > 0 ? 'progreso' : 'pendiente', actualizado: new Date().toISOString(), ...(v >= 100 && !t.cumplidoEl ? { cumplidoEl: hoy() } : {}) };
        guardar((l) => l.map((y) => (y.id === t.id ? { ...y, ...cambios } : y)), `Marketing: "${t.titulo}" al ${v} %`, v >= 100 ? 'Tarea cumplida' : `Avance actualizado a ${v} %`);
      },
    });
  }

  window.renderMarketing = (root) => { raiz = root; pintar(); cargar(!cargadoUna); };
  window.refrescarMarketing = () => cargar(false);
})();
