/* Potenta · Gestión HubSpot: negocios por etapa, grupo, asesor y copropietario */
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
  const MESES_L = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const HS_PORTAL = 39700293;
  const fdia = (s) => (s ? `${Number(s.slice(8, 10))} ${MESES[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}` : '—');
  const dias = (a, b) => (a && b ? Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 864e5)) : null);
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  // Etapas del pipeline (la letra es la que guarda el sincronizador en "etapa" y "paso")
  const ETAPAS = [['P', 'Primer contacto'], ['D', 'Desarrollo de propuesta'], ['C', 'Congelador'], ['S', 'Seguimiento'],
    ['N', 'Negociación'], ['W', 'Pedido'], ['F', 'Facturación'], ['L', 'Cierre perdido']];
  const NOMBRE = Object.fromEntries(ETAPAS);
  const ABIERTAS = ['P', 'D', 'C', 'S', 'N'];
  const GRUPOS = ['Costa', 'Sierra', 'Sin asignar'];
  const paso = (r, e) => r.etapa === e || String(r.paso || '').includes(e);
  const SIN = '(Sin copropietario)';
  const coprop = (r) => r.copropietario || SIN;
  const prop = (r) => r.propietario || '(Sin propietario)';

  // Pedido y Facturación se cuentan por separado: cada negocio cuenta en la etapa en la que está hoy
  const conv = (rows) => {
    let ped = 0, fac = 0, l = 0, v = 0, vped = 0, vfac = 0;
    for (const r of rows) {
      v += r.valor || 0;
      if (r.etapa === 'W') { ped++; vped += r.valor || 0; } else if (r.etapa === 'F') { fac++; vfac += r.valor || 0; } else if (r.etapa === 'L') l++;
    }
    const n = rows.length;
    return { n, ped, fac, l, a: n - ped - fac - l, v, vped, vfac, pPed: div(ped, n), pFac: div(fac, n), pl: div(l, n) };
  };
  const barra = (r) => `<div class="sbar" title="${pct(r.pPed)} Pedido · ${pct(r.pFac)} Facturación · ${pct(r.pl)} perdidos">
    <span class="s-ped" style="width:${r.pPed || 0}%"></span><span class="s-fac" style="width:${r.pFac || 0}%"></span><span class="s-per" style="width:${r.pl || 0}%"></span></div>`;
  const celdasConv = (r) => `<td class="num">${int(r.ped)}</td><td class="num"><b>${pct(r.pPed)}</b></td>
    <td class="num">${int(r.fac)}</td><td class="num"><b>${pct(r.pFac)}</b></td>
    <td class="num muted">${int(r.l)}</td><td class="num muted">${int(r.a)}</td><td>${barra(r)}</td>`;
  const cabConv = `<th class="nosort num">Pedido</th><th class="nosort num">% Pedido</th><th class="nosort num">Facturación</th><th class="nosort num">% Fact.</th>
    <th class="nosort num">Perdidos</th><th class="nosort num">Abiertos</th><th class="nosort" style="min-width:110px"></th>`;

  // Pronóstico: de los negocios que pasaron por una etapa y ya se definieron, cuántos llegaron a Pedido
  const ganado = (r) => r.etapa === 'W' || r.etapa === 'F';
  const tasaDe = (rows, e) => { const res = rows.filter((r) => paso(r, e) && (ganado(r) || r.etapa === 'L')); return { n: res.length, t: res.length ? res.filter(ganado).length / res.length : null }; };
  const MIN_HIST = 10; // con menos casos definidos se usa la tasa de toda la empresa
  const tasasPara = (rows, todos) => Object.fromEntries(ABIERTAS.map((e) => { const loc = tasaDe(rows, e); return [e, loc.n >= MIN_HIST ? { ...loc, gen: false } : { ...tasaDe(todos, e), gen: true }]; }));
  const desdeDe = (r) => (r.etapa === 'S' && r.fseg ? r.fseg : r.creado);
  const mapaRegiones = (data) => {
    const m = new Map();
    [...(data.facturas || []), ...(data.cotizaciones || []), ...(data.metas || []), ...(data.grupos || [])]
      .forEach((r) => { if (r.asesor && r.region && r.region !== 'Sin asignar') m.set(norm(r.asesor), r.region); });
    return m;
  };

  const f = { grupo: 'Todos', anio: null, meses: [], prop: '', coprop: '', etapa: '', orden: 'n',
    pest: 'resumen', filtAbierto: null, lEtapa: '', lBusca: '', lOrden: 'reciente', lMax: 100 };
  // Color del distintivo de cada etapa
  const CLS_ET = { W: 'info', F: 'ok', L: 'bad', S: 'warn' };
  const badgeEt = (e) => `<span class="badge ${CLS_ET[e] || ''}">${esc(NOMBRE[e] || e)}</span>`;
  const linkHs = (id) => `https://app.hubspot.com/contacts/${HS_PORTAL}/record/0-3/${encodeURIComponent(id)}`;
  let ultimos = null;

  function render(root) {
    const data = window.PotentaAuth.datos();
    const todos = data?.negocios || [];
    // El asesor solo recibe sus negocios (propietario o copropietario; el asesor comercial y el líder, los de su equipo)
    const esAs = window.PotentaAuth.esAsesor();
    if (!todos.length) {
      root.innerHTML = `<div class="page-head"><h1>Gestión HubSpot</h1></div><div class="card"><p class="muted" style="margin:0">${esAs ? 'Todavía no hay negocios de HubSpot a tu nombre (como propietario o copropietario). Aparecerán después de la próxima sincronización.' : 'Todavía no hay datos de HubSpot. Se cargan con el sincronizador (agrega el token de HubSpot en su config.json).'}</p></div>`;
      return;
    }
    // Grupo (Costa / Sierra) de cada asesor: el mismo que tiene en SAP
    const regiones = mapaRegiones(data);
    const grupoDe = (r) => regiones.get(norm(r.propietario)) || 'Sin asignar';
    const grupoNombre = (g) => (g === 'Sin asignar' ? 'Sin región' : g);
    // Lista de asesores separada por grupo: Costa, Sierra y los que aún no tienen región
    const opcionesPorGrupo = (nombres, sel) => GRUPOS.map((g) => {
      const xs = nombres.filter((n) => (regiones.get(norm(n)) || 'Sin asignar') === g);
      return xs.length ? `<optgroup label="${grupoNombre(g)} (${xs.length})">${xs.map((p) => `<option ${sel === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</optgroup>` : '';
    }).join('');

    const anios = [...new Set(todos.map((r) => r.anio))].filter(Boolean).sort((a, b) => b - a);
    const periodoTxtF = () => (f.anio === 'todos' ? 'Todos los años' : f.meses.length ? `${f.meses.map((m) => MESES[m - 1]).join(', ')} ${f.anio}` : `${f.anio} completo`);
    if (data !== ultimos) { ultimos = data; if (f.anio !== 'todos' && !anios.includes(f.anio)) { f.anio = null; f.meses = []; } }
    if (f.anio == null) f.anio = anios[0];
    const mesesDisp = f.anio === 'todos' ? [] : [...new Set(todos.filter((r) => r.anio === f.anio).map((r) => r.mes))].sort((a, b) => a - b);
    const enPeriodo = (r) => f.anio === 'todos' || (r.anio === f.anio && (!f.meses.length || f.meses.includes(r.mes)));

    // Filtros en cascada: grupo → asesor (propietario) → copropietario. Sin periodo, para el mes a mes.
    const enGrupo = todos.filter((r) => f.grupo === 'Todos' || grupoDe(r) === f.grupo);
    const props = [...new Set(enGrupo.filter(enPeriodo).map(prop))].sort((a, b) => a.localeCompare(b, 'es'));
    if (f.prop && !props.includes(f.prop)) f.prop = '';
    const conProp = enGrupo.filter((r) => !f.prop || prop(r) === f.prop);
    const coprops = [...new Set(conProp.filter(enPeriodo).map(coprop))].sort((a, b) => (a === SIN) - (b === SIN) || a.localeCompare(b, 'es'));
    if (f.coprop && !coprops.includes(f.coprop)) f.coprop = '';
    const sinPeriodo = conProp.filter((r) => !f.coprop || coprop(r) === f.coprop);
    const base = sinPeriodo.filter(enPeriodo);
    // Con etapa elegida: los que pasaron por ella (para la conversión) y los que están hoy en ella
    const sel = base.filter((r) => !f.etapa || paso(r, f.etapa));
    const hoyEn = (rs) => (f.etapa ? rs.filter((r) => r.etapa === f.etapa).length : null);
    const k = conv(sel);

    // Tabla de etapas: hoy en cada una + conversión de los que pasaron por ella
    const filasEtapa = ETAPAS.map(([e, n]) => {
      const hoy = base.filter((r) => r.etapa === e);
      const c = ABIERTAS.includes(e) ? conv(base.filter((r) => paso(r, e))) : null;
      return { e, n, hoy: hoy.length, vhoy: hoy.reduce((s, r) => s + (r.valor || 0), 0), c };
    });
    const llegaronPedido = base.filter((r) => paso(r, 'W') || r.etapa === 'F');
    const aFact = base.filter((r) => r.etapa === 'F').length;

    // Agrupaciones
    const ORDEN = { n: (a, b) => b.n - a.n, ped: (a, b) => (b.pPed ?? -1) - (a.pPed ?? -1) || b.n - a.n, fac: (a, b) => (b.pFac ?? -1) - (a.pFac ?? -1) || b.n - a.n,
      vped: (a, b) => b.vped - a.vped, vfac: (a, b) => b.vfac - a.vfac, nombre: (a, b) => a.nombre.localeCompare(b.nombre, 'es') };
    const agrupar = (clave, rows) => {
      const m = new Map();
      rows.forEach((r) => { const kk = clave(r); if (!m.has(kk)) m.set(kk, []); m.get(kk).push(r); });
      return [...m.entries()].map(([nombre, rs]) => ({ nombre, rs, hoy: hoyEn(rs), ...conv(rs) }));
    };
    const porGrupo = agrupar(grupoDe, sel).sort((a, b) => GRUPOS.indexOf(a.nombre) - GRUPOS.indexOf(b.nombre));
    const porProp = agrupar(prop, sel).sort(ORDEN[f.orden] || ORDEN.n);
    // Por asesor en bloques Costa / Sierra / Sin región, cada uno con su subtotal
    const bloquesProp = GRUPOS.map((g) => {
      const xs = porProp.filter((r) => grupoDe(r.rs[0]) === g);
      const rs = xs.flatMap((r) => r.rs);
      return { g, xs, hoy: hoyEn(rs), ...conv(rs) };
    }).filter((b) => b.xs.length);
    const porCoprop = agrupar(coprop, sel).sort((a, b) => (a.nombre === SIN) - (b.nombre === SIN) || (ORDEN[f.orden] || ORDEN.n)(a, b));
    const comparte = (rs) => {
      const m = new Map(); rs.forEach((r) => m.set(prop(r), (m.get(prop(r)) || 0) + 1));
      return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([n, c]) => `${esc(n)} <span class="muted">(${int(c)})</span>`).join(' · ');
    };
    // Por copropietario en bloques según la región del propio copropietario; los negocios sin copropietario van al final
    const regionCop = (n) => regiones.get(norm(n)) || 'Sin asignar';
    const bloquesCoprop = [...GRUPOS.map((g) => ({ g, xs: porCoprop.filter((r) => r.nombre !== SIN && regionCop(r.nombre) === g) })),
      { g: SIN, xs: porCoprop.filter((r) => r.nombre === SIN) }]
      .filter((b) => b.xs.length).map((b) => { const rs = b.xs.flatMap((r) => r.rs); return { ...b, hoy: hoyEn(rs), ...conv(rs) }; });

    // Pedido y Facturación por grupo (Costa / Sierra): con el periodo y los filtros de asesor, sin el de etapa
    const totGrupo = GRUPOS.map((g) => { const rs = base.filter((r) => grupoDe(r) === g); const c = conv(rs); return { g, n: rs.length, ...c }; }).filter((x) => x.n);
    const totTodos = conv(base);
    // Pestaña Negocios: lista con buscador y etapa actual
    const busca = norm(f.lBusca);
    const enLista = sel.filter((r) => (!f.lEtapa || r.etapa === f.lEtapa)
      && (!busca || norm([r.nombre, r.empresa, r.ofv, r.propietario, r.copropietario, r.cartera, r.tipo].join(' ')).includes(busca)));
    const ORD_L = { reciente: (a, b) => String(b.creado).localeCompare(String(a.creado)) || b.valor - a.valor, antiguo: (a, b) => String(a.creado).localeCompare(String(b.creado)),
      valor: (a, b) => (b.valor || 0) - (a.valor || 0) };
    enLista.sort(ORD_L[f.lOrden] || ORD_L.reciente);
    const cuentaEt = Object.fromEntries(ETAPAS.map(([e]) => [e, sel.filter((r) => r.etapa === e).length]));
    const conOfv = todos.some((r) => r.ofv != null);
    const lista = enLista.slice(0, f.lMax);
    // Reporte por asesor (PDF y Excel de Negocios): todos los negocios creados en el periodo, con los filtros de la lista,
    // separados por asesor: los que tiene como propietario y los que acompaña como copropietario
    const reporte = () => {
      const fuente = enGrupo.filter(enPeriodo).filter((r) => (!f.coprop || coprop(r) === f.coprop) && (!f.etapa || paso(r, f.etapa)) && (!f.lEtapa || r.etapa === f.lEtapa)
        && (!busca || norm([r.nombre, r.empresa, r.ofv, r.propietario, r.copropietario, r.cartera, r.tipo].join(' ')).includes(busca)))
        .sort((a, b) => String(a.creado).localeCompare(String(b.creado)) || (b.valor || 0) - (a.valor || 0));
      const nombres = f.prop ? [f.prop] : [...new Set([...fuente.map(prop), ...fuente.map((r) => r.copropietario).filter(Boolean)])];
      const regionDe = (n) => regiones.get(norm(n)) || 'Sin asignar';
      nombres.sort((a, b) => GRUPOS.indexOf(regionDe(a)) - GRUPOS.indexOf(regionDe(b)) || a.localeCompare(b, 'es'));
      return nombres.map((a) => ({ a, g: regionDe(a), p: fuente.filter((r) => prop(r) === a), c: f.prop ? [] : fuente.filter((r) => r.copropietario === a) }))
        .filter((x) => x.p.length || x.c.length);
    };
    // Pestañas
    const PESTS = [['resumen', 'Resumen'], ['negocios', 'Negocios'], ['equipo', esAs && !['Líder', 'Asesor comercial'].includes(window.PotentaAuth.cargo()) ? 'Por asesor' : 'Equipo']];
    if (!PESTS.some(([kk]) => kk === f.pest)) f.pest = 'resumen';
    if (f.filtAbierto == null) f.filtAbierto = window.innerWidth > 640;
    const filtTxt = [periodoTxtF(), f.grupo !== 'Todos' ? grupoNombre(f.grupo) : '', f.prop, f.coprop && `copropietario ${f.coprop}`, f.etapa && `etapa ${NOMBRE[f.etapa]}`].filter(Boolean).join(' · ');

    const chip = (attr, val, on, label = val, dis = false) => `<button class="chip ${on ? 'on' : ''}" data-${attr}="${esc(val)}" ${dis ? 'disabled' : ''}>${esc(label)}</button>`;
    const et = f.etapa ? NOMBRE[f.etapa] : '';
    const quienTxt = [f.grupo !== 'Todos' && `grupo <b>${esc(grupoNombre(f.grupo))}</b>`, f.prop && `asesor <b>${esc(f.prop)}</b>`, f.coprop && `copropietario <b>${esc(f.coprop)}</b>`].filter(Boolean).join(', ') || 'todos los asesores';
    const periodoTxt = periodoTxtF();
    const act = data.generado ? new Date(data.generado).toLocaleString('es-EC', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
    const ordenSel = `<select data-orden style="width:auto">${[['n', 'Ordenar por negocios'], ['ped', 'Ordenar por % Pedido'], ['fac', 'Ordenar por % Facturación'], ['vped', 'Ordenar por valor en Pedido'], ['vfac', 'Ordenar por valor facturado'], ['nombre', 'Ordenar por nombre']].map(([v, l]) => `<option value="${v}" ${f.orden === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const colHoy = f.etapa ? `<th class="nosort num">En ${esc(et)}</th>` : '';
    const celHoy = (r) => (f.etapa ? `<td class="num"><b>${int(r.hoy)}</b></td>` : '');
    const sobreTxt = f.etapa ? `negocios que pasaron por <b>${esc(et)}</b>` : 'todos los negocios';

    root.innerHTML = `
      <div class="print-head">
        <img src="assets/potenta-icono.svg" alt="" width="34" height="37">
        <div><div class="ph-name">POTENTA</div><div class="ph-sub">Gestión HubSpot</div></div>
        <div class="ph-meta">Generado el ${esc(new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }))}</div>
      </div>
      <div class="page-head"><h1>${esAs ? 'Mis negocios HubSpot' : 'Gestión HubSpot'}</h1>
        <span class="muted head-actions" style="font-size:.85rem"><span class="no-print">Actualizado: ${esc(act)}</span> <button class="small-btn" id="h-pdf">⬇ Descargar PDF</button> <button class="small-btn" id="h-xls" title="Descargar todas las tablas de esta pantalla en Excel, con los filtros actuales">⬇ Excel</button></span></div>
      <p class="print-filtros"><span class="print-pest"></span><b>Creados en:</b> ${esc(periodoTxt)} · <b>Grupo:</b> ${esc(grupoNombre(f.grupo))} · <b>Asesor:</b> ${esc(f.prop || 'Todos')} · <b>Copropietario:</b> ${esc(f.coprop || 'Todos')} · <b>Etapa:</b> ${esc(et || 'Todas')}</p>

      <div class="c-fija no-print">
      <div class="c-pest" role="tablist">${PESTS.map(([kk, l]) => `<button role="tab" class="c-pest-b ${f.pest === kk ? 'on' : ''}" data-pest="${kk}" aria-selected="${f.pest === kk}">${l}</button>`).join('')}</div>
      <button class="c-pest-f small" hidden title="${esc(filtTxt)}">Filtros</button>
      </div>
      <details class="c-filt no-print" ${f.filtAbierto ? 'open' : ''}><summary><span class="c-filt-t">Filtros</span><span class="c-filt-r">${esc(filtTxt)}</span><span class="c-filt-x" aria-hidden="true"></span></summary>
      <div class="card filtros hs-filtros">
        <div class="frow"><span class="flabel">Grupo</span><div class="chips">${chip('grupo', 'Todos', f.grupo === 'Todos')}${GRUPOS.map((g) => chip('grupo', g, f.grupo === g, grupoNombre(g))).join('')}</div></div>
        <div class="frow"><span class="flabel">Asesor</span><select id="h-prop" style="max-width:320px"><option value="">Todos los asesores</option>${opcionesPorGrupo(props, f.prop)}</select></div>
        <div class="frow"><span class="flabel">Copropietario</span><select id="h-coprop" style="max-width:320px"><option value="">Todos los copropietarios</option>${opcionesPorGrupo(coprops.filter((p) => p !== SIN), f.coprop)}${coprops.includes(SIN) ? `<option ${f.coprop === SIN ? 'selected' : ''}>${esc(SIN)}</option>` : ''}</select>
          <button class="small" id="h-reset">Quitar filtros</button></div>
        <div class="frow"><span class="flabel">Etapa</span><div class="chips">${chip('etapa', '', !f.etapa, 'Todas')}${ABIERTAS.map((e) => chip('etapa', e, f.etapa === e, NOMBRE[e])).join('')}</div></div>
        <div class="frow"><span class="flabel">Creados en</span><div class="chips">${anios.map((a) => chip('anio', a, f.anio === a)).join('')}${chip('anio', 'todos', f.anio === 'todos', 'Todos los años')}</div></div>
        <div class="frow" ${f.anio === 'todos' ? 'hidden' : ''}><span class="flabel">Meses</span><div class="chips">${chip('mes', 'todo', !f.meses.length, 'Todo el año')}
          ${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => chip('mes', m, f.meses.includes(m), MESES[m - 1], !mesesDisp.includes(m))).join('')}</div></div>
        <p class="muted" style="margin:6px 0 0;font-size:.8rem">El grupo de cada negocio es el de su asesor (propietario) en SAP. El año y los meses son los de creación del negocio en HubSpot.${esAs ? ' Ves los negocios donde eres propietario o copropietario' + (['Líder', 'Asesor comercial'].includes(window.PotentaAuth.cargo()) ? ' y los de tu equipo' : '') + '.' : ''}</p>
      </div>
      </details>

      <div data-p="resumen">
      <div class="hs-grupos">${totGrupo.map((x) => `<button class="card hs-g" data-fgrupo="${esc(x.g)}" title="Ver solo ${esc(grupoNombre(x.g))}">
          <div class="hs-g-t"><b>${esc(grupoNombre(x.g))}</b><span class="muted">${int(x.n)} negocios</span></div>
          <div class="hs-g-f"><span><i class="s-ped"></i>Pedido</span><b>${money(x.vped)}</b><span class="muted">${int(x.ped)}</span></div>
          <div class="hs-g-f"><span><i class="s-fac"></i>Facturación</span><b>${money(x.vfac)}</b><span class="muted">${int(x.fac)}</span></div>
          <div class="hs-g-f hs-g-tot"><span>Total</span><b>${money(x.vped + x.vfac)}</b><span class="muted">${int(x.ped + x.fac)}</span></div>
        </button>`).join('')}${totGrupo.length > 1 ? `<div class="card hs-g hs-g-all">
          <div class="hs-g-t"><b>Todos</b><span class="muted">${int(totTodos.n)} negocios</span></div>
          <div class="hs-g-f"><span><i class="s-ped"></i>Pedido</span><b>${money(totTodos.vped)}</b><span class="muted">${int(totTodos.ped)}</span></div>
          <div class="hs-g-f"><span><i class="s-fac"></i>Facturación</span><b>${money(totTodos.vfac)}</b><span class="muted">${int(totTodos.fac)}</span></div>
          <div class="hs-g-f hs-g-tot"><span>Total</span><b>${money(totTodos.vped + totTodos.vfac)}</b><span class="muted">${int(totTodos.ped + totTodos.fac)}</span></div>
        </div>` : ''}</div>

      <p class="lead"><b>${esc(periodoTxt)}</b>, ${quienTxt}: ${f.etapa
        ? `<b>${int(k.n)}</b> negocios en la etapa <b>${esc(et)}</b>; <b>${int(k.ped)}</b> pasaron a Pedido (<b>${pct(k.pPed)}</b>) y <b>${int(k.fac)}</b> a Facturación (<b>${pct(k.pFac)}</b>).`
        : `<b>${int(k.n)}</b> negocios; <b>${int(k.ped)}</b> están en Pedido (<b>${pct(k.pPed)}</b>) y <b>${int(k.fac)}</b> en Facturación (<b>${pct(k.pFac)}</b>).`}</p>

      <div class="kpis">
        ${f.etapa
          ? `<div class="card kpi"><div class="label">Total en ${esc(et)}</div><div class="value">${int(k.n)}</div><div class="sub">${money(k.v)} en total</div></div>`
          : `<div class="card kpi"><div class="label">Negocios</div><div class="value">${int(k.n)}</div><div class="sub">${money(k.v)} en total</div></div>`}
        <div class="card kpi"><div class="label">A Pedido</div><div class="value">${pct(k.pPed)}</div><div class="sub">${int(k.ped)} negocios · ${money(k.vped)}</div></div>
        <div class="card kpi"><div class="label">A Facturación</div><div class="value">${pct(k.pFac)}</div><div class="sub">${int(k.fac)} negocios · ${money(k.vfac)}</div></div>
        <div class="card kpi"><div class="label">Perdidos</div><div class="value">${pct(k.pl)}</div><div class="sub">${int(k.l)} negocios · ${int(k.a)} siguen abiertos</div></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-head"><h2>Negocios por etapa · ${esc(periodoTxt)}</h2><span class="sleg"><i class="s-ped"></i>Pedido <i class="s-fac"></i>Facturación</span></div>
        <p class="muted" style="margin-top:0;font-size:.85rem"><b>Total</b>: negocios creados en <b>${esc(periodoTxt)}</b> que estuvieron en cada etapa, según los filtros. De ellos, cuántos pasaron a <b>Pedido</b> y a <b>Facturación</b>; los porcentajes se calculan sobre ese total. Toca una etapa para filtrar.</p>
        <div class="table-wrap flat scroll"><table>
          <thead><tr><th class="nosort">Etapa</th><th class="nosort num">Total</th><th class="nosort num">Valor</th><th class="nosort num">Pedido</th><th class="nosort num">% Pedido</th><th class="nosort num">Facturación</th><th class="nosort num">% Facturación</th><th class="nosort" style="min-width:110px"></th></tr></thead>
          <tbody>${filasEtapa.map((x) => `<tr${f.etapa === x.e ? ' class="sel"' : ''}><td>${x.c ? `<a href="#hubspot" data-fetapa="${x.e}"><b>${esc(x.n)}</b></a>` : `<b>${esc(x.n)}</b>`}</td>
            ${x.c ? `<td class="num"><b>${int(x.c.n)}</b></td><td class="num">${money(x.c.v)}</td><td class="num">${int(x.c.ped)}</td><td class="num"><b>${pct(x.c.pPed)}</b></td><td class="num">${int(x.c.fac)}</td><td class="num"><b>${pct(x.c.pFac)}</b></td>
              <td><div class="sbar" title="${pct(x.c.pPed)} Pedido · ${pct(x.c.pFac)} Facturación"><span class="s-ped" style="width:${x.c.pPed || 0}%"></span><span class="s-fac" style="width:${x.c.pFac || 0}%"></span></div></td>`
              : `<td class="num"><b>${int(x.hoy)}</b></td><td class="num">${money(x.vhoy)}</td><td colspan="5"></td>`}</tr>`).join('')}</tbody>
        </table></div>
        <p class="muted" style="margin:10px 0 0;font-size:.85rem"><b>Pedido → Facturación:</b> de ${int(llegaronPedido.length)} negocios que llegaron a Pedido, <b>${int(aFact)}</b> pasaron a Facturación (<b>${pct(div(aFact, llegaronPedido.length))}</b>).</p>
      </div>
      </div>

      <div class="card" data-p="negocios" style="margin-bottom:16px">
        <div class="hs-ltool">
          <input type="search" id="h-busca" placeholder="Buscar negocio, empresa, OFV o asesor…" value="${esc(f.lBusca)}" aria-label="Buscar">
          <select id="h-lorden" style="width:auto" aria-label="Orden">${[['reciente', 'Más recientes'], ['antiguo', 'Más antiguos'], ['valor', 'Mayor valor']].map(([v, l]) => `<option value="${v}" ${f.lOrden === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div>
        <div class="chips hs-lchips">${chip('let', '', !f.lEtapa, `Todas · ${int(sel.length)}`)}${ETAPAS.filter(([e]) => cuentaEt[e]).map(([e, n]) => chip('let', e, f.lEtapa === e, `${n} · ${int(cuentaEt[e])}`)).join('')}</div>
        <p class="muted hs-lres">${int(enLista.length)} negocios${f.etapa ? ` de la etapa <b>${esc(et)}</b>` : ''} · <b>${money(enLista.reduce((x, r) => x + (r.valor || 0), 0))}</b>${conOfv ? ` · ${int(enLista.filter((r) => r.ofv).length)} con OFV de SAP` : ''}. Toca un negocio para ver su detalle${conOfv ? ' y sus ofertas de venta' : ''}.</p>
        <div class="table-wrap flat"><table class="c-resp hs-lista">
          <thead><tr><th class="nosort">Negocio</th><th class="nosort">Creado</th><th class="nosort">Asesor</th><th class="nosort">Cartera</th><th class="nosort">Tipo</th><th class="nosort">Etapa</th>${conOfv ? '<th class="nosort">OFV SAP</th>' : ''}<th class="nosort num">Valor</th></tr></thead>
          <tbody>${lista.map((r) => `<tr data-neg="${esc(r.id)}" tabindex="0">
            <td><div class="hs-nom">${esc(r.nombre || `Negocio ${r.id}`)}</div>${r.empresa ? `<div class="muted hs-emp">${esc(r.empresa)}</div>` : ''}</td>
            <td>${esc(fdia(r.creado))}</td>
            <td>${esc(prop(r))}${r.copropietario ? `<div class="muted hs-emp">+ ${esc(r.copropietario)}</div>` : ''}</td>
            <td>${esc(r.cartera || '—')}</td><td>${esc(r.tipo || '—')}</td><td>${badgeEt(r.etapa)}</td>
            ${conOfv ? `<td class="hs-ofvs">${r.ofv ? esc(String(r.ofv).split(' ').join(', ')) : '<span class="muted">—</span>'}</td>` : ''}
            <td class="num"><b>${money(r.valor)}</b></td></tr>`).join('') || `<tr><td colspan="8" class="empty">Ningún negocio con estos filtros.</td></tr>`}</tbody>
        </table></div>
        ${enLista.length > lista.length ? `<p class="no-print" style="margin:10px 0 0"><button class="small" id="h-lmas">Mostrar ${int(Math.min(200, enLista.length - lista.length))} más (de ${int(enLista.length)})</button></p>` : ''}
      </div>

      <div data-p="equipo">
      ${f.grupo === 'Todos' && !f.prop ? `<div class="card" style="margin-bottom:16px">
        <h2>Por grupo</h2>
        <p class="muted" style="margin-top:0;font-size:.85rem">Sobre ${sobreTxt}. Toca un grupo para filtrar.</p>
        <div class="table-wrap flat scroll"><table>
          <thead><tr><th class="nosort">Grupo</th>${colHoy}<th class="nosort num">Negocios</th>${cabConv}<th class="nosort num">Valor pedido</th><th class="nosort num">Valor facturado</th></tr></thead>
          <tbody>${porGrupo.map((r) => `<tr><td><a href="#hubspot" data-fgrupo="${esc(r.nombre)}"><b>${esc(grupoNombre(r.nombre))}</b></a></td>${celHoy(r)}<td class="num">${int(r.n)}</td>${celdasConv(r)}<td class="num">${money(r.vped)}</td><td class="num">${money(r.vfac)}</td></tr>`).join('') || '<tr><td colspan="12" class="empty">Sin negocios con estos filtros.</td></tr>'}</tbody>
        </table></div>
      </div>` : ''}

      <div class="card" style="margin-bottom:16px">
        <div class="card-head"><h2>Por asesor</h2>${ordenSel}</div>
        <p class="muted" style="margin-top:0;font-size:.85rem">Asesor = propietario del negocio, separados en Costa, Sierra y Sin región ${esAs ? '' : '(los que aún no tienen grupo: asígnalos en Usuarios → Grupo de cada asesor)'}. Sobre ${sobreTxt}. Toca un nombre para filtrar.</p>
        <div class="table-wrap flat scroll print-full"><table>
          <thead><tr><th class="nosort">Asesor</th>${colHoy}<th class="nosort num">Negocios</th>${cabConv}<th class="nosort num">Valor pedido</th><th class="nosort num">Valor facturado</th></tr></thead>
          <tbody>${bloquesProp.map((b) => `<tr class="grupo-row"><td><b>${esc(grupoNombre(b.g))}</b> <span class="muted">· ${b.xs.length} ${b.xs.length === 1 ? 'asesor' : 'asesores'}</span></td>${celHoy(b)}<td class="num">${int(b.n)}</td>${celdasConv(b)}<td class="num">${money(b.vped)}</td><td class="num">${money(b.vfac)}</td></tr>`
            + b.xs.map((r) => `<tr><td style="padding-left:22px"><a href="#hubspot" data-fprop="${esc(r.nombre)}"><b>${esc(r.nombre)}</b></a></td>${celHoy(r)}<td class="num">${int(r.n)}</td>${celdasConv(r)}<td class="num">${money(r.vped)}</td><td class="num">${money(r.vfac)}</td></tr>`).join('')).join('') || '<tr><td colspan="12" class="empty">Sin negocios con estos filtros.</td></tr>'}</tbody>
        </table></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-head"><h2>Por copropietario</h2>${ordenSel}</div>
        <p class="muted" style="margin-top:0;font-size:.85rem">Separados en Costa, Sierra y Sin región según la región del copropietario. Sobre ${sobreTxt}. <b>Comparte con</b>: de qué asesor son los negocios que acompaña y cuántos de cada uno. Toca un nombre para filtrar.</p>
        <div class="table-wrap flat scroll print-full"><table>
          <thead><tr><th class="nosort">Copropietario</th>${colHoy}<th class="nosort num">Negocios</th><th class="nosort" style="min-width:220px">Comparte con</th>${cabConv}<th class="nosort num">Valor pedido</th><th class="nosort num">Valor facturado</th></tr></thead>
          <tbody>${bloquesCoprop.map((b) => (b.g === SIN ? '' : `<tr class="grupo-row"><td><b>${esc(grupoNombre(b.g))}</b> <span class="muted">· ${b.xs.length} ${b.xs.length === 1 ? 'copropietario' : 'copropietarios'}</span></td>${celHoy(b)}<td class="num">${int(b.n)}</td><td></td>${celdasConv(b)}<td class="num">${money(b.vped)}</td><td class="num">${money(b.vfac)}</td></tr>`)
            + b.xs.map((r) => `<tr><td${b.g === SIN ? '' : ' style="padding-left:22px"'}><a href="#hubspot" data-fcoprop="${esc(r.nombre)}"><b>${esc(r.nombre)}</b></a></td>${celHoy(r)}<td class="num">${int(r.n)}</td><td style="font-size:.85rem">${comparte(r.rs)}</td>${celdasConv(r)}<td class="num">${money(r.vped)}</td><td class="num">${money(r.vfac)}</td></tr>`).join('')).join('') || '<tr><td colspan="13" class="empty">Sin negocios con estos filtros.</td></tr>'}</tbody>
        </table></div>
      </div>

      </div>

      <div class="hs-rep" aria-hidden="true"></div>
      <div class="hs-panel-fondo" hidden></div>
      <aside class="hs-panel" hidden aria-label="Detalle del negocio"></aside>`;

    // Eventos
    const rerender = () => render(root);
    const arriba = () => root.scrollIntoView({ behavior: 'smooth' });
    $('#h-prop', root).onchange = (e) => { f.prop = e.target.value; f.coprop = ''; rerender(); };
    $('#h-coprop', root).onchange = (e) => { f.coprop = e.target.value; rerender(); };
    $('#h-reset', root).onclick = () => { Object.assign(f, { grupo: 'Todos', meses: [], prop: '', coprop: '', etapa: '', lEtapa: '', lBusca: '', lMax: 100 }); rerender(); };
    $$('[data-grupo]', root).forEach((b) => b.onclick = () => { f.grupo = b.dataset.grupo; f.prop = ''; f.coprop = ''; rerender(); });
    $$('[data-etapa]', root).forEach((b) => b.onclick = () => { f.etapa = b.dataset.etapa; rerender(); });
    $$('[data-anio]', root).forEach((b) => b.onclick = () => { f.anio = b.dataset.anio === 'todos' ? 'todos' : Number(b.dataset.anio); f.meses = []; rerender(); });
    $$('[data-mes]', root).forEach((b) => b.onclick = () => {
      if (b.dataset.mes === 'todo') f.meses = [];
      else { const m = Number(b.dataset.mes); f.meses = f.meses.includes(m) ? f.meses.filter((x) => x !== m) : [...f.meses, m].sort((a, c) => a - c); }
      if (f.meses.length === mesesDisp.length) f.meses = [];
      rerender();
    });
    $$('[data-orden]', root).forEach((s) => s.onchange = (e) => { f.orden = e.target.value; rerender(); });
    $$('[data-fetapa]', root).forEach((a) => a.onclick = (e) => { e.preventDefault(); f.etapa = a.dataset.fetapa; rerender(); arriba(); });
    $$('[data-fgrupo]', root).forEach((a) => a.onclick = (e) => { e.preventDefault(); f.grupo = a.dataset.fgrupo; f.prop = ''; f.coprop = ''; rerender(); arriba(); });
    $$('[data-fprop]', root).forEach((a) => a.onclick = (e) => { e.preventDefault(); f.prop = a.dataset.fprop; f.coprop = ''; rerender(); arriba(); });
    $$('[data-fcoprop]', root).forEach((a) => a.onclick = (e) => { e.preventDefault(); f.coprop = a.dataset.fcoprop; rerender(); arriba(); });
    // Pestañas (mismo estilo que Comercial) y botón Filtros cuando los filtros quedan fuera de la vista
    const verPest = () => {
      $$('[data-p]', root).forEach((el) => el.classList.toggle('c-oculta', el.dataset.p !== f.pest));
      $$('.c-pest-b', root).forEach((b) => { const on = b.dataset.pest === f.pest; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    };
    verPest();
    const tb = document.querySelector('.topbar'), fija = $('.c-fija', root), dF = $('.c-filt', root), bF = $('.c-pest-f', root);
    if (tb && fija) fija.style.top = `${tb.offsetHeight}px`;
    $$('.c-pest-b', root).forEach((b) => b.onclick = () => {
      if (f.pest === b.dataset.pest) return;
      f.pest = b.dataset.pest; verPest();
      const cab = $('.page-head', root), y = cab ? cab.offsetTop + cab.offsetHeight - (tb ? tb.offsetHeight : 0) : 0;
      if (window.scrollY > y) window.scrollTo({ top: y });
    });
    dF.addEventListener('toggle', () => { f.filtAbierto = dF.open; });
    bF.onclick = () => { dF.open = true; window.scrollTo({ top: Math.max(0, dF.getBoundingClientRect().top + window.scrollY - (tb ? tb.offsetHeight : 0) - fija.offsetHeight - 8) }); };
    if (window.__hFijaScroll) window.removeEventListener('scroll', window.__hFijaScroll);
    window.__hFijaScroll = () => { if (!document.body.contains(dF)) { window.removeEventListener('scroll', window.__hFijaScroll); return; } bF.hidden = dF.getBoundingClientRect().bottom > fija.getBoundingClientRect().bottom; };
    window.addEventListener('scroll', window.__hFijaScroll, { passive: true });
    // En el celular las tablas se ven como tarjetas: cada celda lleva el nombre de su columna
    $$('table.c-resp', root).forEach((t) => {
      const ths = $$('thead th', t).map((h) => h.textContent.trim());
      $$('tbody tr', t).forEach((tr) => { let i = 0; [...tr.children].forEach((td) => { if (i > 0 && ths[i] && td.colSpan === 1) td.dataset.l = ths[i]; i += td.colSpan || 1; }); });
    });
    // Lista de negocios
    const busq = $('#h-busca', root);
    let tBusca = null;
    busq.oninput = () => { clearTimeout(tBusca); tBusca = setTimeout(() => { f.lBusca = busq.value; f.lMax = 100; const pos = busq.selectionStart; rerender(); const nb = $('#h-busca', root); nb.focus(); try { nb.setSelectionRange(pos, pos); } catch {} }, 250); };
    $('#h-lorden', root).onchange = (e) => { f.lOrden = e.target.value; rerender(); };
    $$('[data-let]', root).forEach((b) => b.onclick = () => { f.lEtapa = b.dataset.let; f.lMax = 100; rerender(); });
    const lmas = $('#h-lmas', root); if (lmas) lmas.onclick = () => { f.lMax += 200; rerender(); };
    $$('tr[data-neg]', root).forEach((tr) => {
      tr.onclick = () => abrirNegocio(root, data, tr.dataset.neg);
      tr.onkeydown = (e) => { if (e.key === 'Enter') abrirNegocio(root, data, tr.dataset.neg); };
    });
    const infoXls = () => [`Gestión HubSpot · descargado el ${new Date().toLocaleString('es-EC')}`, `Datos actualizados: ${act}`, (root.querySelector('.print-filtros') || {}).textContent || ''];
    $('#h-xls', root).onclick = () => {
      if (f.pest !== 'negocios') { window.PotentaExcel.desdePantalla(root, `Gestion HubSpot Potenta - ${periodoTxt}`, infoXls()); return; }
      // Negocios: una hoja por asesor (propietario y copropietario), una con todos y otra con las líneas de las OFV de SAP
      const R = reporte(), B = 1, N = 2;
      const CAMPOS = [['Fecha de creación', (r) => r.creado || ''], ['Nombre del negocio', (r) => r.nombre || ''], ['Empresa', (r) => r.empresa || ''],
        ['Propietario', (r) => prop(r)], ['Copropietario', (r) => r.copropietario || ''], ['Grupo', (r) => grupoNombre(grupoDe(r))], ['Cartera', (r) => r.cartera || ''],
        ['Tipo de negocio', (r) => r.tipo || ''], ['Etapa', (r) => NOMBRE[r.etapa] || r.etapa], ['Entró a Seguimiento', (r) => r.fseg || ''], ['A Pedido', (r) => r.fped || ''],
        ['A Facturación', (r) => r.ffac || ''], ['Fecha de cierre (perdido)', (r) => (r.etapa === 'L' ? r.cierre || r.fper || '' : '')], ['Último contacto', (r) => r.ucont || ''], ['Última actividad', (r) => r.uact || ''], ['Motivo pérdida (SAP)', (r) => r.motivo || ''],
        ['OFV SAP', (r) => String(r.ofv || '').split(' ').filter(Boolean).join(', ')], ['Empresa SAP', (r) => BASES[r.base] || r.base || ''],
        ['Valor ($)', (r) => Number(r.valor) || 0], ['Última nota', (r) => r.nota || ''], ['Enlace HubSpot', (r) => linkHs(r.id)]];
      const cab = CAMPOS.map(([l]) => ({ v: l, s: B }));
      const fila = (r) => CAMPOS.map(([, fn]) => { const v = fn(r); return typeof v === 'number' ? { v, s: N } : v; });
      const resumen = [[{ v: 'Potenta · Negocios por asesor', s: 1 }], ...infoXls().map((l) => [l]), [],
        ['Asesor', 'Grupo', 'Negocios (propietario)', 'Valor', 'En Pedido ($)', 'En Facturación ($)', 'Perdidos', 'Abiertos', 'Como copropietario'].map((v) => ({ v, s: B })),
        ...R.map((x) => { const c = conv(x.p); const r2 = (n) => Math.round(n * 100) / 100; return [x.a, grupoNombre(x.g), x.p.length, r2(c.v), r2(c.vped), r2(c.vfac), c.l, c.a, x.c.length]; })];
      const todosN = [...new Map(R.flatMap((x) => [...x.p, ...x.c]).map((r) => [r.id, r])).values()];
      const ids = new Set(todosN.map((r) => String(r.id))), porId = new Map(todosN.map((r) => [String(r.id), r]));
      const lineas = (data.ofv || []).filter((l) => ids.has(String(l.neg)));
      // Hoja de cada asesor: por mes de creación, sus negocios como propietario y como copropietario, con formato y filtros
      const CX = [['Fecha de creación', (r) => r.creado || ''], ['Nombre del negocio', (r) => r.nombre || ''], ['Empresa', (r) => r.empresa || ''], ['Propietario', (r) => prop(r)],
        ['Copropietario', (r) => r.copropietario || ''], ['Cartera', (r) => r.cartera || ''], ['Tipo de negocio', (r) => r.tipo || ''], ['Etapa del negocio', (r) => NOMBRE[r.etapa] || r.etapa || ''],
        ['Fecha de cierre', (r) => (r.etapa === 'L' ? r.cierre || r.fper || '' : '')], ['OFV SAP', (r) => String(r.ofv || '').split(' ').filter(Boolean).join(', ')],
        ['Último contacto', (r) => r.ucont || ''], ['Última actividad', (r) => r.uact || ''], ['Motivo pérdida (SAP)', (r) => r.motivo || ''], ['Última nota', (r) => r.nota || ''], ['Valor', (r) => Number(r.valor) || 0]];
      const NC = CX.length, ULT = String.fromCharCode(64 + NC), ETS = { L: 18, F: 19, W: 20, N: 21, C: 22, S: 23 };
      const hojaAsesor = (x) => {
        const filas = [], combinar = [], tablas = [], alto = {};
        const linea = (txt, st, h) => { filas.push([{ v: txt, s: st }, ...Array(NC - 1).fill({ v: '', s: st })]); combinar.push(`A${filas.length}:${ULT}${filas.length}`); if (h) alto[filas.length] = h; };
        linea(`ANÁLISIS ${x.a.toUpperCase()} — ${periodoTxt}`, 6, 28); filas.push([]);
        const meses = [...new Set([...x.p, ...x.c].map((r) => String(r.creado || '').slice(0, 7)))].filter(Boolean).sort();
        for (const mm of meses) {
          linea(`${MESES_L[Number(mm.slice(5, 7)) - 1].toUpperCase()} ${mm.slice(0, 4)} — PROPIETARIO / COPROPIETARIO`, 7, 24);
          for (const [tit, rs] of [['PROPIETARIO', x.p], ['COPROPIETARIO', x.c]]) {
            const xs = rs.filter((r) => String(r.creado || '').startsWith(mm));
            if (!xs.length) continue;
            linea(`${tit} (${xs.length} ${xs.length === 1 ? 'negocio' : 'negocios'})`, 8, 20);
            filas.push(CX.map(([l], k) => ({ v: l, s: k === NC - 1 ? 10 : 9 }))); const ini = filas.length; alto[ini] = 22;
            xs.forEach((r, i) => { const z = i % 2 === 1; filas.push(CX.map(([l, fn], k) => { const v = fn(r);
              return k === NC - 1 ? { v, s: z ? 14 : 13 } : l === 'Etapa del negocio' ? { v, s: ETS[r.etapa] || 24 } : { v, s: z ? 12 : 11 }; })); });
            tablas.push({ ref: `A${ini}:${ULT}${filas.length}` });
            filas.push([{ v: 'Total general', s: 15 }, ...Array(NC - 2).fill({ v: '', s: 17 }), { v: Math.round(xs.reduce((t, r) => t + (r.valor || 0), 0) * 100) / 100, s: 16 }]); alto[filas.length] = 20;
            filas.push([]);
          }
        }
        return { nombre: x.a, filas, combinar, tablas, alto, congelar: false, anchos: [14, 44, 30, 18, 18, 9, 18, 17, 13, 18, 16, 16, 18, 48, 13] };
      };
      const hojas = [...R.map(hojaAsesor), { nombre: 'Resumen', filas: resumen }, { nombre: 'Todos los negocios', filas: [cab, ...todosN.map(fila)] }];
      if (lineas.length) hojas.push({ nombre: 'Líneas OFV SAP', filas: [['Negocio', 'Propietario', 'OFV', 'Empresa SAP', 'Fecha SAP', 'Estado', 'Cliente', 'Cartera', 'Destino', 'Elaborado por', 'Propietario CRM (SAP)', 'Soporte técnico', 'Referencia', 'Descripción', 'Marca', 'Cantidad', 'Subtotal ($)'].map((v) => ({ v, s: B })),
        ...lineas.map((l) => { const r = porId.get(String(l.neg)) || {}; return [r.nombre || '', prop(r), l.doc, BASES[l.base] || l.base || '', l.fecha || '', l.estado || '', l.cliente || '', l.cartera || '', l.destino || '', l.elaboro || '', l.propcrm || '', l.soporte || '', l.ref || '', l.desc || '', l.marca || '', Number(l.cant) || 0, { v: Number(l.subtotal) || 0, s: N }]; })] });
      window.PotentaExcel.descargar(`HubSpot Negocios por asesor - ${f.prop || 'todos'} - ${periodoTxt}`, hojas);
    };
    $('#h-pdf', root).onclick = () => {
      // Igual que el dashboard comercial: tema claro y nombre de archivo con el periodo
      const html = document.documentElement, tema = html.getAttribute('data-theme'), titulo = document.title;
      html.setAttribute('data-theme', 'light');
      // Solo se imprime la pestaña abierta: su nombre va en el encabezado y en el nombre del archivo
      const pest = ($('.c-pest-b.on', root) || {}).textContent || '';
      $('.print-pest', root).innerHTML = pest ? `<b>Sección:</b> ${esc(pest)} · ` : '';
      document.title = `Gestion HubSpot Potenta - ${pest ? `${pest} - ` : ''}${periodoTxt}`.replace(/[\\/:*?"<>|]/g, '-');
      // Negocios: en lugar de la lista de la pantalla, el detalle completo por asesor, en hoja horizontal
      const repEl = $('.hs-rep', root);
      let hoja = null;
      if (f.pest === 'negocios') {
        const R = reporte();
        const filaP = (r, otro) => `<tr><td>${esc(r.creado || '')}</td><td><div class="hs-nom">${esc(r.nombre || `Negocio ${r.id}`)}</div>${r.empresa ? `<div class="hs-emp">${esc(r.empresa)}</div>` : ''}${r.nota ? `<div class="hs-rep-nota">Nota: ${esc(r.nota.replace(/\s+/g, ' ').slice(0, 220))}${r.nota.length > 220 ? '…' : ''}</div>` : ''}</td>
          <td>${esc(otro(r) || '—')}</td><td>${esc(r.cartera || '—')}</td><td>${esc(r.tipo || '—')}</td><td>${esc(NOMBRE[r.etapa] || '')}</td><td>${esc(r.etapa === 'L' ? r.cierre || r.fper || '' : '') || '—'}</td>
          <td>${esc(String(r.ofv || '').split(' ').filter(Boolean).join(', ') || '—')}</td><td class="num"><b>${money(r.valor)}</b></td></tr>`;
        const tab = (tit, rs, otroTit, otro) => (rs.length ? `<h4>${tit} (${int(rs.length)} negocios · ${money(rs.reduce((x, r) => x + (r.valor || 0), 0))})</h4>
          <table class="mini hs-rep-t"><thead><tr><th>Creado</th><th>Negocio</th><th>${otroTit}</th><th>Cartera</th><th>Tipo</th><th>Etapa</th><th>Cierre</th><th>OFV SAP</th><th class="num">Valor</th></tr></thead>
          <tbody>${rs.map((r) => filaP(r, otro)).join('')}<tr class="grupo-row"><td colspan="8"><b>Total</b></td><td class="num"><b>${money(rs.reduce((x, r) => x + (r.valor || 0), 0))}</b></td></tr></tbody></table>` : '');
        repEl.innerHTML = R.map((x) => { const c = conv(x.p); return `<section class="hs-rep-a">
          <h3>${esc(x.a)} <span>· ${esc(grupoNombre(x.g))} · ${int(x.p.length)} negocios como propietario${x.c.length ? ` · ${int(x.c.length)} como copropietario` : ''}</span></h3>
          <p class="hs-rep-k">Valor ${money(c.v)} · Pedido ${money(c.vped)} (${int(c.ped)}) · Facturación ${money(c.vfac)} (${int(c.fac)}) · Perdidos ${int(c.l)} · Abiertos ${int(c.a)}</p>
          ${[...new Set([...x.p, ...x.c].map((r) => String(r.creado || '').slice(0, 7)))].filter(Boolean).sort().map((mm) => `<div class="hs-rep-mes">${esc(MESES_L[Number(mm.slice(5, 7)) - 1].toUpperCase())} ${mm.slice(0, 4)} — PROPIETARIO / COPROPIETARIO</div>
            ${tab('Propietario', x.p.filter((r) => String(r.creado).startsWith(mm)), 'Copropietario', (r) => r.copropietario)}${tab('Copropietario', x.c.filter((r) => String(r.creado).startsWith(mm)), 'Propietario', prop)}`).join('')}
        </section>`; }).join('') || '<p>Ningún negocio con estos filtros.</p>';
        root.classList.add('hs-rep-on');
        hoja = document.createElement('style'); hoja.textContent = '@page { size: A4 landscape; margin: 10mm; }'; document.head.appendChild(hoja);
        document.title = `HubSpot Negocios por asesor - ${f.prop || 'todos'} - ${periodoTxt}`.replace(/[\\/:*?"<>|]/g, '-');
      }
      const fin = () => { if (tema == null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', tema); document.title = titulo; window.removeEventListener('afterprint', fin);
        root.classList.remove('hs-rep-on'); repEl.innerHTML = ''; if (hoja) hoja.remove(); };
      window.addEventListener('afterprint', fin);
      setTimeout(() => window.print(), 50);
    };
  }

  // ---------- Panel lateral con el detalle de un negocio y sus ofertas de venta (OFV) de SAP ----------
  const usd2 = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money2 = (n) => usd2.format(Number(n) || 0);
  const BASES = { IP: 'INSTRUPROCESOS S.A', ST: 'SENSORTECSA S.A' };
  function cerrarNegocio(root) {
    const p = $('.hs-panel', root), fo = $('.hs-panel-fondo', root);
    if (!p || p.hidden) return;
    p.hidden = true; fo.hidden = true; document.body.classList.remove('hs-bloqueo');
    const vuelve = p.dataset.desde && $(`tr[data-neg="${CSS.escape(p.dataset.desde)}"]`, root);
    if (vuelve) vuelve.focus({ preventScroll: true });
  }
  function abrirNegocio(root, data, id) {
    const r = (data.negocios || []).find((x) => String(x.id) === String(id));
    const p = $('.hs-panel', root), fo = $('.hs-panel-fondo', root);
    if (!r || !p) return;
    const lineas = (data.ofv || []).filter((l) => String(l.neg) === String(id));
    const docs = [];
    lineas.forEach((l) => { let d = docs.find((x) => String(x.doc) === String(l.doc)); if (!d) { d = { doc: l.doc, ls: [], ...l }; docs.push(d); } d.ls.push(l); });
    const dato = (l, v, cls = '') => `<div class="hs-d ${cls}"><div class="hs-d-l">${l}</div><div class="hs-d-v">${v}</div></div>`;
    const sinOfv = r.ofv ? `<p class="muted">OFV de SAP: <b>${esc(String(r.ofv).split(' ').join(', '))}</b>. El detalle de sus líneas llega con la próxima sincronización.</p>`
      : '<p class="muted hs-vacio">Este negocio no tiene ofertas de venta de SAP unidas. Se unen cuando el «Código seguimiento» de la OFV es el nombre del negocio (o su código V/W/C/LL o EX).</p>';
    p.dataset.desde = String(id);
    p.innerHTML = `
      <div class="hs-p-head">
        <div class="hs-p-tit">
          <div class="hs-p-tags"><span class="hs-tag">Detalle del negocio</span>${badgeEt(r.etapa)}</div>
          <h2>${esc(r.nombre || `Negocio ${r.id}`)}</h2>
          <div class="muted">${r.empresa ? `${esc(r.empresa)} · ` : ''}Creado el ${esc(fdia(r.creado))}</div>
        </div>
        <div class="hs-p-acc"><a class="small-btn" href="${linkHs(r.id)}" target="_blank" rel="noopener">HubSpot ↗</a><button class="icon hs-p-x" title="Cerrar" aria-label="Cerrar">✕</button></div>
      </div>
      <div class="hs-p-body">
        <div class="hs-p-datos">
          ${dato('Valor HubSpot', `<b>${money2(r.valor)}</b>`, 'big')}${dato('Propietario', esc(prop(r)))}${dato('Copropietario', esc(r.copropietario || '—'))}
          ${dato('Tipo de negocio', esc(r.tipo || '—'))}${dato('Fecha de cierre', r.etapa === 'L' ? esc(fdia(r.cierre || r.fper)) : '<span class="muted">Solo en Perdido</span>')}${dato('Cartera', esc(r.cartera || '—'))}
          ${dato('Entró a Seguimiento', esc(fdia(r.fseg)))}${dato('A Pedido', esc(fdia(r.fped)))}${dato('A Facturación', esc(fdia(r.ffac)))}
        </div>
        <h3 class="hs-p-h3">Ofertas de venta (SAP)</h3>
        ${docs.length ? docs.map((d) => `<section class="hs-ofv">
          <div class="hs-ofv-h">
            <div><div><b>OFV #${esc(d.doc)}</b> ${d.base ? `<span class="hs-chip">${esc(BASES[d.base] || d.base)}</span>` : ''} <span class="hs-chip ${d.estado === 'Abierta' ? 'ab' : 'ce'}">${esc(d.estado || '—')}</span></div>
              <div class="hs-ofv-sub">${esc(d.cliente)}${d.fecha ? ` · Fecha SAP: ${esc(fdia(d.fecha))}` : ''}</div></div>
            <div class="hs-ofv-tot"><span>Total OFV</span><b>${money2(d.ls.reduce((x, l) => x + (Number(l.subtotal) || 0), 0))}</b></div>
          </div>
          <div class="hs-p-datos hs-ofv-d">
            ${dato('Cartera / destino', esc([d.cartera, d.destino].filter(Boolean).join(' · ') || '—'))}${dato('Elaborado por', esc(d.elaboro || '—'))}${dato('Propietario CRM (SAP)', esc(d.propcrm || '—'))}
            ${dato('Soporte técnico', esc(d.soporte || '—'))}${dato('Motivo pérdida (SAP)', esc(r.motivo || '—'))}
          </div>
          <div class="table-wrap flat"><table class="mini hs-ofv-t c-resp"><thead><tr><th class="nosort">Referencia</th><th class="nosort">Descripción</th><th class="nosort">Marca</th><th class="nosort num">Cant.</th><th class="nosort num">Subtotal</th></tr></thead>
            <tbody>${d.ls.map((l) => `<tr><td class="hs-ref">${esc(l.ref)}</td><td>${esc(l.desc)}</td><td>${esc(l.marca || '—')}</td><td class="num">${int(l.cant)}</td><td class="num"><b>${money2(l.subtotal)}</b></td></tr>`).join('')}</tbody></table></div>
        </section>`).join('') : sinOfv}
        <h3 class="hs-p-h3">Última nota (HubSpot)</h3>
        <div class="hs-nota">${r.nota ? esc(r.nota).replace(/\n/g, '<br>') : '<span class="muted">Sin notas registradas.</span>'}</div>
      </div>`;
    // En el celular las líneas de la OFV se ven como tarjetas
    $$('table.c-resp', p).forEach((t) => { const ths = $$('thead th', t).map((h) => h.textContent.trim()); $$('tbody tr', t).forEach((tr) => [...tr.children].forEach((td, i) => { if (i > 0) td.dataset.l = ths[i]; })); });
    p.hidden = false; fo.hidden = false; p.scrollTop = 0;
    document.body.classList.add('hs-bloqueo');
    $('.hs-p-x', p).onclick = () => cerrarNegocio(root);
    fo.onclick = () => cerrarNegocio(root);
    $('.hs-p-x', p).focus({ preventScroll: true });
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const p = document.querySelector('.hs-panel:not([hidden])'); if (p) cerrarNegocio(p.parentElement); } });

  window.renderHubspot = (root) => render(root);
  // Resumen para las alertas del dashboard comercial: abiertos hoy, pedidos esperados y estancados (+60 días)
  window.resumenHubspot = (data, { region = 'Todas', asesor = '' } = {}) => {
    const todos = data?.negocios || [];
    if (!todos.length) return null;
    const regiones = mapaRegiones(data);
    const rows = todos.filter((r) => (region === 'Todas' || (regiones.get(norm(r.propietario)) || 'Sin asignar') === region) && (!asesor || norm(r.propietario) === norm(asesor)));
    const tasas = tasasPara(rows, todos);
    const ab = rows.filter((r) => ABIERTAS.includes(r.etapa));
    const hoy = new Date().toISOString().slice(0, 10);
    const est = ab.filter((r) => (dias(desdeDe(r), hoy) ?? 0) > 60);
    const val = (rs) => rs.reduce((x, r) => x + (r.valor || 0), 0);
    return { abiertos: ab.length, v: val(ab), esp: ab.reduce((x, r) => x + (r.valor || 0) * (tasas[r.etapa].t || 0), 0), est: est.length, vEst: val(est) };
  };
})();
