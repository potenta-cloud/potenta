/* Potenta · Dashboard comercial (datos SAP cifrados con AES-GCM, se descifran en el navegador) */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const money = (n) => usd.format(Number(n) || 0);
  const int = (n) => new Intl.NumberFormat('es-EC').format(Math.round(Number(n) || 0));
  const pct = (n) => (n == null ? '—' : `${new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 }).format(n)}%`);
  const sum = (a, f) => a.reduce((s, r) => s + (f(r) || 0), 0);
  const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const MESES_L = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const PROCS = ['Instrumentación', 'Automatización', 'Líder comercial'];
  // Equipo comercial (se edita en Actualizar datos): ATD y ATV por proceso, el asesor comercial responde por la
  // suma de su proceso y el líder por la de todos los procesos
  const ORDEN_PROC = ['Automatización', 'Instrumentación'];
  const GRUPOS = [['Costa', 'Costa'], ['Sierra', 'Sierra'], ['Sin asignar', 'Sin región']];
  const GRUPOS_CARTERA = [['Global', ['C1', 'C2', 'C3']], ['Foránea', ['C5', 'C7', 'C8']], ['Sierra', ['S2', 'S3', 'PDV', 'CAP']], ['Otras', []]];
  const grupoCartera = (c) => (GRUPOS_CARTERA.find(([, cods]) => cods.includes(c)) || ['Otras'])[0];
  // Lista de asesores separada por grupo: Costa, Sierra y los que aún no tienen región
  const opcionesPorGrupo = (nombres, regionDe, sel) => GRUPOS.map(([g, label]) => {
    const xs = nombres.filter((a) => (regionDe(a) || 'Sin asignar') === g);
    return xs.length ? `<optgroup label="${label} (${xs.length})">${xs.map((a) => `<option ${sel === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  const estado = (v) => (v == null ? ['Sin meta', ''] : v >= 100 ? ['Cumple', 'ok'] : v >= 80 ? ['Cerca', 'info'] : v >= 60 ? ['En riesgo', 'warn'] : ['Crítico', 'bad']);
  let data = null; // datos descifrados de la sesión (PotentaAuth)
  const f = { anio: null, meses: [], region: 'Todas', empresa: 'Ambas', proceso: 'Todos', asesor: '', orden: 'facturado', marcaVista: 'valor', pest: 'resumen', filtAbierto: null };
  let ultimos = null;

  // ---------- Filtros ----------
  // Proceso: según el Equipo comercial (Actualizar datos); la hoja de procesos solo cuenta para quien no está en el equipo
  const nnomG = (x) => String(x ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const enDataG = (n, nombres) => { const k = nnomG(n), ws = k.split(' ').filter((w) => w.length > 2 && !w.endsWith('.'));
    const tiene = (x, pref) => ws.length > 1 && ws.every((w) => nnomG(x).split(' ').some((y) => (pref ? y.startsWith(w) || w.startsWith(y) : y === w)));
    return nombres.find((x) => nnomG(x) === k) || nombres.find((x) => tiene(x, false)) || nombres.find((x) => tiene(x, true)) || n; };
  let psMemo = { k: null, d: null, v: null };
  const procSet = () => {
    if (f.proceso === 'Todos') return null;
    if (psMemo.k === f.proceso && psMemo.d === data) return psMemo.v;
    const nombres = [...new Set([...data.facturas, ...data.metas].map((r) => r.asesor).filter(Boolean))];
    const eq = window.PotentaAuth.equipoDe(data), enEq = new Set(eq.map((x) => enDataG(x.asesor, nombres)));
    const xs = f.proceso === 'Líder comercial' ? eq.filter((x) => x.cargo === 'Líder') : eq.filter((x) => x.proceso === f.proceso && x.cargo !== 'Líder');
    const v = new Set(xs.map((x) => enDataG(x.asesor, nombres)));
    data.procesos.filter((r) => r.proceso === f.proceso && !enEq.has(r.asesor)).forEach((r) => v.add(r.asesor));
    psMemo = { k: f.proceso, d: data, v };
    return v;
  };
  const mesesDisp = () => [...new Set(data.facturas.filter((r) => r.anio === f.anio).map((r) => r.mes))].sort((a, b) => a - b);
  const mesesEf = () => { const d = mesesDisp(); return f.meses.length ? d.filter((m) => f.meses.includes(m)) : d; };
  function pasa(r, { ignorarAsesor = false } = {}) {
    const ps = procSet();
    return (f.region === 'Todas' || r.region === f.region) && (f.empresa === 'Ambas' || r.empresa === f.empresa) &&
      (ignorarAsesor || !f.asesor || r.asesor === f.asesor) && (!ps || ps.has(r.asesor));
  }
  const metasFiltradas = () => data.metas.filter((x) => pasa(x));

  // ---------- Render ----------
  function render(root) {
    data = window.PotentaAuth.datos();
    if (!data) { root.innerHTML = '<p class="muted">Inicia sesión para ver el dashboard.</p>'; return; }
    if (!data.facturas.length) { root.innerHTML = '<div class="page-head"><h1>Dashboard comercial</h1></div><div class="card"><p class="muted" style="margin:0">Todavía no hay ventas registradas a tu nombre en los datos de SAP.</p></div>'; return; }
    // Asesor comercial y líder ven a su equipo (su porción ya trae solo esas filas); ATD, ATV y demás asesores, solo lo suyo
    const cargo = window.PotentaAuth.esAsesor() ? window.PotentaAuth.cargo() : '';
    const deEquipo = cargo === 'Líder' || cargo === 'Asesor comercial';
    const asesor = window.PotentaAuth.esAsesor() && !deEquipo;
    // Datos nuevos (sincronizador o Excel): se mantienen los filtros si el año elegido sigue existiendo
    if (data !== ultimos) { ultimos = data; if (!data.facturas.some((r) => r.anio === f.anio)) { f.anio = null; f.meses = []; } }
    if (f.anio == null) f.anio = Math.max(...data.facturas.map((r) => r.anio));
    const ms = mesesEf();
    const base = data.facturas.filter((r) => r.anio === f.anio && pasa(r));
    const periodo = base.filter((r) => ms.includes(r.mes));
    // La meta es mensual: se multiplica por la cantidad de meses del periodo
    const nM = ms.length;
    const metas = metasFiltradas().map((x) => ({ ...x, meta: x.meta * nM }));
    const facturado = sum(periodo, (r) => r.valor);
    // Meta de la empresa por carteras (Actualizar datos → Metas por cartera): total = todas las carteras,
    // Costa = Global + Foránea, Sierra = S2, S3, PDV y CAP. Solo sin filtros de empresa, proceso ni asesor, y no para
    // asesores; con esos filtros (o para un asesor) la meta es la suma de las metas de los asesores
    const metaPorCartera = !window.PotentaAuth.esAsesor() && f.empresa === 'Ambas' && f.proceso === 'Todos' && !f.asesor;
    const REG_CART = { Costa: ['Global', 'Foránea'], Sierra: ['Sierra'], 'Sin asignar': [] };
    const metaCarteras = (gs) => sum(window.PotentaAuth.metasCarteraDe(data).filter((x) => !gs || gs.includes(grupoCartera(String(x.cartera).trim().toUpperCase()))), (x) => Number(x.meta));
    const metaMes = metaPorCartera ? metaCarteras(f.region === 'Todas' ? null : REG_CART[f.region] || []) : sum(metasFiltradas(), (x) => x.meta);
    const meta = metaMes * nM;
    const cumpl = meta > 0 ? (facturado / meta) * 100 : null;
    const clientes = new Set(periodo.map((r) => r.cliente)).size;

    // Mes en curso: avance según días hábiles (lunes a viernes) hasta la fecha de corte de los datos
    const corteISO = data.corte || data.facturas.reduce((m, r) => (r.fecha > m ? r.fecha : m), '');
    const cD = new Date(corteISO + 'T12:00');
    const cA = cD.getFullYear(), cM = cD.getMonth() + 1, cDia = cD.getDate();
    const habiles = (a, m, hasta) => { let n = 0; const fin = hasta ?? new Date(a, m, 0).getDate(); for (let d = 1; d <= fin; d++) { const w = new Date(a, m - 1, d).getDay(); if (w > 0 && w < 6) n++; } return n; };
    const habMes = habiles(cA, cM), habHechos = habiles(cA, cM, cDia), habResta = habMes - habHechos;
    const enCurso = f.anio === cA && ms.includes(cM) && habResta > 0;
    const avance = enCurso ? Math.max(1, habHechos) / habMes : 1;
    const fMeta = enCurso ? (nM - 1 + avance) / nM : 1; // parte de la meta del periodo que corresponde a la fecha de corte
    // Proyección al cierre del periodo: el mes en curso se lleva a mes completo al ritmo actual
    const proy = (rows) => sum(rows, (r) => (enCurso && r.anio === cA && r.mes === cM ? r.valor / avance : r.valor));
    // Mismo periodo del año anterior (en el mes en curso, solo hasta el mismo día)
    const hayAnt = data.facturas.some((r) => r.anio === f.anio - 1);
    const delAnt = (r) => r.anio === f.anio - 1 && ms.includes(r.mes) && !(enCurso && r.mes === cM && Number(String(r.fecha).slice(8, 10)) > cDia);
    const antRows = hayAnt ? data.facturas.filter((r) => delAnt(r) && pasa(r)) : [];
    const varPct = (v, a) => (hayAnt && a > 0 ? ((v - a) / a) * 100 : null);
    const varTxt = (v, a) => { const x = varPct(v, a); return x == null ? '<span class="muted">—</span>' : `<span class="${x >= 0 ? 'up' : 'down'}">${x >= 0 ? '▲' : '▼'} ${pct(Math.abs(x))}</span>`; };
    const antTot = sum(antRows, (r) => r.valor);
    const proyTot = proy(periodo);
    const pProy = meta > 0 ? (proyTot / meta) * 100 : null;
    const [estTxt, estCls] = estado(pProy);
    // Cierre del año al ritmo actual (solo para el año en curso)
    const anioEnCurso = f.anio === cA && cM <= 12;
    const mesesAnio = cM - 1 + (habResta > 0 ? Math.max(1, habHechos) / habMes : 1);
    const ytd = sum(base.filter((r) => r.mes <= cM), (r) => r.valor);
    const proyAnio = anioEnCurso && mesesAnio > 0 ? (ytd / mesesAnio) * 12 : null;
    const metaAnio = metaMes * 12;
    const periodoTxt = ms.length === 1 ? `${MESES_L[ms[0] - 1]} ${f.anio}` : ms.length === mesesDisp().length ? `${f.anio} completo (${MESES_L[ms[0] - 1]}–${MESES_L[ms[ms.length - 1] - 1]})` : `${ms.map((m) => MESES[m - 1]).join(', ')} ${f.anio}`;

    // Mensual
    const totMes = new Map(); base.forEach((r) => totMes.set(r.mes, (totMes.get(r.mes) || 0) + r.valor));
    const antMes = new Map(); (hayAnt ? data.facturas.filter((r) => r.anio === f.anio - 1 && pasa(r)) : []).forEach((r) => antMes.set(r.mes, (antMes.get(r.mes) || 0) + r.valor));
    const mensual = ms.map((m) => { const v = totMes.get(m) || 0, a = totMes.get(m - 1), an = antMes.get(m) || 0; return { mes: m, v, an, varr: a > 0 ? ((v - a) / a) * 100 : null }; });
    const maxMes = Math.max(1, ...mensual.map((m) => Math.max(m.v, m.an)));

    // Por empresa / región
    const grupo = (campo, valores) => valores.map((g) => {
      const fa = sum(periodo.filter((r) => r[campo] === g), (r) => r.valor);
      const me = sum(metas.filter((x) => x[campo] === g), (x) => x.meta);
      const an = sum(antRows.filter((r) => r[campo] === g), (r) => r.valor);
      const py = proy(periodo.filter((r) => r[campo] === g));
      return { g, fa, me, an, py, p: me > 0 ? (fa / me) * 100 : null, pp: me > 0 ? (py / me) * 100 : null };
    });
    const porEmpresa = grupo('empresa', ['ST', 'IP'].filter((e) => f.empresa === 'Ambas' || f.empresa === e));
    const porRegion = grupo('region', ['Costa', 'Sierra', 'Sin asignar'].filter((g) => f.region === 'Todas' || f.region === g));
    // Meta de cada región por carteras (ver metaPorCartera arriba)
    const regionPorCartera = metaPorCartera;
    if (regionPorCartera) porRegion.forEach((r) => { r.me = metaCarteras(REG_CART[r.g] || []) * nM; r.p = r.me > 0 ? (r.fa / r.me) * 100 : null; r.pp = r.me > 0 ? (r.py / r.me) * 100 : null; });

    // Por cartera, en cuadros agrupados: Global (C1-C3), Foránea (C5, C7, C8), Sierra (S2, S3, PDV, CAP) y Otras
    // Con la región Costa o Sierra (sin otros filtros), las carteras se ven igual que con Todas: las de ese grupo de carteras
    // (Costa = Global + Foránea, Sierra = Sierra), con todo lo facturado en ellas y su meta, sin importar la región del asesor
    const carteraPorRegion = !window.PotentaAuth.esAsesor() && (f.region === 'Costa' || f.region === 'Sierra') && f.empresa === 'Ambas' && f.proceso === 'Todos' && !f.asesor;
    const enRegCart = (c) => (REG_CART[f.region] || []).includes(grupoCartera(c));
    const filasCart = carteraPorRegion ? data.facturas.filter((r) => r.anio === f.anio && ms.includes(r.mes) && enRegCart(String(r.cartera ?? '').trim().toUpperCase())) : periodo;
    const cam = new Map();
    filasCart.forEach((r) => {
      const k = String(r.cartera ?? '').trim().toUpperCase() || 'Sin cartera';
      if (!cam.has(k)) cam.set(k, { c: k, g: grupoCartera(k), fa: 0, n: 0, cli: new Set() });
      const o = cam.get(k); o.fa += r.valor; o.n++; o.cli.add(r.cliente);
    });
    const metaTipo = (g) => sum(metas.filter((x) => x.tipo === g), (x) => x.meta);
    // Meta de la empresa por cartera (Actualizar datos → Metas por cartera): solo para administradores y lectores
    // y sin filtros de región, empresa, proceso ni asesor, porque es la meta de toda la empresa
    const verMetaCartera = !window.PotentaAuth.esAsesor() && (f.region === 'Todas' || carteraPorRegion) && f.empresa === 'Ambas' && f.proceso === 'Todos' && !f.asesor;
    const metaCart = new Map(verMetaCartera ? window.PotentaAuth.metasCarteraDe(data).map((x) => [String(x.cartera).trim().toUpperCase(), Number(x.meta) * nM])
      .filter(([c]) => !carteraPorRegion || enRegCart(c)) : []);
    metaCart.forEach((_, k) => { if (!cam.has(k)) cam.set(k, { c: k, g: grupoCartera(k), fa: 0, n: 0, cli: new Set() }); });
    cam.forEach((o) => { o.me = metaCart.get(o.c) || 0; o.p = o.me > 0 ? (o.fa / o.me) * 100 : null; });
    const gruposCartera = GRUPOS_CARTERA.map(([g, cods]) => {
      const xs = [...cam.values()].filter((c) => c.g === g)
        .sort((a, b) => (cods.indexOf(a.c) + 1 || 99) - (cods.indexOf(b.c) + 1 || 99) || b.fa - a.fa);
      const mc = sum(xs, (c) => c.me);
      const fa = sum(xs, (c) => c.fa), me = mc || (g === 'Global' || g === 'Foránea' ? metaTipo(g) : 0);
      return { g, cods, xs, fa, me, p: me > 0 ? (fa / me) * 100 : null };
    }).filter((x) => (x.fa || x.me || x.g !== 'Otras') && (!carteraPorRegion || (REG_CART[f.region] || []).includes(x.g)));
    // Carteras de Sierra facturadas por asesores de Costa: aparte, para validarlas como Costa
    const cruceSierra = (() => {
      const m = new Map();
      periodo.filter((r) => grupoCartera(String(r.cartera ?? '').trim().toUpperCase()) === 'Sierra' && r.region === 'Costa').forEach((r) => {
        const k = `${r.asesor}|${String(r.cartera).trim().toUpperCase()}`;
        if (!m.has(k)) m.set(k, { asesor: r.asesor, c: String(r.cartera).trim().toUpperCase(), fa: 0, n: 0 });
        const o = m.get(k); o.fa += r.valor; o.n++;
      });
      return [...m.values()].sort((a, b) => b.fa - a.fa);
    })();

    // Por asesor
    const am = new Map();
    const get = (a, reg) => { if (!am.has(a)) am.set(a, { asesor: a, region: reg, fa: 0, me: 0, n: 0, an: 0, py: 0 }); return am.get(a); };
    periodo.forEach((r) => { const o = get(r.asesor, r.region); o.fa += r.valor; o.n++; o.py += proy([r]); });
    metas.forEach((x) => { get(x.asesor, x.region).me += x.meta; });
    antRows.forEach((r) => { if (am.has(r.asesor)) am.get(r.asesor).an += r.valor; });
    let asesores = [...am.values()].map((o) => ({ ...o, p: o.me > 0 ? (o.fa / o.me) * 100 : null, pp: o.me > 0 ? (o.py / o.me) * 100 : null }));
    asesores.sort(f.orden === 'pct' ? (a, b) => (b.p ?? -1) - (a.p ?? -1) : f.orden === 'nombre' ? (a, b) => a.asesor.localeCompare(b.asesor, 'es') : (a, b) => b.fa - a.fa);
    const maxAs = Math.max(1, ...asesores.map((a) => Math.max(a.fa, a.me)));

    // Por proceso (equipo): sin filtro de región ni asesor; el de proceso elige qué grupo se ve; sí respeta meses y empresa
    const nnom = (x) => String(x ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const nombresData = [...new Set([...data.facturas, ...data.metas].map((r) => r.asesor).filter(Boolean))];
    // Busca el nombre tal como viene en SAP: igual, o que contenga las palabras del nombre (p. ej. "Ma. Danila Pinargote")
    const enData = (n) => { const k = nnom(n), ws = k.split(' ').filter((w) => w.length > 2 && !w.endsWith('.'));
      const tiene = (x, pref) => ws.length > 1 && ws.every((w) => nnom(x).split(' ').some((y) => (pref ? y.startsWith(w) || w.startsWith(y) : y === w)));
      return nombresData.find((x) => nnom(x) === k) || nombresData.find((x) => tiene(x, false)) || nombresData.find((x) => tiene(x, true)) || n; };
    const empOk = (r) => f.empresa === 'Ambas' || r.empresa === f.empresa;
    const facEq = data.facturas.filter((r) => r.anio === f.anio && ms.includes(r.mes) && empOk(r));
    const antEq = hayAnt ? data.facturas.filter((r) => delAnt(r) && empOk(r)) : [];
    const deAsesor = (n) => {
      const a = enData(n), rs = facEq.filter((r) => r.asesor === a);
      const fa = sum(rs, (r) => r.valor), me = sum(data.metas.filter((x) => x.asesor === a && empOk(x)), (x) => x.meta) * nM;
      const py = proy(rs), an = sum(antEq.filter((r) => r.asesor === a), (r) => r.valor);
      return { nombre: a, fa, me, py, an, p: me > 0 ? (fa / me) * 100 : null, pp: me > 0 ? (py / me) * 100 : null };
    };
    const juntar = (nombre, rows) => { const fa = sum(rows, (r) => r.fa), me = sum(rows, (r) => r.me), py = sum(rows, (r) => r.py), an = sum(rows, (r) => r.an);
      return { nombre, fa, me, py, an, p: me > 0 ? (fa / me) * 100 : null, pp: me > 0 ? (py / me) * 100 : null }; };
    const miembros = window.PotentaAuth.equipoDe(data);
    const yo = window.PotentaAuth.esAsesor() ? miembros.find((x) => window.PotentaAuth.mismoNombre(x.asesor, window.PotentaAuth.sesion().asesor)) : null;
    const nomProcs = [...new Set(miembros.filter((x) => x.proceso && x.cargo !== 'Líder').map((x) => x.proceso))]
      .sort((a, b) => ((ORDEN_PROC.indexOf(a) + 1 || 99) - (ORDEN_PROC.indexOf(b) + 1 || 99)) || a.localeCompare(b, 'es'));
    // La meta del asesor comercial es la meta de su proceso y la del líder (ST + IP) la de todo el equipo: no se suman
    // las metas de los demás. El total suma lo facturado por ATD + ATV + lo que vendió el asesor comercial (o el líder)
    const conMeta = (r, me) => ({ ...r, me, p: me > 0 ? (r.fa / me) * 100 : null, pp: me > 0 ? (r.py / me) * 100 : null });
    const RANGO = { ATD: 1, ATV: 2, 'Asesor comercial': 3 };
    let equipo = nomProcs.map((nombre) => {
      const todos = miembros.filter((x) => x.proceso === nombre && RANGO[x.cargo])
        .sort((a, b) => RANGO[a.cargo] - RANGO[b.cargo] || a.asesor.localeCompare(b.asesor, 'es')).map((x) => ({ ...deAsesor(x.asesor), cargo: x.cargo }));
      const jefesR = todos.filter((a) => a.cargo === 'Asesor comercial');
      // en su propia fila el asesor comercial muestra solo lo que vendió; su meta va en el total del proceso
      const as = todos.map((a) => (a.cargo === 'Asesor comercial' ? conMeta(a, 0) : a));
      // si el asesor comercial no tiene meta cargada, la meta del proceso es la suma de las de sus ATD y ATV
      const propia = sum(jefesR, (a) => a.me), base = sum(todos.filter((a) => a.cargo !== 'Asesor comercial'), (a) => a.me);
      return { nombre, as, jefes: jefesR.map((a) => a.nombre), sumada: !propia && base > 0, sub: conMeta(juntar(`Total ${nombre}`, as), propia || base) };
    });
    const lideresR = miembros.filter((x) => x.cargo === 'Líder').map((x) => ({ ...deAsesor(x.asesor), cargo: 'Líder' }));
    const lideres = lideresR.map((a) => conMeta(a, 0));
    const metaLider = sum(lideresR, (a) => a.me), metaProcs = sum(equipo, (e) => e.sub.me);
    const liderSumada = !metaLider && metaProcs > 0;
    let lider = conMeta(juntar('Total equipo comercial', [...equipo.map((e) => e.sub), ...lideres]), metaLider || metaProcs);
    // Qué parte del equipo se muestra: admin, lector y líder todo; asesor comercial su proceso; ATD/ATV solo su fila
    let miFila = null;
    // filtro de proceso: solo ese proceso (o solo el líder y el total del equipo)
    if (f.proceso === 'Líder comercial') equipo = [];
    else if (f.proceso !== 'Todos') { equipo = equipo.filter((e) => e.nombre === f.proceso); lider = null; }
    if (cargo === 'Asesor comercial') { equipo = equipo.filter((e) => e.nombre === yo.proceso); lider = null; }
    else if (asesor) { equipo = []; lider = null; if (yo && (yo.cargo === 'ATD' || yo.cargo === 'ATV')) miFila = { ...deAsesor(yo.asesor), cargo: yo.cargo, proceso: yo.proceso }; }

    // Cotizaciones
    const cot = data.cotizaciones.filter((r) => r.anio === f.anio && ms.includes(r.mes) && pasa(r));
    const resumen = (rows) => {
      const g = rows.filter((r) => r.resultado === 'Ganada'); const d = g.map((r) => r.dias).filter((v) => v != null);
      const vc = sum(rows, (r) => r.valor), vg = sum(g, (r) => r.valor);
      return { env: rows.length, gan: g.length, ab: rows.filter((r) => r.resultado === 'Abierta').length, per: rows.filter((r) => r.resultado === 'Cerrada sin venta').length,
        conv: rows.length ? (g.length / rows.length) * 100 : null, convV: vc ? (vg / vc) * 100 : null, vc, vg, dias: d.length ? sum(d, (x) => x) / d.length : null };
    };
    const ck = resumen(cot);
    const cotAs = [...new Set(cot.map((r) => r.asesor))].map((a) => ({ asesor: a, ...resumen(cot.filter((r) => r.asesor === a)) })).sort((a, b) => b.env - a.env);

    // Marcas
    const lineas = data.productos.filter((r) => r.anio === f.anio && ms.includes(r.mes) && pasa(r));
    const mm = new Map(); const totLin = sum(lineas, (r) => r.valor);
    lineas.forEach((r) => { if (!mm.has(r.marca)) mm.set(r.marca, { marca: r.marca, u: 0, v: 0, fs: new Set() }); const o = mm.get(r.marca); o.u += r.cantidad; o.v += r.valor; o.fs.add(r.empresa + r.factura); });
    const marcas = [...mm.values()].sort(f.marcaVista === 'valor' ? (a, b) => b.v - a.v : (a, b) => b.u - a.u);

    // Top clientes: con su parte del total, la variación frente al año anterior y enlace a su ficha (pestaña Clientes)
    const cm = new Map(); periodo.forEach((r) => cm.set(r.cliente, (cm.get(r.cliente) || 0) + r.valor));
    const cmAnt = new Map(); antRows.forEach((r) => cmAnt.set(r.cliente, (cmAnt.get(r.cliente) || 0) + r.valor));
    const topCli = [...cm.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const normCli = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const conFicha = window.PotentaAuth.vistas().includes('clientes') ? new Set((data.articulos || []).map((r) => normCli(r.cliente))) : new Set();
    const cliHtml = (c) => (conFicha.has(normCli(c)) ? `<a href="#clientes/${encodeURIComponent(normCli(c))}" title="Ver su ficha: lo que ha comprado y qué ofrecerle">${esc(c)}</a>` : esc(c));
    // Ayuda plegable (ⓘ) junto al título de cada sección, en lugar de párrafos largos
    const ayuda = (html) => (html ? `<details class="c-ayuda no-print"><summary title="¿Cómo se lee?" aria-label="¿Cómo se lee?">ⓘ</summary><div class="c-ayuda-txt">${html}</div></details>` : '');
    const titulo = (t, html, extra = '') => `<div class="c-tit"><h2>${t}</h2>${ayuda(html)}${extra}</div>`;

    const asesorOpts = [...new Set([...data.facturas, ...data.metas].filter((r) => pasa(r, { ignorarAsesor: true })).map((r) => r.asesor))].sort((a, b) => a.localeCompare(b, 'es'));
    const regionAs = new Map();
    [...data.procesos, ...data.facturas, ...data.metas].forEach((r) => { if (r.region && r.region !== 'Sin asignar') regionAs.set(r.asesor, r.region); });
    // Asesores frente a su meta, en bloques Costa / Sierra / Sin región con su subtotal
    const bloques = GRUPOS.map(([g, label]) => {
      const xs = asesores.filter((a) => (regionAs.get(a.asesor) || 'Sin asignar') === g);
      const fa = sum(xs, (a) => a.fa), me = sum(xs, (a) => a.me), an = sum(xs, (a) => a.an), py = sum(xs, (a) => a.py);
      return { g, label, xs, fa, me, an, py, p: me > 0 ? (fa / me) * 100 : null, pp: me > 0 ? (py / me) * 100 : null };
    }).filter((b) => b.xs.length);
    const disp = mesesDisp();
    // Columnas de proyección y año anterior (tabla de asesores)
    const extra = (o) => (enCurso ? `<td class="num">${money(o.py)}${o.me ? ` <span class="muted">· ${pct(o.pp)}</span>` : ''}</td><td class="num">${o.me > o.fa ? money((o.me - o.fa) / habResta) : o.me ? '<span class="up">Cumplida</span>' : '—'}</td>` : '')
      + (hayAnt ? `<td class="num" title="${f.anio - 1}: ${money(o.an)}">${varTxt(o.fa, o.an)}</td>` : '');
    const chip = (attr, val, cur, label = val) => `<button class="chip ${cur ? 'on' : ''}" data-${attr}="${esc(val)}">${esc(label)}</button>`;
    const barra = (fa, me, max) => `<div class="pbar" title="Facturado ${money(fa)} · Meta ${money(me)}">${me > 0 ? `<span class="pm" style="width:${(me / max) * 100}%"></span>` : ''}<span class="pf ${me > 0 && fa >= me ? 'ok' : ''}" style="width:${(fa / max) * 100}%"></span></div>`;
    const grupoCard = (tit, rows, nota) => `<div class="card">${titulo(tit, nota)}<div style="overflow-x:auto"><table class="mini c-resp"><thead><tr><th class="nosort"></th><th class="nosort num">Facturado</th><th class="nosort num">Meta</th><th class="nosort num">Cumpl.</th>${enCurso ? '<th class="nosort num">Proyección</th>' : ''}${hayAnt ? '<th class="nosort num">vs. año ant.</th>' : ''}</tr></thead><tbody>${
      rows.map((r) => `<tr><td><b>${esc(r.g === 'Sin asignar' ? 'Sin región' : r.g)}</b></td><td class="num">${money(r.fa)}</td><td class="num muted">${r.me ? money(r.me) : '—'}</td><td class="num">${r.p == null ? '—' : enCurso ? pct(r.p) : `<span class="badge ${estado(r.p)[1]}">${pct(r.p)}</span>`}</td>${enCurso ? `<td class="num">${r.pp == null ? money(r.py) : `<span class="badge ${estado(r.pp)[1]}">${pct(r.pp)}</span>`}</td>` : ''}${hayAnt ? `<td class="num" title="Año anterior: ${money(r.an)}">${varTxt(r.fa, r.an)}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>`;

    const corte = new Date((data.corte || data.facturas.reduce((m, r) => (r.fecha > m ? r.fecha : m), '')) + 'T12:00').toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' });
    // Pestañas dentro de Comercial y resumen de los filtros elegidos (se ve con los filtros plegados)
    const PESTS = [['resumen', 'Resumen'], ['equipo', miFila ? 'Mi aporte' : asesor ? 'Mi meta' : 'Equipo'], ['carteras', 'Carteras'], ['clientes', 'Clientes']];
    if (!PESTS.some(([k]) => k === f.pest)) f.pest = 'resumen';
    if (f.filtAbierto == null) f.filtAbierto = window.innerWidth > 640;
    // Alertas: lo que conviene revisar con los filtros actuales (cada una lleva a su pestaña o a la ficha del cliente)
    const alertas = [];
    if (!asesor) {
      const conM = asesores.filter((a) => a.me > 0), est = (a) => (enCurso ? a.pp : a.p);
      const crit = conM.filter((a) => est(a) < 60).sort((a, b) => est(a) - est(b));
      if (crit.length) alertas.push(['bad', `<b>${crit.length} ${crit.length === 1 ? 'asesor en estado crítico' : 'asesores en estado crítico'}</b>${enCurso ? ' según la proyección' : ''}: ${crit.slice(0, 4).map((a) => `${esc(a.asesor)} (${pct(est(a))})`).join(', ')}${crit.length > 4 ? ` y ${crit.length - 4} más` : ''}.`, 'equipo']);
      const ok = conM.filter((a) => a.fa >= a.me);
      if (ok.length) alertas.push(['ok', `<b>${ok.length} ${ok.length === 1 ? 'asesor ya cumplió' : 'asesores ya cumplieron'}</b> su meta del periodo: ${ok.slice(0, 4).map((a) => esc(a.asesor)).join(', ')}${ok.length > 4 ? ` y ${ok.length - 4} más` : ''}.`, 'equipo']);
    }
    const cartCero = [...cam.values()].filter((k) => k.me > 0 && k.fa <= 0);
    if (cartCero.length) alertas.push(['warn', `<b>${cartCero.length === 1 ? 'Cartera sin facturas' : `${cartCero.length} carteras sin facturas`}</b> en el periodo: ${cartCero.map((k) => `${esc(k.c)} (meta ${money(k.me)})`).join(', ')}.`, 'carteras']);
    if (hayAnt) {
      const caen = [...cmAnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([c, a]) => ({ c, a, v: cm.get(c) || 0 })).filter((x) => x.v < x.a * 0.7);
      caen.slice(0, 3).forEach((x) => alertas.push(['warn', x.v
        ? `${cliHtml(x.c)} compró <b>${pct(((x.a - x.v) / x.a) * 100)} menos</b> que en el mismo periodo de ${f.anio - 1} (${money(x.v)} frente a ${money(x.a)}).`
        : `${cliHtml(x.c)} <b>no ha comprado</b> en el periodo; en el mismo periodo de ${f.anio - 1} compró ${money(x.a)}.`, '']));
      if (caen.length > 3) alertas.push(['info', `Otros ${caen.length - 3} de los principales clientes de ${f.anio - 1} también compran menos.`, 'clientes']);
    }
    const ICO = { bad: '⚠', warn: '●', ok: '✔', info: 'ⓘ' }, ETQ = { bad: 'Crítico', warn: 'Revisar', ok: 'Bien', info: 'Dato' };
    const alertasHtml = alertas.length ? `<div class="card c-alertas" data-p="resumen" style="margin-bottom:16px">${titulo('Para revisar', 'Avisos automáticos con los filtros elegidos: asesores en estado crítico (por debajo del 60 % de su meta) o que ya cumplieron, carteras con meta y sin facturas, y principales clientes del año anterior que compran al menos 30 % menos.')}
      <ul class="alertas">${alertas.map(([c, t, ir]) => `<li class="${c}"><span class="c-al-ico" title="${ETQ[c]}" aria-label="${ETQ[c]}">${ICO[c]}</span><span>${t}${ir ? ` <button class="c-ir" data-ir="${ir}">Ver</button>` : ''}</span></li>`).join('')}</ul></div>` : '';
    // Avance del mes día a día: facturado acumulado frente a la meta (repartida por días hábiles) y al mismo mes del año anterior
    const mAc = enCurso ? cM : ms[ms.length - 1];
    const diasMes = new Date(f.anio, mAc, 0).getDate(), hastaDia = f.anio === cA && mAc === cM ? cDia : f.anio > cA || (f.anio === cA && mAc > cM) ? 0 : diasMes;
    const porDia = (rows) => { const v = Array(diasMes + 1).fill(0); rows.forEach((r) => { const d = Number(String(r.fecha).slice(8, 10)); if (d >= 1 && d <= diasMes) v[d] += r.valor; }); for (let d = 1; d <= diasMes; d++) v[d] += v[d - 1]; return v; };
    const acum = { mes: mAc, dias: diasMes, hasta: hastaDia, fac: porDia(base.filter((r) => r.mes === mAc)),
      ant: hayAnt ? porDia(data.facturas.filter((r) => r.anio === f.anio - 1 && r.mes === mAc && pasa(r))) : null,
      meta: metaMes > 0 ? Array.from({ length: diasMes + 1 }, (_, d) => (metaMes * habiles(f.anio, mAc, d)) / (habiles(f.anio, mAc) || 1)) : null };
    const acumHtml = `<div class="card" data-p="resumen" style="margin-bottom:16px">${titulo(`Avance de ${MESES_L[mAc - 1]} día a día`, `Lo facturado acumulado en ${MESES_L[mAc - 1]} ${f.anio}${acum.meta ? ', frente a la meta del mes repartida por días hábiles (si la línea naranja va por encima de la de la meta, vamos bien)' : ''}${acum.ant ? ` y frente a lo acumulado en ${MESES_L[mAc - 1]} ${f.anio - 1}` : ''}. Pasa el dedo o el cursor por el gráfico para ver cada día.${ms.length > 1 ? ' Con varios meses elegidos se muestra el último.' : ''}`)}
      <div class="c-acum-ley"><span><i class="c-l fac"></i>${f.anio}</span>${acum.meta ? `<span><i class="c-l meta"></i>Meta ${money(metaMes)}</span>` : ''}${acum.ant ? `<span><i class="c-l ant"></i>${f.anio - 1}</span>` : ''}</div>
      <div class="c-acum" role="img" aria-label="Facturado acumulado de ${MESES_L[mAc - 1]}: ${money(acum.fac[acum.hasta] || 0)}${acum.meta ? ` de una meta de ${money(metaMes)}` : ''}"></div></div>`;
    const filtTxt = [periodoTxt, f.region !== 'Todas' ? (f.region === 'Sin asignar' ? 'Sin región' : f.region) : '', f.proceso !== 'Todos' ? f.proceso : '', f.asesor].filter(Boolean).join(' · ');
    root.innerHTML = `
      <div class="print-head">
        <img src="assets/potenta-icono.svg" alt="" width="34" height="37">
        <div><div class="ph-name">POTENTA</div><div class="ph-sub">Informe comercial</div></div>
        <div class="ph-meta">Generado el ${esc(new Date().toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }))}<br>Datos SAP hasta el ${esc(corte)}</div>
      </div>
      <div class="page-head"><h1>${asesor ? `Mis ventas · ${esc(window.PotentaAuth.sesion().asesor)}` : deEquipo ? `Mi equipo · ${esc(cargo === 'Líder' ? 'Líder comercial' : `Asesor comercial ${yo.proceso}`)}` : 'Dashboard comercial'}</h1>
        <span class="muted head-actions" style="font-size:.85rem"><span class="no-print">Datos SAP hasta el ${esc(corte)}</span> <button class="small-btn" id="c-pdf" title="Descargar este informe en PDF con los filtros actuales">⬇ Descargar PDF</button> <button class="small-btn" id="c-xls" title="Descargar todas las tablas de esta pantalla en Excel, con los filtros actuales">⬇ Excel</button>${window.PotentaAuth.esAdmin() ? '<a class="small-btn" href="#importar" title="Subir un Excel nuevo de SAP">⬆ Actualizar desde Excel</a>' : ''}</span>
      </div>
      <p class="print-filtros"><span class="print-pest"></span><b>Periodo:</b> ${esc(periodoTxt)} · <b>Región:</b> ${esc(f.region === 'Sin asignar' ? 'Sin región' : f.region)} · <b>Proceso:</b> ${esc(f.proceso)} · <b>Asesor:</b> ${esc(f.asesor || 'Todos')}</p>

      <div class="c-fija no-print">
      <div class="c-pest" role="tablist">${PESTS.map(([k, l]) => `<button role="tab" class="c-pest-b ${f.pest === k ? 'on' : ''}" data-pest="${k}" aria-selected="${f.pest === k}">${l}</button>`).join('')}</div>
      <button class="c-pest-f small" hidden title="${esc(filtTxt)}">Filtros</button>
      </div>
      <details class="c-filt no-print" ${f.filtAbierto ? 'open' : ''}><summary><span class="c-filt-t">Filtros</span><span class="c-filt-r">${esc(filtTxt)}</span><span class="c-filt-x" aria-hidden="true"></span></summary>
      <div class="card filtros">
        <div class="frow"><span class="flabel">Meses</span><div class="chips">
          ${chip('atajo', 'todo', !f.meses.length, 'Todo el año')}${chip('atajo', 'ult3', false, 'Últimos 3')}
          ${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => `<button class="chip ${f.meses.length && f.meses.includes(m) ? 'on' : ''}" data-mes="${m}" ${disp.includes(m) ? '' : 'disabled'}>${MESES[m - 1]}</button>`).join('')}
        </div></div>
        <div class="frow"><span class="flabel">Región</span><div class="chips">${['Todas', 'Costa', 'Sierra', 'Sin asignar'].map((r) => chip('region', r, f.region === r, r === 'Sin asignar' ? 'Sin región' : r)).join('')}</div></div>
        <div class="frow"><span class="flabel">Proceso</span><div class="chips">${['Todos', ...PROCS].map((p) => chip('proceso', p, f.proceso === p)).join('')}</div></div>
        <div class="frow" ${asesor ? 'hidden' : ''}><span class="flabel">Asesor</span><select id="c-asesor" style="max-width:320px"><option value="">Todos los asesores</option>${opcionesPorGrupo(asesorOpts, (a) => regionAs.get(a), f.asesor)}</select>
          <button class="small" id="c-reset">Quitar filtros</button></div>
      </div>
      </details>

      ${(() => {
        // Barra de avance: lo facturado, dónde deberíamos ir a la fecha (ritmo) y la proyección al cierre, frente a la meta
        const esperado = meta * fMeta, escala = Math.max(meta, facturado, enCurso ? proyTot : 0) || 1, w = (v) => `${Math.min(100, (v / escala) * 100)}%`;
        const estHoy = meta > 0 ? estado(enCurso ? pProy : cumpl) : null;
        const mini = [
          enCurso ? ['Proyección al cierre', money(proyTot), meta ? `${pct(pProy)} de la meta · ${habHechos} de ${habMes} días hábiles` : `${habHechos} de ${habMes} días hábiles`] : ['Facturas', int(periodo.length), `Ticket promedio ${money(periodo.length ? facturado / periodo.length : 0)}`],
          hayAnt ? [`Frente a ${f.anio - 1}`, varTxt(facturado, antTot), `${money(antTot)} en el mismo periodo`] : null,
          ['Clientes atendidos', int(clientes), `Ticket promedio ${money(periodo.length ? facturado / periodo.length : 0)}`],
          ['Cotizaciones ganadas', pct(ck.conv), `${int(ck.gan)} de ${int(ck.env)} · ${pct(ck.convV)} en valor`],
        ].filter(Boolean);
        return `<div class="card c-hero" data-p="resumen">
          <div class="c-hero-top">
            <div><div class="c-hero-lbl">Facturado · ${esc(periodoTxt)}</div><div class="c-hero-val">${money(facturado)}</div>
              <div class="c-hero-sub">${meta > 0 ? `de una meta de <b>${money(meta)}</b>${nM > 1 ? ` <span class="muted">(${nM} meses × ${money(meta / nM)})</span>` : ''}` : 'Con estos filtros no hay meta cargada'}</div></div>
            ${meta > 0 ? `<div class="c-hero-pct"><div class="c-hero-num">${pct(cumpl)}</div><div class="muted">de la meta</div>${estHoy ? `<span class="badge ${estHoy[1]}" title="${enCurso ? 'Según la proyección al cierre' : 'Según lo facturado'}">${estHoy[0]}</span>` : ''}</div>` : ''}
          </div>
          ${meta > 0 ? `<div class="c-meta" role="img" aria-label="Facturado ${money(facturado)} de ${money(meta)}">
              ${enCurso ? `<span class="c-meta-proy" style="width:${w(proyTot)}" title="Proyección al cierre: ${money(proyTot)}"></span>` : ''}
              <span class="c-meta-fac ${estHoy ? estHoy[1] : ''}" style="width:${w(facturado)}" title="Facturado: ${money(facturado)}"></span>
              <span class="c-meta-linea" style="left:${w(meta)}" title="Meta: ${money(meta)}"></span>
              ${enCurso ? `<span class="c-meta-hoy" style="left:${w(esperado)}" title="A la fecha deberíamos ir en ${money(esperado)}"></span>` : ''}
            </div>
            <div class="c-meta-ley"><span><i class="c-k fac ${estHoy ? estHoy[1] : ''}"></i>Facturado ${money(facturado)}</span>
              ${enCurso ? `<span><i class="c-k hoy"></i>A hoy deberíamos ir en ${money(esperado)} (${pct(fMeta * 100)})</span><span><i class="c-k proy"></i>Proyección ${money(proyTot)}</span>` : ''}
              <span><i class="c-k meta"></i>Meta ${money(meta)}</span></div>
            <p class="c-hero-txt">${facturado >= meta ? `✔ Meta superada por <b>${money(facturado - meta)}</b>.` : `Faltan <b>${money(meta - facturado)}</b>${enCurso && habResta ? `: <b>${money((meta - facturado) / habResta)}</b> por día hábil en los ${habResta} que quedan de ${MESES_L[cM - 1]}` : ''}.`}</p>` : ''}
          <div class="c-mini">${mini.map(([l, v, s]) => `<div class="c-mini-i"><div class="label">${l}</div><div class="value">${v}</div><div class="sub">${s}</div></div>`).join('')}</div>
          ${proyAnio != null ? `<p class="c-anio">Año ${f.anio}: llevamos <b>${money(ytd)}</b>; al ritmo del año cerraríamos en unos <b>${money(proyAnio)}</b>${metaAnio > 0 ? `, el <b>${pct((proyAnio / metaAnio) * 100)}</b> de la meta anual de ${money(metaAnio)}` : ''}.</p>` : ''}
        </div>`;
      })()}

      ${alertasHtml}
      ${acumHtml}

      <div class="grid-2" data-p="resumen"><div class="card">${titulo('Por empresa', '<b>Contribución</b>: qué parte de lo facturado aporta cada empresa.')}<div style="overflow-x:auto"><table class="mini c-resp"><thead><tr><th class="nosort"></th><th class="nosort num">Facturado</th><th class="nosort num">Contribución</th>${enCurso ? '<th class="nosort num">Proyección</th>' : ''}${hayAnt ? '<th class="nosort num">vs. año ant.</th>' : ''}</tr></thead><tbody>${
        porEmpresa.map((r) => `<tr><td><b>${esc(r.g)}</b></td><td class="num">${money(r.fa)}</td><td class="num"><b>${pct(facturado ? (r.fa / facturado) * 100 : null)}</b></td>${enCurso ? `<td class="num">${money(r.py)}</td>` : ''}${hayAnt ? `<td class="num" title="Año anterior: ${money(r.an)}">${varTxt(r.fa, r.an)}</td>` : ''}</tr>`).join('')}</tbody></table></div></div>${grupoCard('Por región', porRegion, regionPorCartera ? 'Meta por carteras: Costa = Global + Foránea · Sierra = S2, S3, PDV y CAP.' : '')}</div>

      ${equipo.length || lider || miFila ? `<div class="card" data-p="equipo" style="margin-bottom:16px">
        ${titulo(miFila ? 'Mi aporte' : 'Por proceso', `${miFila
          ? `Lo que facturaste frente a tu propia meta como <b>${esc(miFila.cargo)}</b> de ${esc(miFila.proceso || 'tu proceso')}. Todo lo que facturas suma a la meta del proceso.`
          : 'ATD y ATV frente a su propia meta. La meta del <b>asesor comercial</b> es la meta del proceso (si no tiene una cargada, se usa la suma de las metas de sus ATD y ATV): el total suma lo facturado por sus ATD, ATV y lo que vendió el asesor comercial, frente a esa meta. <b>Aporte</b> es qué parte de la meta del grupo cubre lo que facturó cada uno.'
            + (lider ? ' La meta del <b>líder comercial</b> (ST + IP) es la meta del equipo: el total suma los procesos y lo que vendió el líder, frente a esa meta.' : '')} Respeta los meses y la empresa elegidos; no depende de los filtros de región, proceso ni asesor.`)}
        ${miFila ? `<div class="kpis" style="margin-bottom:12px">
          <div class="kpi tile"><div class="label">Aporte a ${esc(miFila.proceso || 'tu proceso')}</div><div class="value" style="font-size:1.25rem">${money(miFila.fa)}</div><div class="sub">${int(facEq.filter((r) => r.asesor === miFila.nombre).length)} facturas</div></div>
          <div class="kpi tile"><div class="label">Mi meta</div><div class="value" style="font-size:1.25rem">${miFila.me ? money(miFila.me) : '—'}</div><div class="sub">${miFila.me ? (miFila.fa >= miFila.me ? `Superada por ${money(miFila.fa - miFila.me)}` : `Faltan ${money(miFila.me - miFila.fa)}`) : 'Sin meta cargada'}</div></div>
          <div class="kpi tile"><div class="label">Cumplimiento</div><div class="value" style="font-size:1.25rem">${pct(miFila.p)}</div><div class="sub">${enCurso && miFila.me ? `Proyección ${money(miFila.py)} · ${pct(miFila.pp)}` : miFila.me ? `<span class="badge ${estado(miFila.p)[1]}">${estado(miFila.p)[0]}</span>` : ''}</div></div>
        </div>` : ''}
        <div style="overflow-x:auto"><table class="mini proc-tabla c-resp">
          <thead><tr><th class="nosort"></th><th class="nosort num">Facturado</th><th class="nosort num">Meta</th><th class="nosort num">Cumpl.</th>${miFila ? '' : '<th class="nosort num" title="Qué parte de la meta del grupo cubre lo que facturó cada uno">Aporte</th>'}${enCurso ? '<th class="nosort num">Proyección</th>' : ''}${hayAnt ? `<th class="nosort num">vs. ${f.anio - 1}</th>` : ''}<th class="nosort">Estado</th></tr></thead>
          <tbody>${(() => {
            // aporte: lo facturado frente a la meta del grupo al que suma (proceso o equipo completo)
            const fila = (r, etiqueta, cls, base) => { const [t, c] = estado(enCurso ? r.pp : r.p);
              const ap = base?.me > 0 ? `${pct((r.fa / base.me) * 100)}` : '—';
              return `<tr class="${cls}"><td>${etiqueta}</td><td class="num">${money(r.fa)}</td><td class="num muted">${r.me ? money(r.me) : '—'}</td><td class="num">${pct(r.p)}</td>${miFila ? '' : `<td class="num" ${base ? `title="${money(r.fa)} de ${money(base.me)}"` : ''}>${ap}</td>`}${enCurso ? `<td class="num">${money(r.py)}${r.me ? ` <span class="muted">· ${pct(r.pp)}</span>` : ''}</td>` : ''}${hayAnt ? `<td class="num" title="${f.anio - 1}: ${money(r.an)}">${varTxt(r.fa, r.an)}</td>` : ''}<td>${r.me ? `<span class="badge ${c}">${t}</span>` : ''}</td></tr>`; };
            const nom = (a) => `<span style="padding-left:14px">${esc(a.nombre)}</span> <span class="badge">${esc(a.cargo)}</span>`;
            if (miFila) return fila(miFila, nom(miFila), '');
            const titulo = (t) => `<tr class="proc-titulo"><td colspan="8"><b>${esc(t)}</b></td></tr>`;
            return equipo.map((e) => titulo(e.nombre)
              + e.as.map((a) => fila(a, nom(a), '', e.sub)).join('')
              + fila(e.sub, `<b>Total ${esc(e.nombre)}</b>${e.jefes.length ? ` <span class="muted">· responde ${esc(e.jefes.join(' / '))}</span>` : ''}${e.sumada ? ' <span class="muted" title="El asesor comercial no tiene meta cargada: se usa la suma de las metas de sus ATD y ATV">· meta = ATD + ATV</span>' : ''}`, 'grupo-row', lider)).join('')
              + (lider ? (lideres.length ? titulo('Líder comercial') + lideres.map((a) => fila(a, nom(a), '', lider)).join('') : '')
                + fila(lider, `<b>Total equipo comercial</b>${lideres.length ? ` <span class="muted">· responde ${esc(lideres.map((a) => a.nombre).join(' / '))}</span>` : ''}${liderSumada ? ' <span class="muted" title="El líder no tiene meta cargada: se usa la suma de las metas de los procesos">· meta = suma de procesos</span>' : ''}`, 'grupo-row proc-lider') : '');
          })()}</tbody>
        </table></div>
      </div>` : ''}

      <div class="card" data-p="carteras" style="margin-bottom:16px">
        ${titulo('Ventas por cartera', `Global: C1, C2 y C3 · Foránea: C5, C7 y C8 · Sierra: S2, S3, PDV y CAP · Otras: el resto. ${verMetaCartera ? `Cada cartera frente a su meta${nM > 1 ? ` (${nM} meses)` : ''}; la meta del grupo es la suma de sus carteras. Las metas por cartera se editan en Actualizar datos.` : window.PotentaAuth.esAsesor() ? '' : 'Las metas por cartera son de toda la empresa: se muestran sin filtros de región, empresa, proceso ni asesor.'} Las carteras sin facturas en el periodo se listan en una sola línea.`)}
        ${(() => {
          const conMetaC = gruposCartera.some((x) => x.me > 0);
          const prog = (p, cls) => `<div class="c-prog" title="${pct(p)}"><span class="${cls}" style="width:${Math.min(100, p || 0)}%"></span></div>`;
          const cols = conMetaC ? 7 : 5;
          return `<div style="overflow-x:auto"><table class="mini c-resp c-cart"><thead><tr><th class="nosort">Cartera</th><th class="nosort num">Facturado</th>${conMetaC ? '<th class="nosort num">Meta</th><th class="nosort" style="min-width:120px">Avance</th><th class="nosort num">Cumpl.</th>' : '<th class="nosort num">% del total</th>'}<th class="nosort num">Facturas</th>${conMetaC ? '' : '<th class="nosort num">Clientes</th>'}</tr></thead><tbody>${gruposCartera.map((x) => {
            const [, c] = estado(x.p), activas = x.xs.filter((k) => k.fa > 0), ceros = [...x.xs.filter((k) => k.fa <= 0).map((k) => k.c), ...(x.xs.length ? [] : x.cods)];
            const fila = (k) => { const [et, ec] = estado(k.p); return `<tr><td><span style="padding-left:12px">${esc(k.c)}</span></td><td class="num">${money(k.fa)}</td>${conMetaC ? `<td class="num muted">${k.me ? money(k.me) : '—'}</td><td>${k.me ? prog(k.p, ec) : ''}</td><td class="num">${k.me ? `<span class="badge ${ec}" title="${et}">${pct(k.p)}</span>` : '—'}</td>` : `<td class="num">${pct(facturado ? (k.fa / facturado) * 100 : null)}</td>`}<td class="num">${int(k.n)}</td>${conMetaC ? '' : `<td class="num">${int(k.cli.size)}</td>`}</tr>`; };
            return `<tr class="grupo-row"><td><b>${esc(x.g)}</b> <span class="muted">${x.cods.length ? esc(x.cods.join(' · ')) : 'otras'}</span></td><td class="num"><b>${money(x.fa)}</b></td>${conMetaC ? `<td class="num muted">${x.me ? money(x.me) : '—'}</td><td>${x.me ? prog(x.p, c) : ''}</td><td class="num">${x.me ? `<span class="badge ${c}">${pct(x.p)}</span>` : '—'}</td>` : `<td class="num">${pct(facturado ? (x.fa / facturado) * 100 : null)}</td>`}<td class="num">${int(sum(x.xs, (k) => k.n))}</td>${conMetaC ? '' : `<td class="num">${int(new Set(x.xs.flatMap((k) => [...k.cli])).size)}</td>`}</tr>`
              + activas.map(fila).join('')
              + (ceros.length ? `<tr class="c-cero"><td colspan="${cols}"><span class="muted">Sin facturas: ${ceros.map((k) => { const me = (x.xs.find((z) => z.c === k) || {}).me; return `${esc(k)}${me ? ` (meta ${money(me)})` : ''}`; }).join(' · ')}</span></td></tr>` : '');
          }).join('')}</tbody></table></div>`;
        })()}
        ${cruceSierra.length ? `<div class="cart-cruce">
          <h3>Carteras de Sierra facturadas por asesores de Costa · ${money(sum(cruceSierra, (x) => x.fa))}</h3>
          <p class="muted" style="margin:0 0 8px;font-size:.85rem">Revísalas: si corresponden a Costa, la venta ya suma a su asesor y a la región Costa; aquí solo se separan para validarlas.</p>
          <div class="table-wrap flat"><table class="mini"><thead><tr><th class="nosort">Asesor (Costa)</th><th class="nosort">Cartera</th><th class="nosort num">Facturado</th><th class="nosort num">Facturas</th></tr></thead>
            <tbody>${cruceSierra.map((x) => `<tr><td><b>${esc(x.asesor)}</b></td><td>${esc(x.c)}</td><td class="num">${money(x.fa)}</td><td class="num">${int(x.n)}</td></tr>`).join('')}</tbody></table></div>
        </div>` : ''}
      </div>

      <div class="card" data-p="resumen" style="margin-bottom:16px">
        <h2>Facturado por mes</h2>
        ${hayAnt ? `<p class="muted" style="margin-top:0;font-size:.85rem"><span class="leg ant"></span> ${f.anio - 1} <span class="leg"></span> ${f.anio}. El porcentaje de abajo compara con el mes anterior; pasa el cursor sobre una barra para ver el valor de ${f.anio - 1}.${enCurso ? ` ${MESES_L[cM - 1][0].toUpperCase() + MESES_L[cM - 1].slice(1)} está en curso (${habHechos} de ${habMes} días hábiles): compáralo con la proyección, no con el mes completo.` : ''}</p>` : ''}
        <div class="bars tall">${mensual.map((m) => `
          <div class="bar" title="${MESES_L[m.mes - 1]}: ${money(m.v)}${m.varr != null ? ` (${m.varr >= 0 ? '+' : ''}${pct(m.varr)} vs. mes anterior)` : ''}${hayAnt ? ` · ${f.anio - 1}: ${money(m.an)}` : ''}">
            <span class="v">${m.v ? new Intl.NumberFormat('es-EC', { notation: 'compact', maximumFractionDigits: 1 }).format(m.v) : ''}</span>
            <div class="pair">${hayAnt ? `<div class="fill ant" style="height:${(m.an / maxMes) * 100}%"></div>` : ''}<div class="fill" style="height:${(m.v / maxMes) * 100}%"></div></div>
            <span class="x">${MESES[m.mes - 1]}</span>
            <span class="d ${m.varr == null ? '' : m.varr >= 0 ? 'up' : 'down'}">${m.varr == null ? '' : `${m.varr >= 0 ? '▲' : '▼'}${Math.abs(Math.round(m.varr))}%`}</span>
          </div>`).join('')}
        </div>
      </div>

      <div class="card" data-p="equipo" style="margin-bottom:16px">
        <div class="card-head"><div class="c-tit"><h2>Asesores frente a su meta</h2>${ayuda(`La barra clara es la meta; el relleno, lo facturado en los meses elegidos. La meta es mensual y se multiplica por los meses elegidos (${nM} ${nM === 1 ? 'mes' : 'meses'}).${enCurso ? ` <b>Proyección</b>: lo que cerraría cada uno si sigue al ritmo de ${MESES_L[cM - 1]} (${habHechos} de ${habMes} días hábiles); el <b>estado</b> se calcula con la proyección. <b>Falta por día</b>: lo que necesita facturar cada día hábil que queda (${habResta}) para llegar a la meta.` : ''}${hayAnt ? ` <b>vs. ${f.anio - 1}</b>: variación frente al mismo periodo del año anterior.` : ''}`)}</div>
          <select id="c-orden" style="width:auto"><option value="facturado" ${f.orden === 'facturado' ? 'selected' : ''}>Ordenar por facturado</option><option value="pct" ${f.orden === 'pct' ? 'selected' : ''}>Ordenar por cumplimiento</option><option value="nombre" ${f.orden === 'nombre' ? 'selected' : ''}>Ordenar por nombre</option></select></div>
        <div class="table-wrap flat"><table class="c-resp">
          <thead><tr><th class="nosort">Asesor</th><th class="nosort">Región</th><th class="nosort" style="min-width:160px"></th><th class="nosort num">Facturado</th><th class="nosort num">Meta</th><th class="nosort num">Cumpl.</th>${enCurso ? '<th class="nosort num">Proyección</th><th class="nosort num">Falta por día</th>' : ''}${hayAnt ? `<th class="nosort num">vs. ${f.anio - 1}</th>` : ''}<th class="nosort">Estado</th></tr></thead>
          <tbody>${bloques.map((b) => { const [tb, cb] = estado(b.pp); return `<tr class="grupo-row"><td colspan="3"><b>${esc(b.label)}</b> <span class="muted">· ${b.xs.length} ${b.xs.length === 1 ? 'asesor' : 'asesores'}</span></td><td class="num">${money(b.fa)}</td><td class="num muted">${b.me ? money(b.me) : '—'}</td><td class="num">${pct(b.p)}</td>${extra(b)}<td>${b.me ? `<span class="badge ${cb}">${tb}</span>` : ''}</td></tr>`
            + b.xs.map((a) => { const [t, c] = estado(a.pp); return `<tr><td><b>${esc(a.asesor)}</b></td><td class="muted">${esc(b.g === 'Sin asignar' ? 'Sin región' : b.g)}</td><td>${barra(a.fa, a.me, maxAs)}</td><td class="num">${money(a.fa)}</td><td class="num muted">${a.me ? money(a.me) : '—'}</td><td class="num">${pct(a.p)}</td>${extra(a)}<td><span class="badge ${c}">${t}</span></td></tr>`; }).join(''); }).join('') || '<tr><td colspan="10" class="empty">Sin datos con estos filtros.</td></tr>'}</tbody>
        </table></div>
      </div>

      <div class="card" data-p="equipo" style="margin-bottom:16px">
        <h2>Gestión comercial: cotizaciones</h2>
        <div class="kpis" style="margin-bottom:12px">
          <div class="kpi tile"><div class="label">Enviadas</div><div class="value" style="font-size:1.25rem">${int(ck.env)}</div><div class="sub">${money(ck.vc)} cotizado</div></div>
          <div class="kpi tile"><div class="label">Ganadas</div><div class="value" style="font-size:1.25rem">${int(ck.gan)}</div><div class="sub">${money(ck.vg)} ganado</div></div>
          <div class="kpi tile"><div class="label">Abiertas / sin venta</div><div class="value" style="font-size:1.25rem">${int(ck.ab)} / ${int(ck.per)}</div><div class="sub">&nbsp;</div></div>
          <div class="kpi tile"><div class="label">Días promedio de cierre</div><div class="value" style="font-size:1.25rem">${ck.dias == null ? '—' : ck.dias.toFixed(1)}</div><div class="sub">de las ganadas</div></div>
        </div>
        <div class="table-wrap flat"><table class="c-resp">
          <thead><tr><th class="nosort">Asesor</th><th class="nosort num">Enviadas</th><th class="nosort num">Ganadas</th><th class="nosort num">Conversión</th><th class="nosort num">Conv. en valor</th><th class="nosort num">Valor ganado</th><th class="nosort num">Días cierre</th></tr></thead>
          <tbody>${cotAs.map((a) => `<tr><td><b>${esc(a.asesor)}</b></td><td class="num">${int(a.env)}</td><td class="num">${int(a.gan)}</td><td class="num">${pct(a.conv)}</td><td class="num">${pct(a.convV)}</td><td class="num">${money(a.vg)}</td><td class="num">${a.dias == null ? '—' : a.dias.toFixed(1)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Sin cotizaciones con estos filtros.</td></tr>'}</tbody>
        </table></div>
      </div>

      <div class="grid-2" data-p="clientes">
        <div class="card">
          <div class="card-head"><h2>Ventas por marca</h2>
            <select id="c-mvista" style="width:auto"><option value="valor" ${f.marcaVista === 'valor' ? 'selected' : ''}>Por valor</option><option value="unidades" ${f.marcaVista === 'unidades' ? 'selected' : ''}>Por unidades</option></select></div>
          <p class="muted" style="margin-top:0;font-size:.85rem">${int(marcas.length)} marcas · ${money(totLin)} sin IVA · ${int(sum(marcas, (m) => m.u))} unidades</p>
          <div class="table-wrap flat scroll print-full"><table>
            <thead><tr><th class="nosort">Marca</th><th class="nosort num">Unidades</th><th class="nosort num">Valor sin IVA</th><th class="nosort num">Part.</th></tr></thead>
            <tbody>${marcas.map((m) => `<tr><td><b>${esc(m.marca)}</b></td><td class="num">${int(m.u)}</td><td class="num">${money(m.v)}</td><td class="num muted">${pct(totLin ? (m.v / totLin) * 100 : null)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Sin ventas.</td></tr>'}</tbody>
          </table></div>
        </div>
        <div class="card">
          ${titulo('Principales clientes', `Los 10 que más facturaron en el periodo. <b>%</b>: parte del total facturado.${hayAnt ? ` <b>vs. ${f.anio - 1}</b>: frente al mismo periodo del año anterior.` : ''}${conFicha.size ? ' Toca un cliente para ver su ficha: lo que ha comprado y qué ofrecerle.' : ''}`)}
          ${topCli.length ? `<div style="overflow-x:auto"><table class="mini c-resp c-top"><thead><tr><th class="nosort">Cliente</th><th class="nosort num">Facturado</th><th class="nosort num">%</th>${hayAnt ? `<th class="nosort num">vs. ${f.anio - 1}</th>` : ''}</tr></thead>
            <tbody>${topCli.map(([c, v]) => `<tr><td>${cliHtml(c)}</td><td class="num"><b>${money(v)}</b></td><td class="num muted">${pct(facturado ? (v / facturado) * 100 : null)}</td>${hayAnt ? `<td class="num">${cmAnt.get(c) ? varTxt(v, cmAnt.get(c)) : '<span class="muted" title="No compró en el mismo periodo del año anterior">Nuevo</span>'}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">Sin facturas con estos filtros.</p>'}
        </div>
      </div>`;

    // En el celular las tablas se ven como tarjetas: cada celda lleva el nombre de su columna
    $$('table.c-resp', root).forEach((t) => {
      const ths = $$('thead th', t).map((h) => h.textContent.trim());
      $$('tbody tr', t).forEach((tr) => { let i = 0; [...tr.children].forEach((td) => { if (i > 0 && ths[i] && td.colSpan === 1) td.dataset.l = ths[i]; i += td.colSpan || 1; }); });
    });
    // Gráfico del acumulado (SVG dibujado al ancho real de la tarjeta; se vuelve a dibujar al cambiar el tamaño de la ventana)
    const dibujarAcum = () => {
      const el = $('.c-acum', root); if (!el) return;
      const W = Math.max(280, el.clientWidth || 720), H = W < 500 ? 190 : 230, L = 52, R = 14, T = 10, B = 24;
      const { dias, hasta, fac, ant, meta: mt } = acum;
      const maxV = Math.max(1, ...fac.slice(0, hasta + 1), ...(ant || []), ...(mt || []));
      const paso = (() => { const r = maxV / 4, p = 10 ** Math.floor(Math.log10(r)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= r); })();
      const ticks = Array.from({ length: Math.ceil(maxV / paso) + 1 }, (_, i) => i * paso), top = ticks[ticks.length - 1];
      const y = (v) => T + (1 - v / top) * (H - T - B);
      const X = (d) => L + ((d - 1) / Math.max(1, dias - 1)) * (W - L - R);
      const ruta = (arr, hastaD) => arr.slice(1, hastaD + 1).map((v, i) => `${i ? 'L' : 'M'}${X(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join('');
      const corto = (v) => new Intl.NumberFormat('es-EC', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
      const diasX = [1, 5, 10, 15, 20, 25, dias].filter((d, i, a) => d <= dias && a.indexOf(d) === i && !(d !== dias && dias - d < 3));
      el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
        ${ticks.map((t) => `<line class="c-g" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="c-ax" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t ? corto(t) : '0'}</text>`).join('')}
        ${diasX.map((d) => `<text class="c-ax" x="${X(d)}" y="${H - 6}" text-anchor="middle">${d}</text>`).join('')}
        ${ant ? `<path class="c-ln ant" d="${ruta(ant, dias)}"/>` : ''}
        ${mt ? `<path class="c-ln meta" d="${ruta(mt, dias)}"/>` : ''}
        ${hasta ? `<path class="c-ln fac" d="${ruta(fac, hasta)}"/><circle class="c-pt" cx="${X(hasta)}" cy="${y(fac[hasta])}" r="4.5"/>` : ''}
        <line class="c-cruz" x1="0" x2="0" y1="${T}" y2="${H - B}" style="display:none"/>
        <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent" class="c-hit"/>
      </svg><div class="c-tip" hidden></div>`;
      const svg = $('svg', el), cruz = $('.c-cruz', el), tip = $('.c-tip', el);
      const mover = (ev) => {
        const r = svg.getBoundingClientRect(), px = ev.clientX - r.left;
        const d = Math.min(dias, Math.max(1, Math.round(1 + ((px - L) / (W - L - R)) * (dias - 1))));
        cruz.setAttribute('x1', X(d)); cruz.setAttribute('x2', X(d)); cruz.style.display = '';
        tip.innerHTML = `<b>${d} de ${MESES_L[acum.mes - 1]}</b>${d <= hasta ? `<div>${f.anio}: <b>${money(fac[d])}</b></div>` : ''}${mt ? `<div>Meta a la fecha: ${money(mt[d])}</div>` : ''}${ant ? `<div>${f.anio - 1}: ${money(ant[d])}</div>` : ''}`;
        tip.hidden = false; const tw = tip.offsetWidth; tip.style.left = `${Math.min(W - tw - 4, Math.max(4, X(d) + 10 + tw > W ? X(d) - tw - 10 : X(d) + 10))}px`;
      };
      const salir = () => { cruz.style.display = 'none'; tip.hidden = true; };
      svg.addEventListener('pointermove', mover); svg.addEventListener('pointerdown', mover); svg.addEventListener('pointerleave', salir);
    };
    if (window.__cAcumResize) window.removeEventListener('resize', window.__cAcumResize);
    let rT = null; window.__cAcumResize = () => { clearTimeout(rT); rT = setTimeout(() => { if (document.body.contains(root) && $('.c-acum', root)) dibujarAcum(); }, 150); };
    window.addEventListener('resize', window.__cAcumResize);
    const verPest = () => {
      $$('[data-p]', root).forEach((el) => el.classList.toggle('c-oculta', el.dataset.p !== f.pest));
      $$('.c-pest-b', root).forEach((b) => { const on = b.dataset.pest === f.pest; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    };
    verPest();
    dibujarAcum();
    $$('[data-ir]', root).forEach((b) => b.onclick = () => { const t = $(`.c-pest-b[data-pest="${b.dataset.ir}"]`, root); if (t) t.click(); });
    $$('.c-pest-b', root).forEach((b) => b.onclick = () => {
      if (f.pest === b.dataset.pest) return;
      f.pest = b.dataset.pest; verPest();
      if (f.pest === 'resumen') dibujarAcum();
      // si ya se había bajado, vuelve al inicio del contenido (las pestañas quedan arriba)
      const cab = $('.page-head', root), tb = document.querySelector('.topbar'), y = cab ? cab.offsetTop + cab.offsetHeight - (tb ? tb.offsetHeight : 0) : 0;
      if (window.scrollY > y) window.scrollTo({ top: y });
    });
    { const tb = document.querySelector('.topbar'), fija = $('.c-fija', root); if (tb && fija) fija.style.top = `${tb.offsetHeight}px`; }
    // Los filtros no se pliegan solos al bajar (cambiar el alto de la página la hacía saltar y no dejaba desplazarse).
    // Cuando quedan fuera de la vista, la franja de pestañas muestra un botón "Filtros" que lleva a ellos.
    const dF = $('.c-filt', root), bF = $('.c-pest-f', root), fijaF = $('.c-fija', root);
    dF.addEventListener('toggle', () => { f.filtAbierto = dF.open; });
    bF.onclick = () => { dF.open = true; const tb = document.querySelector('.topbar'); window.scrollTo({ top: Math.max(0, dF.getBoundingClientRect().top + window.scrollY - (tb ? tb.offsetHeight : 0) - fijaF.offsetHeight - 8) }); };
    if (window.__cFijaScroll) window.removeEventListener('scroll', window.__cFijaScroll);
    window.__cFijaScroll = () => {
      if (!document.body.contains(dF)) { window.removeEventListener('scroll', window.__cFijaScroll); return; }
      bF.hidden = dF.getBoundingClientRect().bottom > fijaF.getBoundingClientRect().bottom;
    };
    window.addEventListener('scroll', window.__cFijaScroll, { passive: true });
    // Solo una ayuda (ⓘ) abierta a la vez
    $$('.c-ayuda', root).forEach((d) => d.addEventListener('toggle', () => { if (d.open) $$('.c-ayuda[open]', root).forEach((o) => { if (o !== d) o.open = false; }); }));

    // Eventos
    const rerender = () => render(root);
    $$('[data-mes]', root).forEach((b) => b.onclick = () => {
      const m = Number(b.dataset.mes);
      if (!f.meses.length) f.meses = [m];
      else f.meses = f.meses.includes(m) ? f.meses.filter((x) => x !== m) : [...f.meses, m].sort((a, c) => a - c);
      if (f.meses.length === disp.length) f.meses = [];
      rerender();
    });
    $$('[data-atajo]', root).forEach((b) => b.onclick = () => { f.meses = b.dataset.atajo === 'ult3' ? disp.slice(-3) : []; rerender(); });
    $$('[data-region]', root).forEach((b) => b.onclick = () => { f.region = b.dataset.region; f.asesor = ''; if (f.region !== 'Costa' && f.region !== 'Todas') f.proceso = 'Todos'; rerender(); });
    $$('[data-proceso]', root).forEach((b) => b.onclick = () => { f.proceso = b.dataset.proceso; f.asesor = ''; if (f.proceso !== 'Todos') f.region = 'Costa'; rerender(); });
    $('#c-asesor', root).onchange = (e) => { f.asesor = e.target.value; rerender(); };
    $('#c-orden', root).onchange = (e) => { f.orden = e.target.value; rerender(); };
    $('#c-mvista', root).onchange = (e) => { f.marcaVista = e.target.value; rerender(); };
    $('#c-pdf', root).onclick = descargarPDF;
    $('#c-xls', root).onclick = () => window.PotentaExcel.desdePantalla(root, `Informe comercial Potenta - ${periodoTxt}`,
      [`Informe comercial · descargado el ${new Date().toLocaleString('es-EC')}`, `Datos SAP hasta el ${corte}`, (root.querySelector('.print-filtros') || {}).textContent || '']);
    $('#c-reset', root).onclick = () => { Object.assign(f, { meses: [], region: 'Todas', empresa: 'Ambas', proceso: 'Todos', asesor: '' }); rerender(); };
  }

  // PDF: usa la impresión del navegador ("Guardar como PDF") con una hoja de estilos para papel.
  // Se fuerza el tema claro y se pone un nombre de archivo con el periodo.
  function descargarPDF() {
    const html = document.documentElement, tema = html.getAttribute('data-theme'), titulo = document.title;
    // Solo se imprime la pestaña abierta: su nombre va en el encabezado y en el nombre del archivo
    const pest = (document.querySelector('.c-pest-b.on') || {}).textContent || '', pp = document.querySelector('.print-pest');
    if (pp) pp.innerHTML = pest ? `<b>Sección:</b> ${esc(pest)} · ` : '';
    const per = ((document.querySelector('.print-filtros') || {}).textContent || '').split('Periodo:')[1] || '';
    html.setAttribute('data-theme', 'light');
    document.title = `Informe comercial Potenta - ${pest ? `${pest} - ` : ''}${per.trim().split(' · ')[0]}`.replace(/[\\/:*?"<>|]/g, '-');
    const fin = () => {
      if (tema == null) html.removeAttribute('data-theme'); else html.setAttribute('data-theme', tema);
      document.title = titulo;
      window.removeEventListener('afterprint', fin);
    };
    window.addEventListener('afterprint', fin);
    setTimeout(() => window.print(), 50);
  }

  window.renderComercial = (root) => render(root);
})();
