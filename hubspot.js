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

  // Etapas del pipeline (la letra es la que guarda el sincronizador en "etapa" y "paso")
  const ETAPAS = [['P', 'Primer contacto'], ['D', 'Desarrollo de propuesta'], ['C', 'Congelador'], ['S', 'Seguimiento'],
    ['N', 'Negociación'], ['W', 'Pedido'], ['F', 'Facturación'], ['L', 'Cierre perdido']];
  const NOMBRE = Object.fromEntries(ETAPAS);
  const ABIERTAS = ['P', 'D', 'C', 'S', 'N'];
  const ganado = (r) => r.etapa === 'W' || r.etapa === 'F';
  const perdido = (r) => r.etapa === 'L';
  const paso = (r, e) => r.etapa === e || String(r.paso || '').includes(e);
  const SIN = '(Sin copropietario)';
  const coprop = (r) => r.copropietario || SIN;
  const prop = (r) => r.propietario || '(Sin propietario)';
  const conv = (rows) => {
    const g = rows.filter(ganado), l = rows.filter(perdido);
    const v = rows.reduce((s, r) => s + (r.valor || 0), 0), vg = g.reduce((s, r) => s + (r.valor || 0), 0);
    return { n: rows.length, g: g.length, l: l.length, a: rows.length - g.length - l.length, v, vg,
      p: div(g.length, rows.length), pl: div(l.length, rows.length), pc: div(g.length, g.length + l.length), pv: div(vg, v) };
  };
  const estado = (p) => (p == null ? '' : p >= 50 ? 'ok' : p >= 30 ? 'info' : p >= 15 ? 'warn' : 'bad');

  const f = { anio: null, meses: [], prop: '', coprop: '', desde: '', orden: 'n' };
  let ultimos = null;

  function render(root) {
    const data = window.PotentaAuth.datos();
    const todos = data?.negocios || [];
    const asesor = window.PotentaAuth.esAsesor();
    if (!todos.length) {
      root.innerHTML = `<div class="page-head"><h1>Gestión HubSpot</h1></div><div class="card"><p class="muted" style="margin:0">${asesor
        ? 'Todavía no hay negocios de HubSpot a tu nombre (como propietario o copropietario).'
        : 'Todavía no hay datos de HubSpot. Se cargan con el sincronizador (agrega el token de HubSpot en su config.json).'}</p></div>`;
      return;
    }
    if (data !== ultimos) { ultimos = data; if (f.anio !== 'todos' && !todos.some((r) => r.anio === f.anio)) { f.anio = null; f.meses = []; } }
    const anios = [...new Set(todos.map((r) => r.anio))].filter(Boolean).sort((a, b) => b - a);
    if (f.anio == null) f.anio = anios[0];
    const mesesDisp = f.anio === 'todos' ? [] : [...new Set(todos.filter((r) => r.anio === f.anio).map((r) => r.mes))].sort((a, b) => a - b);
    const enPeriodo = (r) => f.anio === 'todos' || (r.anio === f.anio && (!f.meses.length || f.meses.includes(r.mes)));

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

    // Conversión desde cada etapa: de los que pasaron por ella, cuántos terminaron en Pedido/Facturación
    const porEtapa = ABIERTAS.map((e) => ({ e, ...conv(base.filter((r) => paso(r, e))) }));
    const pedidos = base.filter((r) => paso(r, 'W') || r.etapa === 'F');
    const aFact = base.filter((r) => r.etapa === 'F').length;

    // Embudo actual
    const embudo = ETAPAS.map(([e, n]) => { const rs = base.filter((r) => r.etapa === e); return { e, n, c: rs.length, v: rs.reduce((s, r) => s + (r.valor || 0), 0) }; });
    const maxEmb = Math.max(1, ...embudo.map((x) => x.c));

    // Gestión por persona
    const agrupar = (clave) => {
      const m = new Map();
      desde.forEach((r) => { const kk = clave(r); if (!m.has(kk)) m.set(kk, []); m.get(kk).push(r); });
      const rows = [...m.entries()].map(([nombre, rs]) => ({ nombre, ...conv(rs) }));
      return rows.sort(f.orden === 'p' ? (a, b) => (b.p ?? -1) - (a.p ?? -1) || b.n - a.n : f.orden === 'vg' ? (a, b) => b.vg - a.vg : f.orden === 'nombre' ? (a, b) => a.nombre.localeCompare(b.nombre, 'es') : (a, b) => b.n - a.n);
    };
    const porCoprop = agrupar(coprop), porProp = agrupar(prop);

    const chip = (attr, val, on, label = val, dis = false) => `<button class="chip ${on ? 'on' : ''}" data-${attr}="${esc(val)}" ${dis ? 'disabled' : ''}>${esc(label)}</button>`;
    const desdeTxt = f.desde ? `que pasaron por ${NOMBRE[f.desde]}` : 'todos los negocios';
    const tablaGestion = (titulo, rows, filtro) => `
      <div class="card" style="margin-bottom:16px">
        <div class="card-head"><h2>${titulo}</h2>
          <select data-orden style="width:auto">${[['n', 'Ordenar por negocios'], ['p', 'Ordenar por % de conversión'], ['vg', 'Ordenar por valor ganado'], ['nombre', 'Ordenar por nombre']].map(([v, l]) => `<option value="${v}" ${f.orden === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <p class="muted" style="margin-top:0;font-size:.85rem">Sobre ${desdeTxt} del periodo. <b>Conversión</b>: llegaron a Pedido o Facturación. <b>Cierre ganado</b>: ganados entre los ya cerrados. Toca un nombre para filtrar.</p>
        <div class="table-wrap flat scroll print-full"><table>
          <thead><tr><th class="nosort">Nombre</th><th class="nosort num">Negocios</th><th class="nosort num">Ganados</th><th class="nosort num">Perdidos</th><th class="nosort num">Abiertos</th><th class="nosort" style="min-width:110px"></th><th class="nosort num">Conversión</th><th class="nosort num">Cierre ganado</th><th class="nosort num">Valor ganado</th></tr></thead>
          <tbody>${rows.map((r) => `<tr><td><a href="#hubspot" data-${filtro}="${esc(r.nombre)}"><b>${esc(r.nombre)}</b></a></td><td class="num">${int(r.n)}</td><td class="num">${int(r.g)}</td><td class="num muted">${int(r.l)}</td><td class="num muted">${int(r.a)}</td>
            <td><div class="pbar" title="${pct(r.p)} convertidos · ${pct(r.pl)} perdidos"><span class="pf ok" style="width:${r.p || 0}%"></span></div></td>
            <td class="num"><span class="badge ${estado(r.p)}">${pct(r.p)}</span></td><td class="num">${pct(r.pc)}</td><td class="num">${money(r.vg)}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">Sin negocios con estos filtros.</td></tr>'}</tbody>
        </table></div>
      </div>`;

    const periodoTxt = f.anio === 'todos' ? 'Todos los años' : f.meses.length ? `${f.meses.map((m) => MESES[m - 1]).join(', ')} ${f.anio}` : `${f.anio} completo`;
    const act = data.generado ? new Date(data.generado).toLocaleString('es-EC', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
    root.innerHTML = `
      <div class="print-head">
        <img src="assets/potenta-icono.svg" alt="" width="34" height="37">
        <div><div class="ph-name">POTENTA</div><div class="ph-sub">Gestión HubSpot</div></div>
        <div class="ph-meta">Generado el ${esc(new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }))}</div>
      </div>
      <div class="page-head"><h1>${asesor ? 'Mi gestión HubSpot' : 'Gestión HubSpot'}</h1>
        <span class="muted head-actions" style="font-size:.85rem"><span class="no-print">Actualizado: ${esc(act)}</span> <button class="small-btn" id="h-pdf">⬇ Descargar PDF</button></span></div>
      <p class="print-filtros"><b>Periodo:</b> ${esc(periodoTxt)} · <b>Propietario:</b> ${esc(f.prop || 'Todos')} · <b>Copropietario:</b> ${esc(f.coprop || 'Todos')} · <b>Negocios:</b> ${esc(desdeTxt)}</p>

      <div class="card filtros hs-filtros">
        <div class="frow"><span class="flabel">Propietario</span><select id="h-prop" style="max-width:320px"><option value="">Todos los propietarios</option>${props.map((p) => `<option ${f.prop === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></div>
        <div class="frow"><span class="flabel">Copropietario</span><select id="h-coprop" style="max-width:320px"><option value="">Todos los copropietarios</option>${coprops.map((p) => `<option ${f.coprop === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
          <button class="small" id="h-reset">Quitar filtros</button></div>
        <div class="frow"><span class="flabel">Año</span><div class="chips">${anios.map((a) => chip('anio', a, f.anio === a)).join('')}${chip('anio', 'todos', f.anio === 'todos', 'Todos')}</div></div>
        <div class="frow" ${f.anio === 'todos' ? 'hidden' : ''}><span class="flabel">Meses</span><div class="chips">${chip('mes', 'todo', !f.meses.length, 'Todo el año')}
          ${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => chip('mes', m, f.meses.includes(m), MESES[m - 1], !mesesDisp.includes(m))).join('')}</div></div>
        <div class="frow"><span class="flabel">Pasaron por</span><div class="chips">${chip('desde', '', !f.desde, 'Todas las etapas')}${ABIERTAS.map((e) => chip('desde', e, f.desde === e, NOMBRE[e])).join('')}</div></div>
        <p class="muted" style="margin:6px 0 0;font-size:.8rem">El periodo se cuenta por la fecha de creación del negocio en HubSpot.</p>
      </div>

      <p class="lead"><b>${esc(periodoTxt)}</b>, ${esc(desdeTxt)}${f.coprop ? ` con copropietario <b>${esc(f.coprop)}</b>` : ''}${f.prop ? ` y propietario <b>${esc(f.prop)}</b>` : ''}: <b>${int(k.n)}</b> negocios, de los cuales <b>${int(k.g)}</b> llegaron a Pedido o Facturación (<b>${pct(k.p)}</b>).</p>

      <div class="kpis">
        <div class="card kpi"><div class="label">Negocios</div><div class="value">${int(k.n)}</div><div class="sub">${money(k.v)} en total</div></div>
        <div class="card kpi"><div class="label">Conversión a Pedido / Facturación</div><div class="value">${pct(k.p)}</div><div class="sub">${int(k.g)} ganados · ${pct(k.pv)} en valor</div></div>
        <div class="card kpi"><div class="label">Perdidos</div><div class="value">${pct(k.pl)}</div><div class="sub">${int(k.l)} negocios · cierre ganado ${pct(k.pc)}</div></div>
        <div class="card kpi"><div class="label">Siguen abiertos</div><div class="value">${int(k.a)}</div><div class="sub">${pct(div(k.a, k.n))} del total</div></div>
      </div>

      <div class="card" style="margin-bottom:16px">
        <h2>Conversión por etapa</h2>
        <p class="muted" style="margin-top:0;font-size:.85rem">De los negocios que pasaron por cada etapa, cuántos terminaron en Pedido o Facturación, cuántos se perdieron y cuántos siguen abiertos.</p>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Pasaron por</th><th class="nosort num">Negocios</th><th class="nosort num">Ganados</th><th class="nosort num">Perdidos</th><th class="nosort num">Abiertos</th><th class="nosort" style="min-width:140px"></th><th class="nosort num">Conversión</th><th class="nosort num">Cierre ganado</th><th class="nosort num">Valor ganado</th></tr></thead>
          <tbody>${porEtapa.map((r) => `<tr><td><b>${esc(NOMBRE[r.e])}</b></td><td class="num">${int(r.n)}</td><td class="num">${int(r.g)}</td><td class="num muted">${int(r.l)}</td><td class="num muted">${int(r.a)}</td>
            <td><div class="pbar" title="${pct(r.p)} convertidos · ${pct(r.pl)} perdidos"><span class="pf ok" style="width:${r.p || 0}%"></span></div></td>
            <td class="num"><span class="badge ${estado(r.p)}">${pct(r.p)}</span></td><td class="num">${pct(r.pc)}</td><td class="num">${money(r.vg)}</td></tr>`).join('')}
            <tr><td><b>Pedido → Facturación</b></td><td class="num">${int(pedidos.length)}</td><td class="num">${int(aFact)}</td><td class="num muted">—</td><td class="num muted">${int(pedidos.length - aFact)}</td>
            <td><div class="pbar"><span class="pf ok" style="width:${div(aFact, pedidos.length) || 0}%"></span></div></td><td class="num">${pct(div(aFact, pedidos.length))}</td><td class="num muted">—</td><td class="num muted">—</td></tr>
          </tbody>
        </table></div>
      </div>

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
    $('#h-reset', root).onclick = () => { Object.assign(f, { meses: [], prop: '', coprop: '', desde: '' }); rerender(); };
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
