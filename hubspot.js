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
  const nd = (n) => (n == null ? '—' : `${int(n)} d`);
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
  // Fecha en que dejó de estar abierto: la primera entre Pedido, Facturación y Perdido
  const salida = (r) => [r.fped, r.ffac, r.fper].filter(Boolean).sort()[0] || null;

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

  const f = { grupo: 'Todos', anio: null, meses: [], prop: '', coprop: '', etapa: '', orden: 'n', umbral: 60,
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

    // Seguimiento mes a mes (año elegido): entradas a Seguimiento y salidas a Pedido / Facturación / Perdido
    const anioMes = f.anio === 'todos' ? anios[0] : f.anio;
    const enSeg = sinPeriodo.filter((r) => paso(r, 'S') && r.fseg);
    const hoyIso = new Date().toISOString().slice(0, 10);
    const ultimoMes = String(anioMes) === hoyIso.slice(0, 4) ? Number(hoyIso.slice(5, 7)) : 12;
    const abiertosAl = (fin) => enSeg.filter((r) => r.fseg <= fin && !(salida(r) && salida(r) <= fin)).length;
    const inicio = abiertosAl(`${anioMes - 1}-12-31`);
    const mesAMes = Array.from({ length: ultimoMes }, (_, i) => {
      const mm = `${anioMes}-${String(i + 1).padStart(2, '0')}`, fin = `${mm}-31`;
      const en = (d) => d && d.slice(0, 7) === mm;
      return { mes: i + 1, entran: enSeg.filter((r) => en(r.fseg)).length, ped: enSeg.filter((r) => en(r.fped)).length,
        fac: enSeg.filter((r) => en(r.ffac)).length, per: enSeg.filter((r) => en(r.fper)).length, abiertos: abiertosAl(fin) };
    });
    const conFechas = todos.some((r) => r.nombre != null);

    // Pronóstico: negocios abiertos hoy × tasa histórica de su etapa (de los que ya se definieron, cuántos llegaron a Pedido)
    // Los abiertos no dependen del año de creación: se usan grupo, asesor y copropietario.
    const tasas = tasasPara(sinPeriodo, todos);
    const abiertosHoy = sinPeriodo.filter((r) => ABIERTAS.includes(r.etapa));
    const esperado = (r) => (r.valor || 0) * (tasas[r.etapa].t || 0);
    const pron = ABIERTAS.map((e) => { const rs = abiertosHoy.filter((r) => r.etapa === e); return { e, t: tasas[e].t, n: rs.length, v: rs.reduce((x, r) => x + (r.valor || 0), 0), esp: rs.reduce((x, r) => x + esperado(r), 0) }; });
    const pronTot = { n: abiertosHoy.length, v: pron.reduce((x, r) => x + r.v, 0), esp: pron.reduce((x, r) => x + r.esp, 0) };
    // Ciclo de venta: días desde que se creó hasta que pasó a Pedido (o Facturación)
    const ciclo = (rows) => { const ds = rows.filter(ganado).map((r) => dias(r.creado, r.fped || r.ffac)).filter((d) => d != null).sort((a, b) => a - b);
      return ds.length ? { prom: ds.reduce((x, d) => x + d, 0) / ds.length, med: ds[Math.floor(ds.length / 2)], n: ds.length } : null; };
    const cicloSel = ciclo(base);
    const pronAs = [...new Set(abiertosHoy.map(prop))].map((nombre) => { const rs = abiertosHoy.filter((r) => prop(r) === nombre);
      return { nombre, g: grupoDe(rs[0]), n: rs.length, v: rs.reduce((x, r) => x + (r.valor || 0), 0), esp: rs.reduce((x, r) => x + esperado(r), 0), ciclo: ciclo(sinPeriodo.filter((r) => prop(r) === nombre)) }; })
      .sort((a, b) => b.esp - a.esp);
    const bloquesPron = GRUPOS.map((g) => { const xs = pronAs.filter((r) => r.g === g); return { g, xs, n: xs.reduce((x, r) => x + r.n, 0), v: xs.reduce((x, r) => x + r.v, 0), esp: xs.reduce((x, r) => x + r.esp, 0) }; }).filter((b) => b.xs.length);
    // Estancados: abiertos sin avanzar más días que el umbral (desde que entraron a Seguimiento, o desde que se crearon)
    const estancados = abiertosHoy.map((r) => ({ r, d: dias(desdeDe(r), hoyIso) })).filter((x) => x.d != null && x.d > f.umbral).sort((a, b) => (b.r.valor || 0) - (a.r.valor || 0) || b.d - a.d);
    const vEst = estancados.reduce((x, e) => x + (e.r.valor || 0), 0);


    // Pedido y Facturación por grupo (Costa / Sierra): con el periodo y los filtros de asesor, sin el de etapa
    const totGrupo = GRUPOS.map((g) => { const rs = base.filter((r) => grupoDe(r) === g); const c = conv(rs); return { g, n: rs.length, ...c }; }).filter((x) => x.n);
    const totTodos = conv(base);
    // Pestaña Negocios: lista con buscador y etapa actual
    const busca = norm(f.lBusca);
    const enLista = base.filter((r) => (!f.lEtapa || r.etapa === f.lEtapa)
      && (!busca || norm([r.nombre, r.empresa, r.ofv, r.propietario, r.copropietario, r.cartera, r.tipo].join(' ')).includes(busca)));
    const ORD_L = { reciente: (a, b) => String(b.creado).localeCompare(String(a.creado)) || b.valor - a.valor, antiguo: (a, b) => String(a.creado).localeCompare(String(b.creado)),
      valor: (a, b) => (b.valor || 0) - (a.valor || 0) };
    enLista.sort(ORD_L[f.lOrden] || ORD_L.reciente);
    const cuentaEt = Object.fromEntries(ETAPAS.map(([e]) => [e, base.filter((r) => r.etapa === e).length]));
    const conOfv = todos.some((r) => r.ofv != null);
    const lista = enLista.slice(0, f.lMax);
    // Pestañas
    const PESTS = [['resumen', 'Resumen'], ['negocios', 'Negocios'], ['equipo', esAs && !['Líder', 'Asesor comercial'].includes(window.PotentaAuth.cargo()) ? 'Por asesor' : 'Equipo'], ['seguimiento', 'Seguimiento']];
    if (!PESTS.some(([kk]) => kk === f.pest)) f.pest = 'resumen';
    if (f.filtAbierto == null) f.filtAbierto = window.innerWidth > 640;
    const filtTxt = [periodoTxtF(), f.grupo !== 'Todos' ? grupoNombre(f.grupo) : '', f.prop, f.coprop && `copropietario ${f.coprop}`, f.etapa && `pasaron por ${NOMBRE[f.etapa]}`].filter(Boolean).join(' · ');

    const chip = (attr, val, on, label = val, dis = false) => `<button class="chip ${on ? 'on' : ''}" data-${attr}="${esc(val)}" ${dis ? 'disabled' : ''}>${esc(label)}</button>`;
    const et = f.etapa ? NOMBRE[f.etapa] : '';
    const quienTxt = [f.grupo !== 'Todos' && `grupo <b>${esc(grupoNombre(f.grupo))}</b>`, f.prop && `asesor <b>${esc(f.prop)}</b>`, f.coprop && `copropietario <b>${esc(f.coprop)}</b>`].filter(Boolean).join(', ') || 'todos los asesores';
    const periodoTxt = periodoTxtF();
    const act = data.generado ? new Date(data.generado).toLocaleString('es-EC', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
    const leyenda = '<span class="sleg"><i class="s-ped"></i>Pedido <i class="s-fac"></i>Facturación <i class="s-per"></i>Perdido</span>';
    const ordenSel = `<select data-orden style="width:auto">${[['n', 'Ordenar por negocios'], ['ped', 'Ordenar por % Pedido'], ['fac', 'Ordenar por % Facturación'], ['vped', 'Ordenar por valor en Pedido'], ['vfac', 'Ordenar por valor facturado'], ['nombre', 'Ordenar por nombre']].map(([v, l]) => `<option value="${v}" ${f.orden === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const colHoy = f.etapa ? `<th class="nosort num">Hoy en ${esc(et)}</th>` : '';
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
      <p class="print-filtros"><b>Creados en:</b> ${esc(periodoTxt)} · <b>Grupo:</b> ${esc(grupoNombre(f.grupo))} · <b>Asesor:</b> ${esc(f.prop || 'Todos')} · <b>Copropietario:</b> ${esc(f.coprop || 'Todos')} · <b>Etapa:</b> ${esc(et || 'Todas')}</p>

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
        ? `<b>${int(hoyEn(sel))}</b> negocios están hoy en <b>${esc(et)}</b>. De los <b>${int(k.n)}</b> que pasaron por esa etapa, <b>${int(k.ped)}</b> están en Pedido (<b>${pct(k.pPed)}</b>) y <b>${int(k.fac)}</b> en Facturación (<b>${pct(k.pFac)}</b>).`
        : `<b>${int(k.n)}</b> negocios; <b>${int(k.ped)}</b> están en Pedido (<b>${pct(k.pPed)}</b>) y <b>${int(k.fac)}</b> en Facturación (<b>${pct(k.pFac)}</b>).`}</p>

      <div class="kpis">
        ${f.etapa
          ? `<div class="card kpi"><div class="label">Hoy en ${esc(et)}</div><div class="value">${int(hoyEn(sel))}</div><div class="sub">${money(sel.filter((r) => r.etapa === f.etapa).reduce((s, r) => s + (r.valor || 0), 0))}</div></div>
             <div class="card kpi"><div class="label">Pasaron por ${esc(et)}</div><div class="value">${int(k.n)}</div><div class="sub">${money(k.v)} en total</div></div>`
          : `<div class="card kpi"><div class="label">Negocios</div><div class="value">${int(k.n)}</div><div class="sub">${money(k.v)} en total</div></div>`}
        <div class="card kpi"><div class="label">A Pedido</div><div class="value">${pct(k.pPed)}</div><div class="sub">${int(k.ped)} negocios · ${money(k.vped)}</div></div>
        <div class="card kpi"><div class="label">A Facturación</div><div class="value">${pct(k.pFac)}</div><div class="sub">${int(k.fac)} negocios · ${money(k.vfac)}</div></div>
        <div class="card kpi"><div class="label">Perdidos</div><div class="value">${pct(k.pl)}</div><div class="sub">${int(k.l)} negocios · ${int(k.a)} siguen abiertos</div></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-head"><h2>Negocios por etapa</h2>${leyenda}</div>
        <p class="muted" style="margin-top:0;font-size:.85rem"><b>Hoy</b>: cuántos están en esa etapa ahora. <b>Pasaron por</b>: todos los que estuvieron en esa etapa alguna vez; de ellos, cuántos están hoy en Pedido, en Facturación, perdidos o abiertos. Toca una etapa para filtrar.</p>
        <div class="table-wrap flat scroll"><table>
          <thead><tr><th class="nosort">Etapa</th><th class="nosort num">Hoy</th><th class="nosort num">Valor hoy</th><th class="nosort num">Pasaron por</th>${cabConv}</tr></thead>
          <tbody>${filasEtapa.map((x) => `<tr${f.etapa === x.e ? ' class="sel"' : ''}><td>${x.c ? `<a href="#hubspot" data-fetapa="${x.e}"><b>${esc(x.n)}</b></a>` : `<b>${esc(x.n)}</b>`}</td>
            <td class="num"><b>${int(x.hoy)}</b></td><td class="num">${money(x.vhoy)}</td>
            ${x.c ? `<td class="num">${int(x.c.n)}</td>${celdasConv(x.c)}` : '<td class="num muted">—</td><td colspan="7"></td>'}</tr>`).join('')}</tbody>
        </table></div>
        <p class="muted" style="margin:10px 0 0;font-size:.85rem"><b>Pedido → Facturación:</b> de ${int(llegaronPedido.length)} negocios que llegaron a Pedido, <b>${int(aFact)}</b> pasaron a Facturación (<b>${pct(div(aFact, llegaronPedido.length))}</b>).</p>
      </div>
      </div>

      <div class="card" data-p="negocios" style="margin-bottom:16px">
        <div class="hs-ltool">
          <input type="search" id="h-busca" placeholder="Buscar negocio, empresa, OFV o asesor…" value="${esc(f.lBusca)}" aria-label="Buscar">
          <select id="h-lorden" style="width:auto" aria-label="Orden">${[['reciente', 'Más recientes'], ['antiguo', 'Más antiguos'], ['valor', 'Mayor valor']].map(([v, l]) => `<option value="${v}" ${f.lOrden === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div>
        <div class="chips hs-lchips">${chip('let', '', !f.lEtapa, `Todas · ${int(base.length)}`)}${ETAPAS.filter(([e]) => cuentaEt[e]).map(([e, n]) => chip('let', e, f.lEtapa === e, `${n} · ${int(cuentaEt[e])}`)).join('')}</div>
        <p class="muted hs-lres">${int(enLista.length)} negocios · <b>${money(enLista.reduce((x, r) => x + (r.valor || 0), 0))}</b>${conOfv ? ` · ${int(enLista.filter((r) => r.ofv).length)} con OFV de SAP` : ''}. Toca un negocio para ver su detalle${conOfv ? ' y sus ofertas de venta' : ''}.</p>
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

      <div data-p="seguimiento">

      <div class="card" style="margin-bottom:16px">
        <h2>Pronóstico de pedidos con lo que hay abierto hoy</h2>
        <p class="muted" style="margin-top:0;font-size:.85rem">Para ${quienTxt}, sin importar cuándo se crearon. <b>Tasa histórica</b>: de los negocios que pasaron por esa etapa y ya se definieron, cuántos llegaron a Pedido (los perdidos cuentan en contra; los que siguen abiertos no cuentan). <b>Valor esperado</b> = valor abierto × tasa. Es una estimación: sirve para comparar con la meta y ver dónde está la plata, no es un compromiso.</p>
        <div class="kpis" style="margin-bottom:12px">
          <div class="kpi tile"><div class="label">Abiertos hoy</div><div class="value" style="font-size:1.25rem">${int(pronTot.n)}</div><div class="sub">${money(pronTot.v)} en juego</div></div>
          <div class="kpi tile"><div class="label">Pedidos esperados</div><div class="value" style="font-size:1.25rem">${money(pronTot.esp)}</div><div class="sub">${pct(div(pronTot.esp, pronTot.v))} del valor abierto</div></div>
          <div class="kpi tile"><div class="label">Ciclo de venta</div><div class="value" style="font-size:1.25rem">${cicloSel ? `${int(cicloSel.prom)} días` : '—'}</div><div class="sub">${cicloSel ? `promedio de creado a Pedido · mediana ${int(cicloSel.med)} d · ${int(cicloSel.n)} negocios creados en ${esc(periodoTxt)}` : 'sin negocios ganados en el periodo'}</div></div>
          <div class="kpi tile"><div class="label">Estancados (+${f.umbral} días)</div><div class="value" style="font-size:1.25rem">${int(estancados.length)}</div><div class="sub">${money(vEst)} · ${pct(div(vEst, pronTot.v))} del valor abierto</div></div>
        </div>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Etapa</th><th class="nosort num">Abiertos hoy</th><th class="nosort num">Valor abierto</th><th class="nosort num">Tasa histórica a Pedido</th><th class="nosort num">Valor esperado</th></tr></thead>
          <tbody>${pron.map((x) => `<tr><td><b>${esc(NOMBRE[x.e])}</b></td><td class="num">${int(x.n)}</td><td class="num">${money(x.v)}</td>
            <td class="num" title="Negocios que pasaron por esta etapa y ya se definieron (Pedido, Facturación o perdido)">${x.t == null ? '<span class="muted">sin historial</span>' : `<b>${pct(x.t * 100)}</b> <span class="muted" style="font-size:.8rem">de ${int(tasas[x.e].n)}${tasas[x.e].gen ? ', toda la empresa' : ''}</span>`}</td><td class="num"><b>${money(x.esp)}</b></td></tr>`).join('')}
            <tr class="grupo-row"><td><b>Total</b></td><td class="num"><b>${int(pronTot.n)}</b></td><td class="num"><b>${money(pronTot.v)}</b></td><td class="num">${pct(div(pronTot.esp, pronTot.v))}</td><td class="num"><b>${money(pronTot.esp)}</b></td></tr></tbody>
        </table></div>
        ${!f.prop && pronAs.length > 1 ? `<h3 style="margin:16px 0 8px;font-size:1rem">Por asesor</h3>
        <div class="table-wrap flat scroll"><table>
          <thead><tr><th class="nosort">Asesor</th><th class="nosort num">Abiertos hoy</th><th class="nosort num">Valor abierto</th><th class="nosort num">Valor esperado</th><th class="nosort num">Ciclo de venta</th></tr></thead>
          <tbody>${bloquesPron.map((b) => `<tr class="grupo-row"><td><b>${esc(grupoNombre(b.g))}</b></td><td class="num">${int(b.n)}</td><td class="num">${money(b.v)}</td><td class="num"><b>${money(b.esp)}</b></td><td></td></tr>`
            + b.xs.map((r) => `<tr><td style="padding-left:22px"><a href="#hubspot" data-fprop="${esc(r.nombre)}"><b>${esc(r.nombre)}</b></a></td><td class="num">${int(r.n)}</td><td class="num">${money(r.v)}</td><td class="num">${money(r.esp)}</td><td class="num" title="Promedio de días de creado a Pedido, todos sus negocios ganados">${r.ciclo ? `${int(r.ciclo.prom)} d <span class="muted">(${int(r.ciclo.n)})</span>` : '—'}</td></tr>`).join('')).join('')}</tbody>
        </table></div>` : ''}
      </div>

      <div class="card" style="margin-bottom:16px">
        <div class="card-head"><h2>Negocios estancados (${int(estancados.length)})</h2><div class="chips">${[30, 60, 90, 180].map((u) => chip('umbral', u, f.umbral === u, `+${u} días`)).join('')}</div></div>
        <p class="muted" style="margin-top:0;font-size:.85rem">Negocios abiertos de ${quienTxt} que llevan más de <b>${f.umbral} días</b> sin avanzar: en Seguimiento se cuenta desde que entraron a Seguimiento; en las demás etapas, desde que se crearon. Ordenados por valor. Es la lista para revisar con cada asesor: avanzar, reactivar o dar por perdido.</p>
        <div class="table-wrap flat scroll print-full"><table>
          <thead><tr><th class="nosort">Negocio</th><th class="nosort">Etapa</th><th class="nosort num">Días</th><th class="nosort">Creado</th><th class="nosort">Asesor</th><th class="nosort">Copropietario</th><th class="nosort num">Valor</th></tr></thead>
          <tbody>${estancados.map(({ r, d }) => `<tr><td><a href="https://app.hubspot.com/contacts/${HS_PORTAL}/record/0-3/${encodeURIComponent(r.id)}" target="_blank" rel="noopener">${esc(r.nombre || `Negocio ${r.id}`)}</a></td>
            <td>${esc(NOMBRE[r.etapa])}</td><td class="num"><span class="badge ${d > 180 ? 'bad' : d > 90 ? 'warn' : 'info'}">${int(d)} d</span></td><td>${esc(fdia(r.creado))}</td>
            <td>${esc(prop(r))}</td><td>${esc(coprop(r))}</td><td class="num">${money(r.valor)}</td></tr>`).join('') || `<tr><td colspan="7" class="empty">Ningún negocio abierto lleva más de ${f.umbral} días sin avanzar.</td></tr>`}</tbody>
        </table></div>
      </div>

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

      <div data-p="seguimiento">
      ${conFechas ? `<div class="card" style="margin-bottom:16px">
        <h2>Seguimiento mes a mes · ${esc(anioMes)}</h2>
        <p class="muted" style="margin-top:0;font-size:.85rem">Para ${quienTxt}. <b>Entraron</b>: negocios que pasaron a Seguimiento ese mes. <b>A Pedido / A Facturación / Perdidos</b>: de los que estuvieron en Seguimiento, cuántos cambiaron a esa etapa ese mes. <b>Abiertos al cierre del mes</b>: los que siguen sin pasar a Pedido, Facturación ni Perdido.</p>
        <div class="table-wrap flat scroll"><table>
          <thead><tr><th class="nosort">Mes</th><th class="nosort num">Abiertos al inicio</th><th class="nosort num">Entraron</th><th class="nosort num">A Pedido</th><th class="nosort num">A Facturación</th><th class="nosort num">Perdidos</th><th class="nosort num">Abiertos al cierre del mes</th></tr></thead>
          <tbody>${mesAMes.map((x, i) => `<tr><td><b>${MESES_L[x.mes - 1]}</b></td><td class="num muted">${int(i ? mesAMes[i - 1].abiertos : inicio)}</td><td class="num"><b>+${int(x.entran)}</b></td>
            <td class="num">${int(x.ped)}</td><td class="num">${int(x.fac)}</td><td class="num muted">${int(x.per)}</td><td class="num"><b>${int(x.abiertos)}</b></td></tr>`).join('')}
            <tr><td><b>Total ${esc(anioMes)}</b></td><td class="num muted">${int(inicio)}</td><td class="num"><b>+${int(mesAMes.reduce((s, x) => s + x.entran, 0))}</b></td>
            <td class="num"><b>${int(mesAMes.reduce((s, x) => s + x.ped, 0))}</b></td><td class="num"><b>${int(mesAMes.reduce((s, x) => s + x.fac, 0))}</b></td>
            <td class="num muted">${int(mesAMes.reduce((s, x) => s + x.per, 0))}</td><td class="num"><b>${int(mesAMes.length ? mesAMes[mesAMes.length - 1].abiertos : inicio)}</b></td></tr>
          </tbody>
        </table></div>
        <p class="muted" style="margin:8px 0 0;font-size:.8rem">Un negocio que pasó por Pedido y luego a Facturación aparece en "A Pedido" el mes en que entró a Pedido y en "A Facturación" el mes en que se facturó.</p>
      </div>

      </div>` : `<div class="card" style="margin-bottom:16px"><p class="muted" style="margin:0">Para ver Seguimiento mes a mes, actualiza el sincronizador.</p></div>`}
      </div>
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
    $$('[data-umbral]', root).forEach((b) => b.onclick = () => { f.umbral = Number(b.dataset.umbral); rerender(); });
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
    $('#h-xls', root).onclick = () => window.PotentaExcel.desdePantalla(root, `Gestion HubSpot Potenta - ${periodoTxt}`,
      [`Gestión HubSpot · descargado el ${new Date().toLocaleString('es-EC')}`, `Datos actualizados: ${act}`, (root.querySelector('.print-filtros') || {}).textContent || '']);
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
