/* Potenta · Gestión HubSpot: conversión de negocios por etapa, propietario y copropietario */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const money = (n) => usd.format(Number(n) || 0);
  const int = (n) => new Intl.NumberFormat('es-EC').format(Math.round(Number(n) || 0));
  const pct = (n) => (n == null ? '—' : `${new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 }).format(n)}%`);
  const div = (a, b) => (b ? (a / b) * 100 : null);
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const HS_PORTAL = 39700293;
  const fdia = (s) => (s ? `${Number(s.slice(8, 10))} ${MESES[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}` : '—');
  const fmes = (s) => `${MESES[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}`;
  const dias = (a, b) => (a && b ? Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5)) : null);
  const prom = (xs) => { const v = xs.filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
  const nd = (n) => (n == null ? '—' : `${int(n)} d`);

  // Etapas del pipeline (la letra es la que guarda el sincronizador en "etapa" y "paso")
  const ETAPAS = [['P', 'Primer contacto'], ['D', 'Desarrollo de propuesta'], ['C', 'Congelador'], ['S', 'Seguimiento'],
    ['N', 'Negociación'], ['W', 'Pedido'], ['F', 'Facturación'], ['L', 'Cierre perdido']];
  const NOMBRE = Object.fromEntries(ETAPAS);
  const ABIERTAS = ['P', 'D', 'C', 'S', 'N'];
  const paso = (r, e) => r.etapa === e || String(r.paso || '').includes(e);
  // Fecha en que llegó a su etapa final (Pedido, Facturación o Perdido); vacía si sigue abierto
  const cierre = (r) => (r.etapa === 'W' ? r.fped : r.etapa === 'F' ? r.ffac : r.etapa === 'L' ? r.fper : null) || null;
  const SIN = '(Sin copropietario)';
  const coprop = (r) => r.copropietario || SIN;
  const prop = (r) => r.propietario || '(Sin propietario)';
  // Pedido y Facturación se cuentan por separado: cada negocio cuenta en la etapa en la que está hoy
  const conv = (rows) => {
    const ped = rows.filter((r) => r.etapa === 'W'), fac = rows.filter((r) => r.etapa === 'F'), l = rows.filter((r) => r.etapa === 'L');
    const suma = (rs) => rs.reduce((s, r) => s + (r.valor || 0), 0);
    const ganados = [...ped, ...fac];
    return { n: rows.length, ped: ped.length, fac: fac.length, l: l.length, a: rows.length - ped.length - fac.length - l.length,
      v: suma(rows), vped: suma(ped), vfac: suma(fac),
      pPed: div(ped.length, rows.length), pFac: div(fac.length, rows.length), pl: div(l.length, rows.length),
      dCrea: prom(ganados.map((r) => dias(r.creado, cierre(r)))), dSeg: prom(ganados.map((r) => dias(r.fseg, cierre(r)))) };
  };
  const barra = (r) => `<div class="sbar" title="${pct(r.pPed)} Pedido · ${pct(r.pFac)} Facturación · ${pct(r.pl)} perdidos">
    <span class="s-ped" style="width:${r.pPed || 0}%"></span><span class="s-fac" style="width:${r.pFac || 0}%"></span><span class="s-per" style="width:${r.pl || 0}%"></span></div>`;
  const filaConv = (r, nombre) => `<td class="num">${int(r.n)}</td>
    <td class="num">${int(r.ped)}</td><td class="num"><b>${pct(r.pPed)}</b></td>
    <td class="num">${int(r.fac)}</td><td class="num"><b>${pct(r.pFac)}</b></td>
    <td class="num muted">${int(r.l)}</td><td class="num muted">${int(r.a)}</td><td>${barra(r)}</td>
    <td class="num">${nd(r.dCrea)}</td><td class="num">${money(r.vped)}</td><td class="num">${money(r.vfac)}</td>`;
  const cabConv = (primera) => `<tr><th class="nosort">${primera}</th><th class="nosort num">Negocios</th>
    <th class="nosort num">Pedido</th><th class="nosort num">% Pedido</th><th class="nosort num">Facturación</th><th class="nosort num">% Fact.</th>
    <th class="nosort num">Perdidos</th><th class="nosort num">Abiertos</th><th class="nosort" style="min-width:110px"></th>
    <th class="nosort num" title="Días promedio desde que se creó hasta que llegó a Pedido o Facturación">Días a cierre</th><th class="nosort num">Valor pedido</th><th class="nosort num">Valor facturado</th></tr>`;

  const f = { modo: 'creado', anio: null, meses: [], prop: '', coprop: '', desde: '', orden: 'n', todosDet: false };
  let ultimos = null;

  function render(root) {
    const data = window.PotentaAuth.datos();
    const todos = data?.negocios || [];
    if (!todos.length) {
      root.innerHTML = `<div class="page-head"><h1>Gestión HubSpot</h1></div><div class="card"><p class="muted" style="margin:0">Todavía no hay datos de HubSpot. Se cargan con el sincronizador (agrega el token de HubSpot en su config.json).</p></div>`;
      return;
    }
    const conFechas = todos.some((r) => r.nombre != null);
    if (!conFechas) f.modo = 'creado';
    // Fecha con la que se filtra el periodo: creación del negocio, o fecha en que llegó a Pedido / Facturación / Perdido
    const ref = f.modo === 'cierre' ? cierre : (r) => r.creado;
    const anioDe = (r) => { const d = ref(r); return d ? Number(d.slice(0, 4)) : null; };
    const mesDe = (r) => { const d = ref(r); return d ? Number(d.slice(5, 7)) : null; };
    const candidatos = todos.filter((r) => ref(r));
    const anios = [...new Set(candidatos.map(anioDe))].filter(Boolean).sort((a, b) => b - a);
    if (data !== ultimos) { ultimos = data; if (f.anio !== 'todos' && !anios.includes(f.anio)) { f.anio = null; f.meses = []; } }
    if (f.anio == null || (f.anio !== 'todos' && !anios.includes(f.anio))) { f.anio = anios[0]; f.meses = []; }
    const mesesDisp = f.anio === 'todos' ? [] : [...new Set(candidatos.filter((r) => anioDe(r) === f.anio).map(mesDe))].sort((a, b) => a - b);
    const enPeriodo = (r) => ref(r) && (f.anio === 'todos' || (anioDe(r) === f.anio && (!f.meses.length || f.meses.includes(mesDe(r)))));

    // Filtros: periodo → propietario → copropietario. Las opciones de cada uno dependen del anterior.
    const per = todos.filter(enPeriodo);
    const props = [...new Set(per.map(prop))].sort((a, b) => a.localeCompare(b, 'es'));
    if (f.prop && !props.includes(f.prop)) f.prop = '';
    const conProp = per.filter((r) => !f.prop || prop(r) === f.prop);
    const coprops = [...new Set(conProp.map(coprop))].sort((a, b) => (a === SIN) - (b === SIN) || a.localeCompare(b, 'es'));
    if (f.coprop && !coprops.includes(f.coprop)) f.coprop = '';
    const base = conProp.filter((r) => !f.coprop || coprop(r) === f.coprop);
    const desde = base.filter((r) => !f.desde || paso(r, f.desde));
    const k = conv(desde);

    // Conversión desde cada etapa: de los que pasaron por ella, cuántos están hoy en Pedido y cuántos en Facturación
    const porEtapa = ABIERTAS.map((e) => ({ e, ...conv(base.filter((r) => paso(r, e))) }));
    const llegaronPedido = base.filter((r) => paso(r, 'W') || r.etapa === 'F');
    const aFact = base.filter((r) => r.etapa === 'F').length;

    // Embudo actual
    const embudo = ETAPAS.map(([e, n]) => { const rs = base.filter((r) => r.etapa === e); return { e, n, c: rs.length, v: rs.reduce((s, r) => s + (r.valor || 0), 0) }; });
    const maxEmb = Math.max(1, ...embudo.map((x) => x.c));

    // Gestión por persona
    const ORDEN = { n: (a, b) => b.n - a.n, ped: (a, b) => (b.pPed ?? -1) - (a.pPed ?? -1) || b.n - a.n, fac: (a, b) => (b.pFac ?? -1) - (a.pFac ?? -1) || b.n - a.n,
      vped: (a, b) => b.vped - a.vped, vfac: (a, b) => b.vfac - a.vfac, nombre: (a, b) => a.nombre.localeCompare(b.nombre, 'es') };
    const agrupar = (clave) => {
      const m = new Map();
      desde.forEach((r) => { const kk = clave(r); if (!m.has(kk)) m.set(kk, []); m.get(kk).push(r); });
      return [...m.entries()].map(([nombre, rs]) => ({ nombre, ...conv(rs) })).sort(ORDEN[f.orden] || ORDEN.n);
    };
    const porCoprop = agrupar(coprop), porProp = agrupar(prop);

    // Negocios cerrados (Pedido o Facturación): desde cuándo venían
    const cerrados = desde.filter((r) => r.etapa === 'W' || r.etapa === 'F')
      .sort((a, b) => String(cierre(b) || '').localeCompare(String(cierre(a) || '')) || b.valor - a.valor);
    const porCreacion = [...cerrados.reduce((m, r) => { const kk = r.creado.slice(0, 7); if (!m.has(kk)) m.set(kk, []); m.get(kk).push(r); return m; }, new Map())]
      .sort((a, b) => b[0].localeCompare(a[0]));
    const maxCre = Math.max(1, ...porCreacion.map(([, rs]) => rs.length));
    const LIM = 150;
    const det = f.todosDet ? cerrados : cerrados.slice(0, LIM);

    const chip = (attr, val, on, label = val, dis = false) => `<button class="chip ${on ? 'on' : ''}" data-${attr}="${esc(val)}" ${dis ? 'disabled' : ''}>${esc(label)}</button>`;
    const desdeTxt = f.desde ? `que pasaron por ${NOMBRE[f.desde]}` : 'todos los negocios';
    const pasoTxt = f.desde ? ` que pasaron por ${NOMBRE[f.desde]}` : '';
    const modoTxt = f.modo === 'cierre' ? 'cerrados' : 'creados';
    const tablaGestion = (titulo, rows, filtro) => `
      <div class="card" style="margin-bottom:16px">
        <div class="card-head"><h2>${titulo}</h2>
          <select data-orden style="width:auto">${[['n', 'Ordenar por negocios'], ['ped', 'Ordenar por % Pedido'], ['fac', 'Ordenar por % Facturación'], ['vped', 'Ordenar por valor en Pedido'], ['vfac', 'Ordenar por valor facturado'], ['nombre', 'Ordenar por nombre']].map(([v, l]) => `<option value="${v}" ${f.orden === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <p class="muted" style="margin-top:0;font-size:.85rem">Negocios ${modoTxt} en el periodo${pasoTxt}. <b>Pedido</b> y <b>Facturación</b> se cuentan por separado, según la etapa en la que está hoy cada negocio. Toca un nombre para filtrar.</p>
        <div class="table-wrap flat scroll print-full"><table>
          <thead>${cabConv('Nombre')}</thead>
          <tbody>${rows.map((r) => `<tr><td><a href="#hubspot" data-${filtro}="${esc(r.nombre)}"><b>${esc(r.nombre)}</b></a></td>${filaConv(r)}</tr>`).join('') || '<tr><td colspan="12" class="empty">Sin negocios con estos filtros.</td></tr>'}</tbody>
        </table></div>
      </div>`;

    const periodoTxt = f.anio === 'todos' ? 'Todos los años' : f.meses.length ? `${f.meses.map((m) => MESES[m - 1]).join(', ')} ${f.anio}` : `${f.anio} completo`;
    const act = data.generado ? new Date(data.generado).toLocaleString('es-EC', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
    const leyenda = '<span class="sleg"><i class="s-ped"></i>Pedido <i class="s-fac"></i>Facturación <i class="s-per"></i>Perdido</span>';
    root.innerHTML = `
      <div class="print-head">
        <img src="assets/potenta-icono.svg" alt="" width="34" height="37">
        <div><div class="ph-name">POTENTA</div><div class="ph-sub">Gestión HubSpot</div></div>
        <div class="ph-meta">Generado el ${esc(new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }))}</div>
      </div>
      <div class="page-head"><h1>Gestión HubSpot</h1>
        <span class="muted head-actions" style="font-size:.85rem"><span class="no-print">Actualizado: ${esc(act)}</span> <button class="small-btn" id="h-pdf">⬇ Descargar PDF</button></span></div>
      <p class="print-filtros"><b>Negocios ${modoTxt} en:</b> ${esc(periodoTxt)} · <b>Propietario:</b> ${esc(f.prop || 'Todos')} · <b>Copropietario:</b> ${esc(f.coprop || 'Todos')} · <b>Negocios:</b> ${esc(desdeTxt)}</p>

      <div class="card filtros hs-filtros">
        <div class="frow"><span class="flabel">Contar por</span><div class="chips">${chip('modo', 'creado', f.modo === 'creado', 'Fecha de creación')}${chip('modo', 'cierre', f.modo === 'cierre', 'Fecha de cierre', !conFechas)}</div></div>
        <div class="frow"><span class="flabel">Propietario</span><select id="h-prop" style="max-width:320px"><option value="">Todos los propietarios</option>${props.map((p) => `<option ${f.prop === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
        <div class="frow"><span class="flabel">Copropietario</span><select id="h-coprop" style="max-width:320px"><option value="">Todos los copropietarios</option>${coprops.map((p) => `<option ${f.coprop === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          <button class="small" id="h-reset">Quitar filtros</button></div>
        <div class="frow"><span class="flabel">Año</span><div class="chips">${anios.map((a) => chip('anio', a, f.anio === a)).join('')}${chip('anio', 'todos', f.anio === 'todos', 'Todos')}</div></div>
        <div class="frow" ${f.anio === 'todos' ? 'hidden' : ''}><span class="flabel">Meses</span><div class="chips">${chip('mes', 'todo', !f.meses.length, 'Todo el año')}
          ${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => chip('mes', m, f.meses.includes(m), MESES[m - 1], !mesesDisp.includes(m))).join('')}</div></div>
        <div class="frow"><span class="flabel">Pasaron por</span><div class="chips">${chip('desde', '', !f.desde, 'Todas las etapas')}${ABIERTAS.map((e) => chip('desde', e, f.desde === e, NOMBRE[e])).join('')}</div></div>
        <p class="muted" style="margin:6px 0 0;font-size:.8rem">${f.modo === 'cierre'
          ? 'Fecha de cierre: el día en que el negocio llegó a Pedido, a Facturación o a Cierre perdido. Los negocios abiertos no aparecen.'
          : 'Fecha de creación: el día en que se creó el negocio en HubSpot.'}${conFechas ? '' : ' Para contar por fecha de cierre, actualiza el sincronizador.'}</p>
      </div>

      <p class="lead"><b>${esc(periodoTxt)}</b>, negocios ${modoTxt}${esc(pasoTxt)}${f.coprop ? ` con copropietario <b>${esc(f.coprop)}</b>` : ''}${f.prop ? ` y propietario <b>${esc(f.prop)}</b>` : ''}: <b>${int(k.n)}</b> negocios; <b>${int(k.ped)}</b> están en Pedido (<b>${pct(k.pPed)}</b>) y <b>${int(k.fac)}</b> en Facturación (<b>${pct(k.pFac)}</b>).</p>

      <div class="kpis">
        <div class="card kpi"><div class="label">Negocios</div><div class="value">${int(k.n)}</div><div class="sub">${money(k.v)} en total</div></div>
        <div class="card kpi"><div class="label">En Pedido</div><div class="value">${pct(k.pPed)}</div><div class="sub">${int(k.ped)} negocios · ${money(k.vped)}</div></div>
        <div class="card kpi"><div class="label">En Facturación</div><div class="value">${pct(k.pFac)}</div><div class="sub">${int(k.fac)} negocios · ${money(k.vfac)}</div></div>
        <div class="card kpi"><div class="label">Perdidos</div><div class="value">${pct(k.pl)}</div><div class="sub">${int(k.l)} negocios${f.modo === 'cierre' ? '' : ` · ${int(k.a)} siguen abiertos`}</div></div>
        ${conFechas ? `<div class="card kpi"><div class="label">Días promedio a cierre</div><div class="value">${nd(k.dCrea)}</div><div class="sub">desde que se creó · ${nd(k.dSeg)} desde Seguimiento</div></div>` : ''}
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-head"><h2>Conversión por etapa</h2>${leyenda}</div>
        <p class="muted" style="margin-top:0;font-size:.85rem">De los negocios que pasaron por cada etapa, cuántos están hoy en Pedido, cuántos en Facturación, cuántos se perdieron y cuántos siguen abiertos.</p>
        <div class="table-wrap flat scroll"><table>
          <thead>${cabConv('Pasaron por')}</thead>
          <tbody>${porEtapa.map((r) => `<tr><td><b>${esc(NOMBRE[r.e])}</b></td>${filaConv(r)}</tr>`).join('')}</tbody>
        </table></div>
        <p class="muted" style="margin:10px 0 0;font-size:.85rem"><b>Pedido → Facturación:</b> de ${int(llegaronPedido.length)} negocios que llegaron a Pedido, <b>${int(aFact)}</b> pasaron a Facturación (<b>${pct(div(aFact, llegaronPedido.length))}</b>).</p>
      </div>

      ${conFechas ? `<div class="card" style="margin-bottom:16px">
        <h2>Negocios cerrados: desde cuándo venían</h2>
        <p class="muted" style="margin-top:0;font-size:.85rem">Negocios ${modoTxt} en el periodo${pasoTxt} que hoy están en Pedido o Facturación, según el mes en que se crearon. ${f.modo === 'creado' ? 'Para ver lo que se cerró en un mes aunque se haya creado antes, elige <b>Contar por: Fecha de cierre</b>.' : ''}</p>
        <div class="table-wrap flat scroll"><table>
          <thead><tr><th class="nosort">Creados en</th><th class="nosort" style="min-width:140px"></th><th class="nosort num">Pedido</th><th class="nosort num">Facturación</th><th class="nosort num">Total</th><th class="nosort num">Días a cierre</th><th class="nosort num">Valor</th></tr></thead>
          <tbody>${porCreacion.map(([mes, rs]) => { const c = conv(rs); return `<tr><td><b>${esc(fmes(mes))}</b></td><td><div class="pbar"><span class="pf ok" style="width:${(rs.length / maxCre) * 100}%"></span></div></td>
            <td class="num">${int(c.ped)}</td><td class="num">${int(c.fac)}</td><td class="num"><b>${int(c.n)}</b></td><td class="num">${nd(c.dCrea)}</td><td class="num">${money(c.v)}</td></tr>`; }).join('') || '<tr><td colspan="7" class="empty">Ningún negocio cerrado con estos filtros.</td></tr>'}</tbody>
        </table></div>

        <h3 style="margin:18px 0 6px">Detalle (${int(cerrados.length)} negocios)</h3>
        <div class="table-wrap flat scroll print-full"><table>
          <thead><tr><th class="nosort">Negocio</th><th class="nosort">Creado</th><th class="nosort">Entró a Seguimiento</th><th class="nosort">Cerrado</th><th class="nosort">Etapa</th><th class="nosort num">Días</th><th class="nosort">Copropietario</th><th class="nosort">Propietario</th><th class="nosort num">Valor</th></tr></thead>
          <tbody>${det.map((r) => `<tr><td><a href="https://app.hubspot.com/contacts/${HS_PORTAL}/record/0-3/${encodeURIComponent(r.id)}" target="_blank" rel="noopener">${esc(r.nombre || `Negocio ${r.id}`)}</a></td>
            <td>${esc(fdia(r.creado))}</td><td>${esc(fdia(r.fseg))}</td><td>${esc(fdia(cierre(r)))}</td>
            <td><span class="badge ${r.etapa === 'F' ? 'ok' : 'info'}">${esc(NOMBRE[r.etapa])}</span></td><td class="num">${nd(dias(r.creado, cierre(r)))}</td>
            <td>${esc(coprop(r))}</td><td>${esc(prop(r))}</td><td class="num">${money(r.valor)}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">Ningún negocio cerrado con estos filtros.</td></tr>'}</tbody>
        </table></div>
        ${cerrados.length > LIM ? `<p style="margin:10px 0 0" class="no-print"><button class="small" id="h-mas">${f.todosDet ? `Mostrar solo los ${LIM} más recientes` : `Mostrar los ${int(cerrados.length)}`}</button></p>` : ''}
      </div>` : ''}

      <div class="card" style="margin-bottom:16px">
        <h2>Negocios por etapa (hoy)</h2>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Etapa</th><th class="nosort" style="min-width:160px"></th><th class="nosort num">Negocios</th><th class="nosort num">Valor</th></tr></thead>
          <tbody>${embudo.map((x) => `<tr><td><b>${esc(x.n)}</b></td><td><div class="pbar"><span class="pf ${x.e === 'W' || x.e === 'F' ? 'ok' : ''}" style="width:${(x.c / maxEmb) * 100}%"></span></div></td><td class="num">${int(x.c)}</td><td class="num">${money(x.v)}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>

      ${tablaGestion('Gestión por copropietario', porCoprop, 'fcoprop')}
      ${tablaGestion('Gestión por propietario', porProp, 'fprop')}`;

    // Eventos
    const rerender = () => render(root);
    $('#h-prop', root).onchange = (e) => { f.prop = e.target.value; f.coprop = ''; rerender(); };
    $('#h-coprop', root).onchange = (e) => { f.coprop = e.target.value; rerender(); };
    $('#h-reset', root).onclick = () => { Object.assign(f, { meses: [], prop: '', coprop: '', desde: '', todosDet: false }); rerender(); };
    $$('[data-modo]', root).forEach((b) => b.onclick = () => { if (f.modo !== b.dataset.modo) { f.modo = b.dataset.modo; f.anio = null; f.meses = []; } rerender(); });
    $$('[data-anio]', root).forEach((b) => b.onclick = () => { f.anio = b.dataset.anio === 'todos' ? 'todos' : Number(b.dataset.anio); f.meses = []; rerender(); });
    $$('[data-mes]', root).forEach((b) => b.onclick = () => {
      if (b.dataset.mes === 'todo') f.meses = [];
      else { const m = Number(b.dataset.mes); f.meses = f.meses.includes(m) ? f.meses.filter((x) => x !== m) : [...f.meses, m].sort((a, c) => a - c); }
      if (f.meses.length === mesesDisp.length) f.meses = [];
      rerender();
    });
    $$('[data-desde]', root).forEach((b) => b.onclick = () => { f.desde = b.dataset.desde; rerender(); });
    $$('[data-orden]', root).forEach((s) => s.onchange = (e) => { f.orden = e.target.value; rerender(); });
    $$('[data-fcoprop]', root).forEach((a) => a.onclick = (e) => { e.preventDefault(); f.coprop = a.dataset.fcoprop; rerender(); root.scrollIntoView({ behavior: 'smooth' }); });
    $$('[data-fprop]', root).forEach((a) => a.onclick = (e) => { e.preventDefault(); f.prop = a.dataset.fprop; f.coprop = ''; rerender(); root.scrollIntoView({ behavior: 'smooth' }); });
    const mas = $('#h-mas', root); if (mas) mas.onclick = () => { f.todosDet = !f.todosDet; rerender(); };
    $('#h-pdf', root).onclick = () => {
      // Igual que el dashboard comercial: tema claro y nombre de archivo con el periodo
      const html = document.documentElement, tema = html.getAttribute('data-theme'), titulo = document.title;
      html.setAttribute('data-theme', 'light');
      document.title = `Gestion HubSpot Potenta - ${periodoTxt}`;
      const fin = () => { if (tema == null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', tema); document.title = titulo; window.removeEventListener('afterprint', fin); };
      window.addEventListener('afterprint', fin);
      setTimeout(() => window.print(), 50);
    };
  }

  window.renderHubspot = (root) => render(root);
})();
