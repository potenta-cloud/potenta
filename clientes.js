/* Potenta · Clientes: qué artículos ha comprado cada empresa y qué se le puede ofrecer.
 * Los datos salen del Excel de artículos por cliente (Empresa, Cliente, Código SAP, Código Comercial, Descripción,
 * Cantidad Total). El proceso sale de la columna Empresa (IP Instruprocesos → Instrumentación, ST Sensortecsa →
 * Automatización); con el formato anterior, de un libro u hoja por proceso. Lo sube el administrador con "Subir archivo de empresas".
 * "Podemos ofrecer" (sin IA): artículos que compran los clientes con compras más parecidas y que este cliente aún no
 * compra; si en un proceso no le hemos vendido nada, los más vendidos de ese proceso.
 * Lo comprado se agrupa por categoría (columna Categoría/Familia del Excel o, si no la trae, deducida de la descripción).
 * Catálogo (PDF de SAP por empresa, IP Instruprocesos / ST Sensortecsa): foto y sección de cada artículo por su CODSEIN
 * (columna "Código Comercial" del Excel o, si no la trae, la primera palabra de la descripción); la sección del catálogo
 * manda sobre la categoría deducida.
 * Ventas por año (SAP, desde el sincronizador) y stock disponible de cada artículo, por cliente y CodSEIN.
 * Rutas: #clientes (lista) y #clientes/<cliente> (ficha, imprimible). */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const A = () => window.PotentaAuth;
  const aviso = (m) => (window.toast ? window.toast(m) : alert(m));
  const int = (n) => Math.round(n || 0).toLocaleString('es-EC');
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const PROCESOS = ['Automatización', 'Instrumentación'];
  const MESES_C = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const f = { q: '', proceso: 'Todos', empresa: 'Todas', ver: 'Todos', orden: 'unidades', mesAnio: null }; // mesAnio: año que se ve por meses en la ficha
  const abiertas = new Set(); // categorías desplegadas en la ficha (cliente|proceso|categoría)

  // Categoría de un artículo: la del Excel si trae columna Categoría/Familia; si no, se deduce de la descripción.
  // Si empieza con ACCESORIO/REPUESTO o CABLE/CONECTOR manda esa palabra; si no, palabras clave en toda la descripción
  // (en orden: "SENSOR DE NIVEL" va a Nivel y "TRANSMISOR DE PRESIÓN" a Transmisores).
  const PRIMERA = [[/^(accesorio|repuesto|soporte|kit)/, 'Accesorios'], [/^(cable|cordset|conector)/, 'Cables y conectores']];
  const CATS = [
    [/flujo|caudal|rotametro|flowmeter/, 'Flujómetros'],
    [/transmisor/, 'Transmisores'],
    [/manometro|vacuometro/, 'Manómetros'],
    [/termocupla|termopar|\brtd\b|pt-?100|termometro|termostato|temperatura/, 'Temperatura'],
    [/nivel/, 'Nivel'],
    [/presostato|presion/, 'Presión'],
    [/valvula|solenoide|electrovalvula/, 'Válvulas'],
    [/accesorio|soporte|palanca|montaje|brida|adaptador|repuesto/, 'Accesorios'],
    [/\bcable|conector|cordset/, 'Cables y conectores'],
    [/sensor|inductivo|capacitivo|fotoelectric|proximidad|final de carrera|encoder|barrera/, 'Sensores'],
    [/\bplc\b|controlador|\bcpu\b|modulo/, 'PLC y control'],
    [/variador|arrancador|servo|motor/, 'Variadores y motores'],
    [/\brele|contactor|breaker|disyuntor|guardamotor|interruptor/, 'Relés y protección'],
    [/fuente/, 'Fuentes de poder'],
    [/\bhmi\b|pantalla|panel tactil/, 'HMI y pantallas'],
  ];
  const catCache = new Map();
  function categoriaDe(desc, cat, empresa, codsein) {
    if (cat && String(cat).trim()) return String(cat).trim();
    const fc = enCatalogo(empresa, desc, codsein); if (fc?.familia) return fc.familia;
    const d = norm(desc);
    if (catCache.has(d)) return catCache.get(d);
    const pal = d.replace(/^[^a-z]*/, '').split(/[^a-z]+/).filter((w) => w.length > 2);
    let c = (PRIMERA.find(([re]) => re.test(pal[0] || '')) || CATS.find(([re]) => re.test(d)) || [])[1];
    if (!c) c = pal[0] ? pal[0][0].toUpperCase() + pal[0].slice(1) : 'Otros';
    catCache.set(d, c);
    return c;
  }

  // ---------- Datos ----------
  let cacheKey = null, cache = null;
  // Índice: por cliente → por proceso → Map(código → {codigo, descripcion, cantidad, empresa})
  function indice() {
    const rows = A().datos()?.articulos || [], catRows = A().datos()?.catalogo || [];
    if (cache && cacheKey === rows && cache.catRows === catRows) return cache;
    const clientes = new Map(), arts = new Map(); // arts: proceso → Map(código → {descripcion, clientes:Set, cantidad})
    for (const r of rows) {
      const cli = String(r.cliente || '').trim(), cod = String(r.codigo || '').trim(), pr = r.proceso || 'Sin proceso';
      if (!cli || !cod) continue;
      const k = norm(cli);
      if (!clientes.has(k)) clientes.set(k, { nombre: cli, empresas: new Set(), procesos: new Map() });
      const c = clientes.get(k); c.empresas.add(r.empresa || '');
      if (!c.procesos.has(pr)) c.procesos.set(pr, new Map());
      const m = c.procesos.get(pr), cant = Number(r.cantidad) || 0;
      const cat = categoriaDe(r.descripcion, r.categoria, r.empresa, r.codsein);
      if (m.has(cod)) m.get(cod).cantidad += cant; else m.set(cod, { codigo: cod, descripcion: r.descripcion || '', cantidad: cant, empresa: r.empresa || '', categoria: cat, codsein: r.codsein || '' });
      if (!arts.has(pr)) arts.set(pr, new Map());
      const a = arts.get(pr);
      if (!a.has(cod)) a.set(cod, { codigo: cod, descripcion: r.descripcion || '', clientes: new Set(), cantidad: 0, categoria: cat, empresa: r.empresa || '', codsein: r.codsein || '' });
      const o = a.get(cod); o.clientes.add(k); o.cantidad += cant; if (!o.descripcion && r.descripcion) o.descripcion = r.descripcion;
    }
    cacheKey = rows; cache = { clientes, arts, catRows, empresas: [...new Set(rows.map((r) => r.empresa).filter(Boolean))].sort() };
    return cache;
  }
  const slug = (k) => encodeURIComponent(k);

  // Recomendaciones de un proceso para un cliente: parecido = coincidencia de artículos (coseno) con los demás clientes
  function recomendar(k, pr, n = 25) {
    const { clientes, arts } = indice();
    const mio = clientes.get(k)?.procesos.get(pr) || new Map();
    const todos = arts.get(pr) || new Map();
    const totalCli = [...clientes.values()].filter((c) => c.procesos.has(pr)).length;
    if (!mio.size) { // nunca le hemos vendido de este proceso: lo más vendido (por número de clientes)
      return { similares: [], items: [...todos.values()].sort((a, b) => b.clientes.size - a.clientes.size || b.cantidad - a.cantidad).slice(0, n)
        .map((a) => ({ ...a, porque: `Lo compran ${a.clientes.size} de ${totalCli} clientes de ${pr}`, nSim: 0 })), modo: 'populares' };
    }
    const S = new Set(mio.keys());
    const sims = [];
    for (const [k2, c] of clientes) {
      if (k2 === k) continue;
      const m = c.procesos.get(pr); if (!m) continue;
      let comun = 0; for (const cod of m.keys()) if (S.has(cod)) comun++;
      if (comun) sims.push({ k: k2, nombre: c.nombre, comun, sim: comun / Math.sqrt(S.size * m.size) });
    }
    sims.sort((a, b) => b.sim - a.sim);
    const top = sims.slice(0, 30);
    const puntos = new Map();
    for (const s of top) for (const cod of clientes.get(s.k).procesos.get(pr).keys()) {
      if (S.has(cod)) continue;
      if (!puntos.has(cod)) puntos.set(cod, { score: 0, nSim: 0, quienes: [] });
      const p = puntos.get(cod); p.score += s.sim; p.nSim++; if (p.quienes.length < 3) p.quienes.push(s.nombre);
    }
    let items = [...puntos.entries()].map(([cod, p]) => ({ ...todos.get(cod), ...p }))
      .sort((a, b) => b.score - a.score || b.clientes.size - a.clientes.size).slice(0, n)
      .map((a) => ({ ...a, porque: `Lo compran ${a.nSim} de ${top.length} clientes parecidos${a.quienes.length ? ` (p. ej. ${a.quienes.join(', ')})` : ''}` }));
    // Si hay pocas, se completa con lo más vendido del proceso que aún no compra
    if (items.length < n) {
      const ya = new Set(items.map((x) => x.codigo));
      items = items.concat([...todos.values()].filter((a) => !S.has(a.codigo) && !ya.has(a.codigo)).sort((a, b) => b.clientes.size - a.clientes.size || b.cantidad - a.cantidad)
        .slice(0, n - items.length).map((a) => ({ ...a, nSim: 0, porque: `Muy vendido: lo compran ${a.clientes.size} de ${totalCli} clientes de ${pr}` })));
    }
    return { similares: top.slice(0, 6).sort((a, b) => b.comun - a.comun), items, modo: 'similares' };
  }

  // ---------- Pantallas ----------
  function render(root) {
    const ruta = decodeURIComponent(location.hash.slice(1)).split('/');
    if (ruta[1]) return ficha(root, ruta.slice(1).join('/'));
    lista(root);
  }

  function lista(root) {
    const { clientes, empresas } = indice(), adm = A().esAdmin();
    const pasaEmp = (c) => f.empresa === 'Todas' || c.empresas.has(f.empresa);
    const filas = [...clientes.entries()].filter(([, c]) => pasaEmp(c) && (!f.q || norm(c.nombre).includes(norm(f.q))))
      .map(([k, c]) => { const sel = f.proceso === 'Todos' ? [...c.procesos.values()] : [c.procesos.get(f.proceso)].filter(Boolean);
        const pa = c.procesos.get('Automatización'), pi = c.procesos.get('Instrumentación');
        return { k, c, arts: sel.reduce((s, m) => s + m.size, 0), uds: sel.reduce((s, m) => s + [...m.values()].reduce((t, x) => t + x.cantidad, 0), 0), a: pa ? pa.size : 0, i: pi ? pi.size : 0 }; })
      .filter((x) => x.arts > 0)
      .sort((a, b) => (f.orden === 'nombre' ? a.c.nombre.localeCompare(b.c.nombre, 'es') : f.orden === 'articulos' ? b.arts - a.arts : b.uds - a.uds));
    const chip = (attr, val, cur, label) => `<button class="chip ${cur ? 'on' : ''}" data-${attr}="${esc(val)}">${esc(label)}</button>`;
    const total = A().datos()?.articulos?.length || 0;
    root.innerHTML = `
      <div class="page-head"><h1>Clientes</h1>
        <span class="head-actions">${adm ? '<button class="small-btn" id="cl-subir" title="Sube el Excel de artículos por cliente (plantilla CLIENTES: Empresa IP/ST, Cliente, Código SAP, Código Comercial, Descripción, Cantidad Total)">📤 Subir archivo de empresas</button><input type="file" id="cl-file" accept=".xlsx,.xls,.xlsm" multiple hidden> <button class="small-btn" id="cl-cat" title="Carga el catálogo PDF de Instruprocesos o Sensortecsa para mostrar la foto de cada artículo">📷 Cargar catálogo (PDF)</button>' : ''}</span></div>
      ${!total ? `<div class="card"><p style="margin:0">${adm ? 'Aún no hay datos. Toca <b>📤 Subir archivo de empresas</b> y elige el Excel de artículos por cliente (plantilla con las columnas Empresa, Cliente, Código SAP, Código Comercial, Descripción y Cantidad Total; la columna Empresa, IP o ST, define el proceso).' : 'El administrador aún no ha subido el archivo de empresas.'}</p></div>` : `
      <div class="card filtros">
        <div class="frow"><span class="flabel">Buscar</span><input id="cl-q" type="search" placeholder="Nombre de la empresa…" value="${esc(f.q)}" style="max-width:420px" autocomplete="off"></div>
        <div class="frow"><span class="flabel">Proceso</span><div class="chips">${['Todos', ...PROCESOS].map((p) => chip('proc', p, f.proceso === p, p)).join('')}</div></div>
        ${empresas.length > 1 ? `<div class="frow"><span class="flabel">Empresa</span><div class="chips">${['Todas', ...empresas].map((e) => chip('emp', e, f.empresa === e, e)).join('')}</div></div>` : ''}
        <div class="frow"><span class="flabel">Ordenar</span><div class="chips">${chip('ord', 'unidades', f.orden === 'unidades', 'Más unidades')}${chip('ord', 'articulos', f.orden === 'articulos', 'Más artículos')}${chip('ord', 'nombre', f.orden === 'nombre', 'Nombre')}</div></div>
      </div>
      <div class="card">
        <h2>${int(filas.length)} clientes <span class="muted" style="font-weight:400;font-size:.85rem">· toca uno para ver lo que ha comprado y lo que le podemos ofrecer</span></h2>
        <div class="table-wrap scroll"><table class="mini cl-tabla">
          <thead><tr><th class="nosort">Cliente</th><th class="nosort num">Artículos Autom.</th><th class="nosort num">Artículos Instr.</th><th class="nosort num">Unidades${f.proceso === 'Todos' ? '' : ` (${esc(f.proceso.slice(0, 5))}.)`}</th></tr></thead>
          <tbody>${filas.slice(0, 500).map((x) => `<tr><td><a href="#clientes/${slug(x.k)}">${esc(x.c.nombre)}</a></td><td class="num">${x.a ? int(x.a) : '<span class="muted">—</span>'}</td><td class="num">${x.i ? int(x.i) : '<span class="muted">—</span>'}</td><td class="num">${int(x.uds)}</td></tr>`).join('')}</tbody>
        </table></div>
        ${filas.length > 500 ? '<p class="muted">Se muestran los primeros 500; usa el buscador.</p>' : ''}
      </div>`}`;
    const q = $('#cl-q', root);
    if (q) q.oninput = () => { f.q = q.value; const pos = q.selectionStart; lista(root); const n = $('#cl-q', root); n.focus(); n.setSelectionRange(pos, pos); };
    $$('[data-proc]', root).forEach((b) => b.onclick = () => { f.proceso = b.dataset.proc; lista(root); });
    $$('[data-emp]', root).forEach((b) => b.onclick = () => { f.empresa = b.dataset.emp; lista(root); });
    $$('[data-ord]', root).forEach((b) => b.onclick = () => { f.orden = b.dataset.ord; lista(root); });
    if (adm) $('#cl-cat', root).onclick = () => dlgCatalogo(root);
    if (adm) { const inp = $('#cl-file', root); $('#cl-subir', root).onclick = () => inp.click(); inp.onchange = () => { if (inp.files.length) subir([...inp.files], root); inp.value = ''; }; }
  }

  function ficha(root, k) {
    const { clientes } = indice();
    const c = clientes.get(k);
    if (!c) { root.innerHTML = `<p><a href="#clientes">← Clientes</a></p><div class="card"><p style="margin:0">No se encontró ese cliente${(A().datos()?.articulos || []).length ? '' : ' (aún no hay datos de artículos)'}.</p></div>`; return; }
    const procs = f.ver === 'Todos' ? PROCESOS : [f.ver];
    const hoy = new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' });
    const seccion = (pr) => {
      const m = c.procesos.get(pr) || new Map();
      const comprados = [...m.values()].sort((a, b) => b.cantidad - a.cantidad);
      const r = recomendar(k, pr);
      const uds = comprados.reduce((s, x) => s + x.cantidad, 0);
      const porCat = new Map();
      for (const x of comprados) { if (!porCat.has(x.categoria)) porCat.set(x.categoria, { nombre: x.categoria, items: [], uds: 0 }); const g = porCat.get(x.categoria); g.items.push(x); g.uds += x.cantidad; }
      const grupos = [...porCat.values()].sort((a, b) => b.uds - a.uds || a.nombre.localeCompare(b.nombre, 'es'));
      const maxUds = Math.max(1, ...grupos.map((g) => g.uds));
      const V = ventas(), anios = V.anios, conStock = V.st.length > 0, kc = normC(c.nombre);
      // En SAP el artículo puede estar con su CodSEIN o con el código del Excel (Ref.)
      const porAnio = (x) => V.porCli.get(`${kc}|${csDe(x)}`) || V.porCli.get(`${kc}|${String(x.codigo || '').toUpperCase()}`);
      const mesesDe = (x) => (V.porMes.get(`${kc}|${csDe(x)}`) || V.porMes.get(`${kc}|${String(x.codigo || '').toUpperCase()}`))?.get(f.mesAnio);
      const vm = f.mesAnio && V.aniosMes.has(f.mesAnio) ? f.mesAnio : null; // año que se ve por meses
      const cabAnios = vm ? `${MESES_C.map((m) => `<th class="nosort num cl-mes">${m}</th>`).join('')}<th class="nosort num"><button class="cl-anio-b on" data-anio="" title="Volver a ver por años">${vm} ✕</button></th>`
        : anios.map((a) => `<th class="nosort num">${V.aniosMes.has(a) ? `<button class="cl-anio-b" data-anio="${a}" title="Ver ${a} por meses">${a}</button>` : a}</th>`).join('');
      const celAnios = (x) => { const pa = porAnio(x);
        if (!vm) return anios.map((a) => `<td class="num cl-anio">${pa?.get(a) ? int(pa.get(a)) : '<span class="muted">—</span>'}</td>`).join('');
        const ms = mesesDe(x) || [];
        return MESES_C.map((_, i) => `<td class="num cl-anio">${ms[i] ? int(ms[i]) : '<span class="muted">—</span>'}</td>`).join('') + `<td class="num"><b>${pa?.get(vm) ? int(pa.get(vm)) : '<span class="muted">—</span>'}</b></td>`; };
      return `<section class="cl-proc">
        <h2 class="cl-proc-tit">${pr === 'Automatización' ? '⚙️' : '📏'} ${esc(pr)} <span class="muted" style="font-weight:400;font-size:.9rem">· ${int(comprados.length)} artículos · ${int(uds)} unidades</span></h2>
        <div class="grid-2 cl-grid ${anios.length || conStock ? 'cl-ancho' : ''}">
          <div class="card cl-comprado"><div class="cl-head"><h2>Lo que ha comprado</h2>${grupos.length > 1 ? `<span class="cl-expand no-print"><button class="small" data-todas="1">Expandir todo</button> <button class="small" data-todas="0">Contraer</button></span>` : ''}</div>
            ${comprados.length ? `<p class="muted no-print" style="margin:0 0 8px;font-size:.82rem">Por categoría · toca una para ver sus artículos. Se imprime tal como lo ves: las desplegadas con sus artículos y las contraídas en una línea.</p>
              ${anios.length || conStock ? `<p class="muted cl-nota">${vm ? `<b>${vm} por meses</b>: unidades facturadas cada mes (SAP); toca <b>${vm} ✕</b> para volver a ver por años. ` : anios.length ? `<b>${anios[0]}–${anios[anios.length - 1]}</b>: unidades facturadas por año (SAP)${V.aniosMes.size ? '; toca un año para verlo por meses' : ''}. ` : ''}<b>Total</b>: Excel de empresas.${conStock ? ' <b>Stock</b>: disponible hoy (en bodega menos lo comprometido en pedidos, SAP).' : ''}</p>` : ''}<div class="cl-cats">${grupos.map((g) => { const id = `${k}|${pr}|${g.nombre}`;
              return `<details class="cl-cat" data-cat="${esc(id)}" ${abiertas.has(id) || grupos.length === 1 ? 'open' : ''}><summary><span class="cl-cat-n">${esc(g.nombre)}</span><span class="cl-cat-d">${int(g.items.length)} artículo${g.items.length === 1 ? '' : 's'} · <b>${int(g.uds)}</b> uds</span><span class="cl-cat-bar"><span style="width:${Math.max(3, (g.uds / maxUds) * 100)}%"></span></span></summary>
                <div class="cl-tw"><table class="mini"><thead><tr><th class="nosort">Código</th><th class="nosort">Descripción</th>${cabAnios}<th class="nosort num">${anios.length ? 'Total' : 'Cantidad'}</th>${conStock ? '<th class="nosort num">Stock</th>' : ''}</tr></thead>
                <tbody>${g.items.map((x) => `<tr>${celdas(x)}${celAnios(x)}<td class="num"><b>${int(x.cantidad)}</b></td>${conStock ? `<td class="num">${stockHtml(stockDe(x))}</td>` : ''}</tr>`).join('')}</tbody></table></div></details>`; }).join('')}</div>`
              : `<p class="muted">Aún no le hemos vendido artículos de ${esc(pr)}.</p>`}
          </div>
          <div class="card cl-ofrecer"><h2>Lo que podemos ofrecer</h2>
            <p class="muted" style="margin-top:0;font-size:.85rem">${r.modo === 'populares' ? `No le hemos vendido de ${esc(pr)}: estos son los artículos que más clientes compran en este proceso.`
              : `Artículos que compran los clientes con compras más parecidas a ${esc(c.nombre)} y que aún no le hemos vendido.`}</p>
            ${r.similares.length ? `<p class="cl-sim"><b>Clientes parecidos:</b> ${r.similares.map((s) => `<a href="#clientes/${slug(s.k)}">${esc(s.nombre)}</a> <span class="muted">(${s.comun} en común)</span>`).join(' · ')}</p>` : ''}
            ${r.items.length ? `<div class="table-wrap scroll print-full"><table class="mini"><thead><tr><th class="nosort">#</th><th class="nosort">Código</th><th class="nosort">Descripción y por qué</th></tr></thead>
              <tbody>${r.items.map((x, i) => { const s = conStock ? stockDe(x) : null;
                return `<tr><td class="num">${i + 1}</td>${celdas({ ...x, tag: x.categoria, porque: `${x.porque}${s != null ? ` · Stock disponible: ${int(s)}` : ''}` })}</tr>`; }).join('')}</tbody></table></div>`
              : '<p class="muted">No hay sugerencias: ya compra todo lo que compran sus clientes parecidos.</p>'}
          </div>
        </div></section>`;
    };
    const chip = (val, label) => `<button class="chip ${f.ver === val ? 'on' : ''}" data-ver="${esc(val)}">${esc(label)}</button>`;
    root.innerHTML = `
      <div class="print-head">
        <img src="assets/potenta-icono.svg" alt="" width="34" height="37">
        <div><div class="ph-name">POTENTA</div><div class="ph-sub">Ficha de cliente</div></div>
        <div class="ph-meta">Generado el ${esc(hoy)}</div>
      </div>
      <p class="no-print" style="margin:0 0 8px"><a href="#clientes">← Volver a clientes</a></p>
      <div class="page-head"><h1>${esc(c.nombre)}</h1>
        <span class="head-actions"><button class="small-btn" id="cl-pdf" title="Imprimir o guardar en PDF">🖨 Imprimir / PDF</button></span></div>
      <p class="muted" style="margin-top:-6px">${[...c.empresas].filter(Boolean).map(esc).join(' · ')}${c.empresas.size && [...c.empresas].some(Boolean) ? ' · ' : ''}${PROCESOS.filter((p) => c.procesos.has(p)).join(' y ') || 'Sin compras registradas'}</p>
      <div class="card filtros"><div class="frow"><span class="flabel">Proceso</span><div class="chips">${chip('Todos', 'Ambos')}${PROCESOS.map((p) => chip(p, p)).join('')}</div></div></div>
      <p class="print-filtros"><b>Proceso:</b> ${esc(f.ver === 'Todos' ? 'Automatización e Instrumentación' : f.ver)}</p>
      ${procs.map(seccion).join('')}`;
    $$('[data-ver]', root).forEach((b) => b.onclick = () => { f.ver = b.dataset.ver; ficha(root, k); });
    $$('[data-anio]', root).forEach((b) => b.onclick = (e) => { e.preventDefault(); f.mesAnio = b.dataset.anio ? Number(b.dataset.anio) : null; ficha(root, k); });
    $$('details.cl-cat', root).forEach((d) => d.addEventListener('toggle', () => { if (d.open) abiertas.add(d.dataset.cat); else abiertas.delete(d.dataset.cat); }));
    $$('[data-todas]', root).forEach((b) => b.onclick = () => { const abrir = b.dataset.todas === '1';
      $$('details.cl-cat', b.closest('.card')).forEach((d) => { d.open = abrir; }); });
    $('#cl-pdf', root).onclick = () => dlgImprimir(c.nombre);
    $$('[data-zoom]', root).forEach((im) => { im.onclick = () => verFoto(im.dataset.zoom, im.dataset.desc || ''); im.onerror = () => { im.replaceWith(Object.assign(document.createElement('span'), { className: 'cl-img sin' })); }; });
  }

  // Antes de imprimir se elige qué: todo, solo lo comprado o solo lo que se puede ofrecer. Las categorías salen como se
  // ven (desplegadas con sus artículos, contraídas en una línea), salvo que se pida desplegarlas todas.
  const QUE = { todo: 'Todo (lo comprado y lo que podemos ofrecer)', comprado: 'Solo lo que ha comprado', ofrecer: 'Solo lo que podemos ofrecer' };
  function dlgImprimir(cliente) {
    window.openDialog({
      title: 'Imprimir / PDF',
      ok: 'Imprimir',
      body: `<p class="muted" style="margin-top:0">¿Qué quieres imprimir de <b>${esc(cliente)}</b>?</p>
        <div class="mk-opciones">${Object.entries(QUE).map(([k, v], i) => `<label class="mk-op"><input type="radio" name="que" value="${k}" ${i ? '' : 'checked'}><span>${v}</span></label>`).join('')}</div>
        <label class="mk-check" id="cl-desp-box" style="margin-top:10px"><input type="checkbox" name="desplegar"> Desplegar todas las categorías de lo comprado (si no, salen como las tienes en pantalla)</label>`,
      onOpen: (b) => { const upd = () => { $('#cl-desp-box', b).hidden = $('input[name=que]:checked', b)?.value === 'ofrecer'; };
        $$('input[name=que]', b).forEach((r) => { r.onchange = upd; }); upd(); },
      onSubmit: (fd) => {
        const que = fd.que || 'todo', desplegar = !!fd.desplegar && que !== 'ofrecer';
        // Después de cerrar el diálogo (la pantalla se vuelve a pintar), se prepara y se imprime
        setTimeout(() => {
          const cuerpo = document.body, abrir = desplegar ? $$('details.cl-cat:not([open])') : [];
          abrir.forEach((d) => { d.open = true; });
          cuerpo.classList.toggle('cl-solo-comprado', que === 'comprado'); cuerpo.classList.toggle('cl-solo-ofrecer', que === 'ofrecer');
          const fin = () => { cuerpo.classList.remove('cl-solo-comprado', 'cl-solo-ofrecer'); abrir.forEach((d) => { d.open = false; }); window.removeEventListener('afterprint', fin); };
          window.addEventListener('afterprint', fin);
          imprimir(`Ficha ${cliente}${que === 'todo' ? '' : que === 'comprado' ? ' - lo comprado' : ' - qué ofrecer'}`);
        }, 0);
      },
    });
  }
  function imprimir(nombre) {
    const html = document.documentElement, tema = html.getAttribute('data-theme'), tit = document.title;
    html.setAttribute('data-theme', 'light'); document.title = nombre.replace(/[\\/:*?"<>|]/g, '-');
    const fin = () => { if (tema == null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', tema); document.title = tit; window.removeEventListener('afterprint', fin); };
    window.addEventListener('afterprint', fin);
    setTimeout(() => window.print(), 50);
  }

  // ---------- Subir el Excel (administrador) ----------
  function cargarXLSX() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar el lector de Excel.')); document.head.appendChild(s); });
  }
  const procesoDe = (txt) => (/autom/i.test(txt) ? 'Automatización' : /instru/i.test(txt) ? 'Instrumentación' : '');
  // Proceso según la columna Empresa: IP (Instruprocesos) → Instrumentación, ST (Sensortecsa) → Automatización
  const procesoEmp = (emp) => { const e = norm(emp); return e === 'ip' || /instru/.test(e) ? 'Instrumentación' : e === 'st' || /sensor/.test(e) ? 'Automatización' : ''; };
  const empCorta = (emp) => { const e = norm(emp); return e === 'ip' || /instru/.test(e) ? 'IP' : e === 'st' || /sensor/.test(e) ? 'ST' : String(emp ?? '').trim(); };
  // Lee una hoja: busca la fila de encabezados y las columnas Empresa, Cliente, Código, Descripción y Cantidad
  function leerHoja(ws) {
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
    const h = aoa.findIndex((r) => r.some((x) => /cliente/i.test(String(x ?? ''))) && r.some((x) => /cantidad/i.test(String(x ?? ''))));
    if (h < 0) return null;
    const enc = aoa[h].map((x) => norm(x));
    const col = (re) => enc.findIndex((e) => re.test(e));
    // Código Comercial (= CodSEIN del catálogo) aparte del código del artículo (referencia del fabricante)
    const ci = { empresa: col(/^empresa/), cliente: col(/cliente/), codsein: col(/comercial|cod\s*sein/), codigo: enc.findIndex((e) => /codigo|cod\.|articulo|item|sku/.test(e) && !/comercial|sein/.test(e)),
      descripcion: col(/descrip/), cantidad: col(/cantidad/), categoria: col(/categ|familia/) };
    if (ci.codigo < 0) ci.codigo = ci.codsein;
    if (ci.cliente < 0 || ci.codigo < 0 || ci.cantidad < 0) return null;
    const filas = [];
    for (const r of aoa.slice(h + 1)) {
      const cliente = String(r[ci.cliente] ?? '').trim(), codigo = String(r[ci.codigo] ?? '').trim();
      if (!cliente || !codigo || /^total/i.test(cliente)) continue;
      const empresa = ci.empresa >= 0 ? empCorta(r[ci.empresa]) : '';
      filas.push({ empresa, cliente, codigo, ...(procesoEmp(empresa) ? { proceso: procesoEmp(empresa) } : {}),
        descripcion: ci.descripcion >= 0 ? String(r[ci.descripcion] ?? '').trim() : '', cantidad: Number(String(r[ci.cantidad] ?? '0').replace(/,/g, '')) || 0,
        ...(ci.categoria >= 0 && String(r[ci.categoria] ?? '').trim() ? { categoria: String(r[ci.categoria]).trim() } : {}),
        ...(ci.codsein >= 0 && String(r[ci.codsein] ?? '').trim() ? { codsein: String(r[ci.codsein]).trim().toUpperCase() } : {}) });
    }
    return filas;
  }
  async function subir(files, root) {
    try {
      await cargarXLSX();
      const hojas = [];
      for (const file of files) {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        for (const hn of wb.SheetNames) {
          const filas = leerHoja(wb.Sheets[hn]);
          if (!filas || !filas.length) continue;
          // Plantilla nueva: todas las filas traen IP o ST en Empresa → el proceso sale de cada fila
          const porFila = filas.every((x) => x.proceso);
          hojas.push({ id: `${file.name}::${hn}`, label: wb.SheetNames.length > 1 ? `${file.name} › ${hn}` : file.name, proceso: porFila ? 'auto' : procesoDe(hn) || procesoDe(file.name), porFila, filas });
        }
      }
      if (!hojas.length) return aviso('No encontré hojas con las columnas Cliente, Código (SAP o Comercial) y Cantidad.');
      dlgSubir(hojas, root);
    } catch (e) { aviso(e.message || String(e)); }
  }
  function dlgSubir(hojas, root) {
    const actual = A().datos()?.articulos || [];
    window.openDialog({
      title: 'Subir archivo de empresas',
      ok: 'Guardar y publicar',
      body: `<p class="muted" style="margin-top:0">El proceso de cada artículo sale de la columna <b>Empresa</b>: <b>IP</b> → Instrumentación y <b>ST</b> → Automatización. Se <b>reemplazan</b> los datos de los procesos que subas; los demás se conservan.</p>
        <table class="mini"><thead><tr><th>Hoja</th><th class="num">Filas</th><th class="num">Clientes</th><th>Proceso</th></tr></thead><tbody>
        ${hojas.map((h, i) => `<tr><td>${esc(h.label)}</td><td class="num">${int(h.filas.length)}</td><td class="num">${int(new Set(h.filas.map((x) => norm(x.cliente))).size)}</td>
          <td><select name="p${i}" style="width:auto"><option value="">No subir</option>${h.porFila ? `<option value="auto" selected>Según Empresa · IP ${int(h.filas.filter((x) => x.empresa === 'IP').length)} · ST ${int(h.filas.filter((x) => x.empresa === 'ST').length)}</option>` : ''}${PROCESOS.map((p) => `<option ${h.proceso === p ? 'selected' : ''}>${p}</option>`).join('')}</select></td></tr>`).join('')}
        </tbody></table>
        <label for="cl-tok" style="margin-top:10px;display:block">Token de GitHub</label><input id="cl-tok" name="token" type="password" value="${esc(A().token() || '')}" autocomplete="off">`,
      onSubmit: (fd) => {
        if (!fd.token) return 'Falta el token de GitHub.';
        const nuevas = hojas.flatMap((h, i) => (fd[`p${i}`] ? h.filas.map((x) => ({ ...x, proceso: fd[`p${i}`] === 'auto' ? x.proceso : fd[`p${i}`] })) : []));
        if (!nuevas.length) return 'Elige el proceso de al menos una hoja.';
        const procs = new Set(nuevas.map((x) => x.proceso));
        // Suma filas repetidas (mismo proceso, empresa, cliente y código)
        const m = new Map();
        for (const x of nuevas) { const key = [x.proceso, x.empresa, norm(x.cliente), x.codigo].join('|'); if (m.has(key)) m.get(key).cantidad += x.cantidad; else m.set(key, { ...x }); }
        const articulos = [...actual.filter((x) => !procs.has(x.proceso)), ...m.values()];
        (async () => {
          try {
            aviso('Publicando…');
            await A().publicar({ datos: { articulos } }, `Actualiza artículos por cliente (${[...procs].join(' y ')})`, fd.token);
            cache = null; aviso(`Listo: ${int(m.size)} artículos por cliente de ${[...procs].join(' y ')}. Los demás lo verán en 1 a 10 minutos.`); lista(root);
          } catch (e) { aviso(e.message || String(e)); }
        })();
      },
    });
  }

  // ---------- Catálogo con imágenes (PDF de SAP "R-059 Catálogo de Productos", uno por empresa) ----------
  // Cada fila del PDF trae CodSEIN, foto y descripción, agrupadas en secciones "FAMILIA Subfamilia" (p. ej. "NIVEL Capacitivo").
  // El CODSEIN de un artículo es la primera palabra de su descripción en el Excel de clientes. Las fotos se guardan como
  // miniaturas en catalogo/<empresa>/ del repositorio (no van cifradas); el índice (empresa, codsein, familia, foto) va
  // cifrado con los datos (COLS.catalogo).
  const EMPRESAS = { IP: 'Instruprocesos', ST: 'Sensortecsa' };
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.7.76/build/';
  const codseinDe = (desc) => { const m = /^\s*([A-Za-z0-9][A-Za-z0-9-]{4,15})\s/.exec(desc || ''); return m && /\d/.test(m[1]) ? m[1].toUpperCase() : ''; };
  // CODSEIN de un artículo: la columna "Código Comercial" del Excel; si no la trae, la primera palabra de la descripción
  const csDe = (x) => (x.codsein ? String(x.codsein).trim().toUpperCase() : codseinDe(x.descripcion));
  // Descripción sin el CODSEIN al inicio (si lo trae)
  const sinCodsein = (desc, cs) => { const d = String(desc || '').trim(); return cs && d.toUpperCase().startsWith(`${cs} `) ? d.slice(cs.length).trim() : d; };
  const titulo = (s) => String(s || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  let catKey = null, catIdx = new Map();
  function catalogo() {
    const rows = A().datos()?.catalogo || [];
    if (catKey !== rows) { catKey = rows; catIdx = new Map(rows.map((r) => [`${r.empresa}|${r.codsein}`, r])); }
    return catIdx;
  }
  // Ficha de catálogo de un artículo: primero en su empresa, si no en cualquiera
  const enCatalogo = (empresa, desc, codsein) => { const cs = codsein ? String(codsein).trim().toUpperCase() : codseinDe(desc); if (!cs) return null; const m = catalogo();
    return m.get(`${empresa}|${cs}`) || m.get(`IP|${cs}`) || m.get(`ST|${cs}`) || null; };
  const fotoHtml = (fc, desc) => (fc?.img ? `<img class="cl-img" src="${esc(fc.img)}" alt="" loading="lazy" data-zoom="${esc(fc.img)}" data-desc="${esc(desc)}">` : '<span class="cl-img sin"></span>');
  // Celdas de código (CODSEIN y referencia del fabricante) y de descripción (con foto) de un artículo
  const celdas = (x) => { const cs = csDe(x), fc = enCatalogo(x.empresa, x.descripcion, cs), desc = sinCodsein(x.descripcion, cs);
    return `<td class="cl-cod">${esc(cs || x.codigo)}${cs && cs !== x.codigo ? `<div class="cl-ref">Ref. ${esc(x.codigo)}</div>` : ''}</td>
      <td><div class="cl-art">${fotoHtml(fc, desc)}<div>${x.tag ? `<span class="cl-tag">${esc(x.tag)}</span> ` : ''}${esc(desc)}${fc?.sub ? ` <span class="muted cl-sub">· ${esc(fc.sub)}</span>` : ''}${x.porque ? `<div class="muted cl-porque">${esc(x.porque)}</div>` : ''}</div></div></td>`; };

  // ---------- Ventas por año y stock (los publica el sincronizador desde SAP) ----------
  const normC = (s) => norm(s).replace(/[^a-z0-9]+/g, ' ').trim();
  let vKey = null, vIdx = null;
  function ventas() {
    const d = A().datos() || {}, rows = d.ventasCli || [], st = d.stock || [];
    if (vIdx && vKey === rows && vIdx.st === st) return vIdx;
    const porCli = new Map(), porMes = new Map(), anios = new Set(), aniosMes = new Set();
    for (const r of rows) {
      const k = `${normC(r.cliente)}|${String(r.codsein).toUpperCase()}`, q = Number(r.cantidad) || 0;
      if (!porCli.has(k)) porCli.set(k, new Map());
      const m = porCli.get(k); m.set(r.anio, (m.get(r.anio) || 0) + q); anios.add(r.anio);
      // Mes a mes (sincronizador v11 en adelante): por cliente y artículo → año → 12 meses
      const mes = Number(r.mes);
      if (mes >= 1 && mes <= 12) {
        if (!porMes.has(k)) porMes.set(k, new Map());
        const pm = porMes.get(k); if (!pm.has(r.anio)) pm.set(r.anio, Array(12).fill(0));
        pm.get(r.anio)[mes - 1] += q; aniosMes.add(r.anio);
      }
    }
    const stock = new Map(st.map((r) => [`${r.empresa}|${String(r.codsein).toUpperCase()}`, Number(r.disponible)]));
    const min = anios.size ? Math.min(...anios) : 0, max = Math.max(new Date().getFullYear(), ...anios);
    vKey = rows; vIdx = { st, porCli, porMes, aniosMes, stock, anios: min ? Array.from({ length: max - min + 1 }, (_, i) => min + i) : [] };
    return vIdx;
  }
  // Stock disponible del artículo en su empresa (si no, en la otra); null si SAP no lo tiene como inventariable
  const stockDe = (x) => { const s = ventas().stock;
    for (const c of [csDe(x), String(x.codigo || '').toUpperCase()]) { if (!c) continue; const v = s.get(`${x.empresa}|${c}`) ?? s.get(`IP|${c}`) ?? s.get(`ST|${c}`); if (v != null) return v; }
    return null; };
  const stockHtml = (v) => (v == null ? '<span class="muted">—</span>' : `<span class="cl-stock ${v > 0 ? 'si' : 'no'}">${int(v)}</span>`);

  function cargarPdfjs() {
    return import(`${PDFJS}pdf.min.mjs`).then((m) => { m.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`; return m; })
      .catch(() => { throw new Error('No se pudo cargar el lector de PDF (revisa la conexión a internet).'); });
  }
  function progreso(msg) {
    let el = $('#cl-prog');
    if (!msg) { el?.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'cl-prog'; document.body.appendChild(el); }
    el.textContent = msg;
  }
  const mul = (m, c) => [m[0] * c[0] + m[1] * c[2], m[0] * c[1] + m[1] * c[3], m[2] * c[0] + m[3] * c[2], m[2] * c[1] + m[3] * c[3], m[4] * c[0] + m[5] * c[2] + c[4], m[4] * c[1] + m[5] * c[3] + c[5]];
  // Huella de 64 bits (promedio en 8×8) para reconocer la imagen genérica "sin foto", que se repite en muchas filas
  function huella(canvas) {
    const c = document.createElement('canvas'); c.width = c.height = 8;
    const x = c.getContext('2d'); x.drawImage(canvas, 0, 0, 8, 8);
    const d = x.getImageData(0, 0, 8, 8).data, g = [];
    for (let i = 0; i < 64; i++) g.push(d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11);
    const prom = g.reduce((s, v) => s + v, 0) / 64, desv = Math.sqrt(g.reduce((s, v) => s + (v - prom) ** 2, 0) / 64);
    return { h: g.map((v) => (v > prom ? 1 : 0)).join(''), plana: desv < 3 };
  }
  const aBlob = (canvas) => new Promise((ok) => canvas.toBlob((b) => ok(b), 'image/webp', 0.82));

  // Lee el PDF: secciones, CodSEIN de cada fila y la foto de la misma fila (recortada de la página dibujada)
  async function leerCatalogo(file) {
    const pdfjs = await cargarPdfjs();
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const OPS = pdfjs.OPS, S = 5, filas = [];
    let colCod = null, colDesc = null, seccion = '';
    for (let n = 1; n <= doc.numPages; n++) {
      progreso(`Leyendo el catálogo: página ${n} de ${doc.numPages}…`);
      const page = await doc.getPage(n), alto = page.getViewport({ scale: 1 }).height;
      const items = (await page.getTextContent()).items.filter((i) => i.str && i.str.trim())
        .map((i) => ({ s: i.str.trim(), x: i.transform[4], y: alto - i.transform[5], t: Math.abs(i.transform[3]) || i.height || 0 }));
      const hc = items.find((i) => /^cod\s*sein$/i.test(i.s)); if (hc) colCod = hc.x;
      const hd = items.find((i) => /^descripci[oó]n$/i.test(i.s)); if (hd) colDesc = hd.x;
      if (colCod == null) continue;
      // Imágenes de la página con su posición (siguiendo las transformaciones del dibujo)
      const ops = await page.getOperatorList(), imgs = [];
      let ctm = [1, 0, 0, 1, 0, 0]; const pila = [];
      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i], a = ops.argsArray[i];
        if (fn === OPS.save) pila.push(ctm);
        else if (fn === OPS.restore) ctm = pila.pop() || ctm;
        else if (fn === OPS.transform) ctm = mul(a, ctm);
        else if (fn === OPS.paintFormXObjectBegin) { pila.push(ctm); if (a?.[0]) ctm = mul(a[0], ctm); }
        else if (fn === OPS.paintFormXObjectEnd) ctm = pila.pop() || ctm;
        else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
          const xs = [ctm[4], ctm[0] + ctm[4], ctm[2] + ctm[4], ctm[0] + ctm[2] + ctm[4]], ys = [ctm[5], ctm[1] + ctm[5], ctm[3] + ctm[5], ctm[1] + ctm[3] + ctm[5]];
          const b = { x0: Math.min(...xs), x1: Math.max(...xs), top: alto - Math.max(...ys), bottom: alto - Math.min(...ys) };
          const cx = (b.x0 + b.x1) / 2;
          if (b.x1 - b.x0 > 8 && cx > colCod + 30 && cx < (colDesc || colCod + 200)) imgs.push(b);
        }
      }
      // Filas: secciones (texto grande a la izquierda) y CodSEIN (columna CodSEIN), en orden de arriba abajo
      const eventos = [];
      const lineas = new Map();
      for (const i of items) if (i.t > 8 && i.x < colCod) { const k = Math.round(i.y); const l = [...lineas.keys()].find((y) => Math.abs(y - k) < 3) ?? k; if (!lineas.has(l)) lineas.set(l, []); lineas.get(l).push(i); }
      for (const [y, its] of lineas) { const txt = its.filter((i) => i.t > 8).sort((a, b) => a.x - b.x).map((i) => i.s).join(' ').trim(); if (txt && !/^p[aá]gina/i.test(txt)) eventos.push({ y, sec: txt }); }
      for (const i of items) if (Math.abs(i.x - colCod) < 14 && hc !== i && /^[A-Z0-9-]{5,16}$/i.test(i.s) && /\d/.test(i.s) && (!hc || i.y > hc.y - 1)) eventos.push({ y: i.y, cod: i.s.toUpperCase() });
      eventos.sort((a, b) => a.y - b.y);
      let canvas = null;
      for (const e of eventos) {
        if (e.sec) { seccion = e.sec; continue; }
        const im = imgs.map((b) => ({ b, d: Math.abs((b.top + b.bottom) / 2 - e.y) })).filter((z) => z.d < 22).sort((a, b) => a.d - b.d)[0]?.b;
        const pal = seccion.split(/\s+/), todoMay = seccion === seccion.toUpperCase();
        const fila = { codsein: e.cod, familia: titulo(todoMay ? seccion : pal[0]), sub: todoMay ? '' : pal.slice(1).join(' '), pagina: n };
        if (im) {
          if (!canvas) { const vp = page.getViewport({ scale: S }); canvas = document.createElement('canvas'); canvas.width = vp.width; canvas.height = vp.height;
            await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise; }
          const w = (im.x1 - im.x0) * S, h = (im.bottom - im.top) * S, k = Math.min(1, 200 / Math.max(w, h));
          const t = document.createElement('canvas'); t.width = Math.max(1, Math.round(w * k)); t.height = Math.max(1, Math.round(h * k));
          t.getContext('2d').drawImage(canvas, im.x0 * S + 1, im.top * S + 1, w - 2, h - 2, 0, 0, t.width, t.height);
          Object.assign(fila, huella(t), { canvas: t });
        }
        filas.push(fila);
      }
      page.cleanup();
    }
    // La imagen genérica "sin foto" se repite en muchas filas: se descarta (también las imágenes en blanco)
    // (cada copia puede variar unos píxeles, así que se agrupan las huellas casi iguales)
    const dist = (a, b) => { let d = 0; for (let i = 0; i < 64; i++) if (a[i] !== b[i]) d++; return d; };
    const hs = filas.filter((f) => f.h).map((f) => f.h);
    let centro = null, max = 0;
    for (const h of new Set(hs)) { const c = hs.filter((x) => dist(x, h) <= 6).length; if (c > max) { max = c; centro = h; } }
    for (const f of filas) if (f.canvas && (f.plana || (max >= 20 && dist(f.h, centro) <= 6))) { f.canvas = null; f.generica = true; }
    // Un CodSEIN repetido en el PDF: queda la primera fila con foto
    const unicas = new Map();
    for (const f of filas) { const p = unicas.get(f.codsein); if (!p || (!p.canvas && f.canvas)) unicas.set(f.codsein, f); }
    return { paginas: doc.numPages, filas: [...unicas.values()] };
  }

  // Sube las fotos nuevas o cambiadas en un solo commit (API de Git de GitHub). GitHub limita cuántos archivos se crean
  // por minuto y por hora, así que las fotos no se suben una por una: van como texto (SVG con la imagen dentro) en
  // paquetes de 80 dentro del árbol del commit, unos pocos pedidos en total.
  async function subirFotos(empresa, fotos, token) {
    const { owner, repo, branch } = A().repo, api = `https://api.github.com/repos/${owner}/${repo}`;
    const gh = async (method, url, body) => {
      const r = await fetch(api + url, { method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      if (!r.ok) {
        const msg = (await r.json().catch(() => ({}))).message || '';
        const e = new Error(r.status === 401 ? 'El token de GitHub no es válido.'
          : (r.status === 403 || r.status === 429) && /rate limit|limite|abuse/i.test(msg) ? 'GitHub pausó las subidas por un momento (límite de uso). Espera unos minutos y vuelve a intentarlo.'
            : r.status === 403 || r.status === 404 ? 'El token de GitHub no tiene permiso de escritura sobre el repositorio.' : `GitHub respondió ${r.status} al subir las imágenes.`);
        e.status = r.status; throw e;
      }
      return r.json();
    };
    for (let intento = 0; intento < 3; intento++) {
      progreso('Preparando la subida de imágenes…');
      const ref = await gh('GET', `/git/ref/heads/${branch}`), padre = ref.object.sha;
      let tree = (await gh('GET', `/git/commits/${padre}`)).tree.sha;
      for (let i = 0; i < fotos.length; i += 80) {
        progreso(`Subiendo imágenes: ${Math.min(i + 80, fotos.length)} de ${fotos.length}…`);
        tree = (await gh('POST', '/git/trees', { base_tree: tree, tree: fotos.slice(i, i + 80).map((f) => ({ path: f.ruta, mode: '100644', type: 'blob', content: f.contenido })) })).sha;
      }
      progreso('Guardando las imágenes en el repositorio…');
      const commit = await gh('POST', '/git/commits', { message: `Catálogo ${EMPRESAS[empresa]}: ${fotos.length} imágenes`, tree, parents: [padre] });
      try { await gh('PATCH', `/git/refs/heads/${branch}`, { sha: commit.sha }); return; }
      catch (e) { if (e.status !== 422 && e.status !== 409) throw e; } // alguien publicó al mismo tiempo: se reintenta sobre lo nuevo
    }
    throw new Error('No se pudieron guardar las imágenes: el repositorio cambió varias veces. Inténtalo de nuevo.');
  }

  function dlgCatalogo(root) {
    window.openDialog({
      title: 'Cargar catálogo (PDF)',
      ok: 'Leer catálogo',
      body: `<p class="muted" style="margin-top:0">PDF del reporte de SAP <b>R-059 Catálogo de Productos</b>. La app toma el <b>CodSEIN</b>, la <b>foto</b> y la <b>sección</b> (p. ej. "NIVEL Capacitivo") de cada fila. Antes de publicar podrás revisar el resultado.</p>
        <div class="form-grid">
          <div><label for="cat-emp">¿De qué empresa es el catálogo?</label><select id="cat-emp" name="empresa" required><option value="">Elige…</option>${Object.entries(EMPRESAS).map(([k, v]) => `<option value="${k}">${v} (${k})</option>`).join('')}</select></div>
          <div><label for="cat-pdf">Archivo PDF</label><input id="cat-pdf" name="pdf" type="file" accept="application/pdf,.pdf" required></div>
        </div>`,
      onSubmit: (fd) => {
        if (!fd.empresa) return 'Elige si el catálogo es de Instruprocesos o de Sensortecsa.';
        if (!fd.pdf || !fd.pdf.size) return 'Elige el archivo PDF del catálogo.';
        const emp = fd.empresa, file = fd.pdf;
        setTimeout(async () => {
          try { const r = await leerCatalogo(file); progreso(); dlgRevisar(root, emp, r); }
          catch (e) { progreso(); aviso(e.message || String(e)); }
        }, 0);
      },
    });
  }

  function dlgRevisar(root, emp, r) {
    const actual = (A().datos()?.catalogo || []).filter((x) => x.empresa === emp);
    const conFoto = r.filas.filter((f) => f.canvas), sinFoto = r.filas.filter((f) => !f.canvas);
    const deClientes = new Set((A().datos()?.articulos || []).filter((x) => (x.empresa || '').toUpperCase() === emp).map(csDe).filter(Boolean));
    const enCat = new Set(r.filas.map((f) => f.codsein)), fotoSet = new Set(conFoto.map((f) => f.codsein));
    const cubiertos = [...deClientes].filter((c) => fotoSet.has(c)).length, noEsta = [...deClientes].filter((c) => !enCat.has(c)).length;
    const familias = [...new Set(r.filas.map((f) => f.familia))];
    const muestra = conFoto.slice(0, 60).map((f) => { const u = f.canvas.toDataURL('image/png'); return `<figure class="cl-mini"><img src="${u}" alt=""><figcaption>${esc(f.codsein)}</figcaption></figure>`; }).join('');
    window.openDialog({
      title: `Catálogo ${EMPRESAS[emp]}: revisa antes de publicar`,
      ok: 'Subir y publicar',
      body: `<ul class="cl-resumen">
          <li><b>${int(r.filas.length)}</b> productos en ${int(r.paginas)} páginas · <b>${int(conFoto.length)}</b> con foto · ${int(sinFoto.length)} sin foto${r.filas.some((f) => f.generica) ? ' (se descartó la imagen genérica "sin foto")' : ''}</li>
          <li><b>${int(familias.length)}</b> secciones: ${familias.slice(0, 12).map(esc).join(', ')}${familias.length > 12 ? '…' : ''}</li>
          <li>De los <b>${int(deClientes.size)}</b> artículos de ${EMPRESAS[emp]} que han comprado tus clientes: <b>${int(cubiertos)}</b> tendrán foto${noEsta ? ` · ${int(noEsta)} no aparecen en este catálogo` : ''}.</li>
          ${actual.length ? `<li>Reemplaza el catálogo anterior de ${EMPRESAS[emp]} (${int(actual.length)} productos). El de la otra empresa no cambia.</li>` : ''}
        </ul>
        <p class="muted" style="margin:6px 0">Primeras ${Math.min(60, conFoto.length)} fotos con su CodSEIN (revisa que correspondan):</p>
        <div class="cl-minis">${muestra || '<p class="muted">No se encontraron fotos.</p>'}</div>
        <label for="cat-tok" style="margin-top:10px;display:block">Token de GitHub</label><input id="cat-tok" name="token" type="password" value="${esc(A().token() || '')}" autocomplete="off">`,
      onSubmit: (fd) => {
        if (!fd.token) return 'Falta el token de GitHub.';
        setTimeout(() => publicarCatalogo(root, emp, r, fd.token), 0);
      },
    });
  }

  async function publicarCatalogo(root, emp, r, token) {
    try {
      const previo = new Map((A().datos()?.catalogo || []).filter((x) => x.empresa === emp).map((x) => [x.codsein, x]));
      const filas = [], fotos = [];
      for (const f of r.filas) {
        let img = '';
        if (f.canvas) {
          // La miniatura va dentro de un SVG (texto), que el navegador muestra como cualquier imagen
          const blob = await aBlob(f.canvas), w = f.canvas.width, h = f.canvas.height;
          const b64 = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
          const contenido = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><image width="${w}" height="${h}" href="data:${blob.type || 'image/png'};base64,${b64}"/></svg>`;
          const dig = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(contenido)))].slice(0, 4).map((b) => b.toString(16).padStart(2, '0')).join('');
          img = `catalogo/${emp.toLowerCase()}/${f.codsein.replace(/[^A-Z0-9-]/g, '')}-${dig}.svg`;
          if (previo.get(f.codsein)?.img !== img) fotos.push({ ruta: img, contenido });
        }
        filas.push({ empresa: emp, codsein: f.codsein, familia: f.familia, sub: f.sub, img });
      }
      if (fotos.length) await subirFotos(emp, fotos, token);
      progreso('Publicando el índice del catálogo…');
      const catalogoNuevo = [...(A().datos()?.catalogo || []).filter((x) => x.empresa !== emp), ...filas];
      await A().publicar({ datos: { catalogo: catalogoNuevo } }, `Catálogo ${EMPRESAS[emp]}: ${filas.length} productos`, token);
      progreso(); cache = null;
      aviso(`Listo: catálogo de ${EMPRESAS[emp]} con ${int(filas.length)} productos (${int(fotos.length)} fotos nuevas o cambiadas). Las fotos aparecen en 1 a 2 minutos.`);
      render(root);
    } catch (e) { progreso(); aviso(e.message || String(e)); }
  }

  // Al imprimir desde Clientes (botón, Ctrl+P o menú): marca de agua CONFIDENCIAL en cada hoja, y las fotos que aún no
  // se cargaron (se cargan al desplazarse) se piden de inmediato
  window.addEventListener('beforeprint', () => {
    if (!/^#clientes/.test(location.hash)) return;
    document.body.classList.add('cl-confidencial');
    $$('img.cl-img[loading="lazy"]').forEach((im) => { im.loading = 'eager'; });
  });
  window.addEventListener('afterprint', () => document.body.classList.remove('cl-confidencial'));

  // Ver la foto en grande
  function verFoto(src, desc) {
    window.openDialog({ title: desc.slice(0, 80), ok: 'Cerrar', body: `<div class="cl-zoom"><img src="${esc(src)}" alt=""></div>`, onSubmit: () => {} });
  }

  window.renderClientes = (root) => render(root);
})();
