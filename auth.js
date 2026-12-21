/* Potenta · Inicio de sesión con usuario y contraseña.
 *
 * Sin servidor: los datos de comercial.enc.json están cifrados con una llave de datos aleatoria
 * (AES-256-GCM). Cada usuario guarda esa llave cifrada con su propia contraseña (PBKDF2-SHA256,
 * 600.000 iteraciones). Sin un usuario y contraseña válidos, los datos son ilegibles.
 * Los nombres de usuario y sus roles van dentro de la parte cifrada; afuera solo hay un
 * identificador (hash) por usuario.
 *
 * Asesores: cada usuario con rol "asesor" recibe su propia porción del archivo (solo sus ventas,
 * metas, cotizaciones, productos y tareas), cifrada con una llave distinta. Su contraseña abre
 * solo esa llave, nunca la llave general, así que no puede leer los datos de los demás.
 * Las llaves de las porciones se guardan dentro de la parte general (solo administradores
 * y lectores las pueden leer) para que el administrador pueda volver a publicarlas.
 */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const ARCHIVO = 'comercial.enc.json';
  // El repositorio se deduce de la dirección de GitHub Pages (usuario.github.io/repositorio),
  // así sigue funcionando si el repositorio se transfiere a otra cuenta u organización.
  const REPO = (() => {
    const h = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
    if (!h) return { owner: 'michaelwillie-cloud', repo: 'potenta', branch: 'main' };
    const seg = location.pathname.split('/').filter(Boolean)[0];
    const raiz = !seg || /\.(html?)$/i.test(seg);
    return { owner: h[1], repo: raiz ? `${h[1]}.github.io` : seg, branch: 'main' };
  })();
  const SKEY = 'potenta-sesion';
  const TKEY = 'potenta-gh-token';
  const ITER = 600000;
  const COLS = {
    facturas: ['fecha', 'anio', 'mes', 'factura', 'cliente', 'cartera', 'tipo', 'asesor', 'region', 'empresa', 'valor'],
    cotizaciones: ['cotizacion', 'fecha', 'anio', 'mes', 'cliente', 'asesor', 'region', 'empresa', 'valor', 'resultado', 'cierre', 'dias'],
    metas: ['asesor', 'region', 'tipo', 'empresa', 'meta'],
    productos: ['anio', 'mes', 'factura', 'cartera', 'asesor', 'region', 'empresa', 'marca', 'cantidad', 'valor'],
    procesos: ['asesor', 'proceso', 'rol', 'region'],
    // Grupo (Costa / Sierra) que el administrador asignó a cada asesor: manda sobre el que traen los datos
    grupos: ['asesor', 'region'],
    // Equipo comercial: proceso (Automatización / Instrumentación) y cargo (ATD, ATV, Asesor comercial, Líder)
    equipo: ['asesor', 'proceso', 'cargo'],
    // Meta mensual de la empresa por cartera (C1, C2, ... S2, PDV, CAP)
    metasCartera: ['cartera', 'meta'],
    // Negocios de HubSpot: etapa actual y etapas por las que pasó (letras, ver hubspot.js)
    // fseg/fped/ffac/fper: fecha en que entró a Seguimiento, Pedido, Facturación y Cierre perdido
    // empresa (asociada en HubSpot o cliente de la OFV), tipo de negocio, fecha de cierre, cartera, OFV de SAP (números separados
    // por espacio), última nota, motivo de pérdida, empresa de SAP (ST / IP), último contacto y última actividad (fecha y hora)
    negocios: ['id', 'creado', 'anio', 'mes', 'etapa', 'paso', 'valor', 'propietario', 'copropietario', 'nombre', 'fseg', 'fped', 'ffac', 'fper',
      'empresa', 'tipo', 'cierre', 'cartera', 'ofv', 'nota', 'motivo', 'base', 'ucont', 'uact'],
    // Líneas de las ofertas de venta (OFV) de SAP unidas a un negocio de HubSpot (neg = id del negocio)
    ofv: ['neg', 'doc', 'base', 'fecha', 'estado', 'cliente', 'cartera', 'destino', 'elaboro', 'propcrm', 'soporte', 'ref', 'desc', 'marca', 'cant', 'subtotal'],
    // Artículos por cliente (Excel "Subir archivo de empresas" en Clientes): cantidad total comprada de cada artículo
    articulos: ['proceso', 'empresa', 'cliente', 'codigo', 'descripcion', 'cantidad', 'categoria', 'codsein'],
    // Catálogo por empresa (PDF de SAP cargado en Clientes): CODSEIN, sección (familia / subfamilia) y ruta de su foto
    catalogo: ['empresa', 'codsein', 'familia', 'sub', 'img'],
    // Del sincronizador (SAP), para Clientes: cantidad facturada por cliente, artículo (CodSEIN) y año, y stock disponible
    ventasCli: ['empresa', 'cliente', 'codsein', 'anio', 'cantidad', 'mes'], // mes: desde el sincronizador v11 (antes, total del año)
    stock: ['empresa', 'codsein', 'disponible'],
  };

  // ---------- Utilidades de cifrado ----------
  const enc = new TextEncoder();
  const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  const rnd = (n) => crypto.getRandomValues(new Uint8Array(n));
  const normUsuario = (u) => String(u || '').trim().toLowerCase();
  const normNombre = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  // Aplica a todas las filas el grupo asignado a mano en Usuarios → Grupo de cada asesor
  function aplicarGrupos(d) {
    const g = new Map((d.grupos || []).filter((x) => x.asesor && (x.region === 'Costa' || x.region === 'Sierra')).map((x) => [normNombre(x.asesor), x.region]));
    if (g.size) for (const n of ['facturas', 'cotizaciones', 'productos', 'metas', 'procesos']) for (const r of d[n] || []) { const v = g.get(normNombre(r.asesor)); if (v) r.region = v; }
    return d;
  }
  // Equipo comercial por defecto, mientras el administrador no lo edite en Actualizar datos
  const EQUIPO_BASE = [
    ['Ricardo Carranza', 'Automatización', 'ATD'], ['Andre Fonseca', 'Automatización', 'ATV'], ['Ivette Osorio', 'Automatización', 'Asesor comercial'],
    ['Steven Tigrero', 'Instrumentación', 'ATD'], ['Cristina Tigrero', 'Instrumentación', 'ATV'], ['Andrea Sanchez', 'Instrumentación', 'Asesor comercial'],
    ['Ma. Danila Pinargote', '', 'Líder'],
  ].map(([asesor, proceso, cargo]) => ({ asesor, proceso, cargo }));
  // Metas mensuales por cartera por defecto, mientras el administrador no las edite en Actualizar datos
  const METAS_CARTERA_BASE = [['C1', 65000], ['C2', 25000], ['C3', 7500], ['C5', 11000], ['C7', 11000], ['C8', 10500],
    ['S2', 20500], ['S3', 20500], ['PDV', 6500], ['CAP', 17500]].map(([cartera, meta]) => ({ cartera, meta }));
  const metasCarteraDe = (d) => ((d?.metasCartera || []).length ? d.metasCartera : METAS_CARTERA_BASE).filter((x) => x.cartera && Number(x.meta) > 0);
  const equipoDe = (d) => ((d?.equipo || []).length ? d.equipo : EQUIPO_BASE).filter((x) => x.asesor && x.cargo);
  // Nombres (normalizados) cuyos datos puede ver un asesor: los suyos; el asesor comercial también los de su
  // proceso y el líder los de todo el equipo comercial
  // Áreas que ve un asesor (el administrador y el lector ven todo). Sin área guardada: Comercial (Comercial y HubSpot)
  // Todas las áreas ven sus actividades (vista 'marketing' = Tareas); el área decide si además ve Comercial y HubSpot
  // Clientes (artículos comprados por empresa): lo ven todos los que ven Comercial
  const AREAS = { comercial: ['comercial', 'hubspot', 'clientes', 'marketing'], marketing: ['marketing'], ambas: ['comercial', 'hubspot', 'clientes', 'marketing'] };
  const areaDe = (c) => (c?.rol === 'asesor' ? (AREAS[c.area] ? c.area : 'comercial') : 'todas');
  const vistasDe = (c) => (c?.rol === 'asesor' ? AREAS[areaDe(c)] : AREAS.ambas);
  function alcance(d, asesor) {
    const eq = equipoDe(d), yo = eq.find((x) => normNombre(x.asesor) === normNombre(asesor));
    if (!normNombre(asesor)) return new Set(); // sin asesor de SAP asignado: no ve datos comerciales
    const ver = new Set([normNombre(asesor)]);
    if (yo?.cargo === 'Líder') eq.forEach((x) => ver.add(normNombre(x.asesor)));
    else if (yo?.cargo === 'Asesor comercial') eq.filter((x) => x.proceso === yo.proceso).forEach((x) => ver.add(normNombre(x.asesor)));
    return ver;
  }
  async function idUsuario(u) {
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(`potenta|${normUsuario(u)}`)));
    return [...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  async function llaveDeClave(clave, salt, iter, usos) {
    const base = await crypto.subtle.importKey('raw', enc.encode(clave), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, usos);
  }
  const llaveDatos = (raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function envolver(raw, clave) { // cifra la llave de datos con la contraseña de un usuario
    const salt = rnd(16), iv = rnd(12);
    const k = await llaveDeClave(clave, salt, ITER, ['encrypt']);
    return { salt: toB64(salt), iter: ITER, iv: toB64(iv), llave: toB64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, raw))) };
  }
  async function desenvolver(entrada, clave) {
    const k = await llaveDeClave(clave, fromB64(entrada.salt), entrada.iter, ['decrypt']);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(entrada.iv) }, k, fromB64(entrada.llave)));
  }
  const filas = ({ cols, rows }) => rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
  const columnar = (rows, cols) => ({ cols, rows: rows.map((r) => cols.map((c) => r[c] ?? null)) });

  const token = () => { try { return localStorage.getItem(TKEY) || ''; } catch { return ''; } };

  // ---------- Estado de la sesión ----------
  let archivo = null;   // comercial.enc.json tal como está publicado
  let raw = null;       // llave de datos (solo en memoria)
  let datos = null;     // datos descifrados
  let cuentas = [];     // [{usuario, rol, creado, asesor?}]
  let tareas = [];      // tareas compartidas (para un asesor, solo las suyas)
  let tareasToken = ''; // token del repositorio de tareas (va dentro de la parte cifrada)
  let miPid = null;     // porción del asesor que inició sesión
  let porciones = {};   // {pid: {usuario, llave}} llaves de las porciones de asesores (solo en la parte general)
  let sesion = null;    // {usuario, rol, asesor?}

  // Lee el archivo directo de GitHub (al instante tras publicar) y, si GitHub limita las consultas
  // o no responde, usa la copia de GitHub Pages (que puede tardar hasta ~10 minutos en actualizarse).
  // Se pregunta con ETag (If-None-Match): si no hubo cambios, GitHub responde 304, que no cuenta
  // contra su límite de consultas.
  let apiPausadaHasta = 0, ultimaApi = null; // {etag, j}
  async function bajarArchivo() {
    if (Date.now() > apiPausadaHasta) {
      try {
        const t = token();
        const res = await fetch(`https://api.github.com/repos/${REPO.owner}/${REPO.repo}/contents/${ARCHIVO}?ref=${REPO.branch}`, {
          cache: 'no-store',
          headers: { Accept: 'application/vnd.github.raw+json', ...(ultimaApi ? { 'If-None-Match': ultimaApi.etag } : {}),
            ...(t && sesion?.rol === 'admin' ? { Authorization: `Bearer ${t}` } : {}) },
        });
        if (res.status === 304 && ultimaApi) return ultimaApi.j; // sin cambios
        if (res.ok) {
          const j = await res.json();
          const etag = res.headers.get('ETag');
          ultimaApi = etag ? { etag, j } : null;
          if (j.v === 2) return j;
        } else if ([401, 403, 429].includes(res.status)) apiPausadaHasta = Date.now() + 10 * 60000;
      } catch { apiPausadaHasta = Date.now() + 2 * 60000; }
    }
    const res = await fetch(`${ARCHIVO}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('No se encontró el archivo de datos.');
    const j = await res.json();
    if (j.v !== 2) throw new Error('El archivo de datos tiene un formato anterior. Pide al administrador que lo vuelva a publicar.');
    return j;
  }
  // Abre la parte general o, si la entrada del usuario apunta a una porción (p), solo esa porción
  async function abrirDatos(j, llave, entrada) {
    const k = await llaveDatos(llave);
    const caja = entrada?.p ? j.porciones?.[entrada.p] : j;
    if (!caja) throw new Error('Este usuario ya no tiene acceso.');
    const plano = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(caja.iv) }, k, fromB64(caja.data));
    const json = JSON.parse(await new Response(new Blob([plano]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
    return {
      datos: aplicarGrupos({ generado: json.generado, corte: json.corte, ...Object.fromEntries(Object.keys(COLS).map((n) => [n, json[n] ? filas(json[n]) : []])) }),
      cuentas: json.cuentas || [],
      tareas: json.tareas || [],
      porciones: json.porciones || {},
      tareasToken: json.tareasToken || '',
    };
  }
  function guardarSesion(usuario, recordar) {
    const v = JSON.stringify({ usuario, llave: toB64(raw) });
    try {
      sessionStorage.setItem(SKEY, v);
      if (recordar) localStorage.setItem(SKEY, v); else localStorage.removeItem(SKEY);
    } catch {}
  }
  function aplicar(j, llave, abierto, usuario, entrada) {
    const c = abierto.cuentas.find((x) => normUsuario(x.usuario) === normUsuario(usuario));
    if (!c) throw new Error('Este usuario ya no tiene acceso.');
    archivo = j; raw = llave; datos = abierto.datos; cuentas = abierto.cuentas;
    porciones = abierto.porciones; tareasToken = abierto.tareasToken; miPid = entrada?.p || null;
    if (!tareasToken) tareas = abierto.tareas; // sin repositorio de tareas: van dentro del archivo principal
    sesion = { usuario: c.usuario, rol: c.rol, asesor: c.asesor || '', area: areaDe(c), tecnico: c.rol === 'asesor' && !!c.tecnico };
  }

  async function iniciar(usuario, clave, recordar) {
    const j = await bajarArchivo();
    const entrada = j.usuarios[await idUsuario(usuario)];
    if (!entrada) throw new Error('Usuario o contraseña incorrectos.');
    let llave;
    try { llave = await desenvolver(entrada, clave); } catch { throw new Error('Usuario o contraseña incorrectos.'); }
    aplicar(j, llave, await abrirDatos(j, llave, entrada), usuario, entrada);
    guardarSesion(sesion.usuario, recordar);
  }
  async function restaurar() {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(SKEY) || localStorage.getItem(SKEY) || 'null'); } catch {}
    if (!s) return false;
    try {
      const j = await bajarArchivo();
      const entrada = j.usuarios[await idUsuario(s.usuario)];
      if (!entrada) throw new Error('sin acceso');
      const llave = fromB64(s.llave);
      aplicar(j, llave, await abrirDatos(j, llave, entrada), s.usuario, entrada);
      try { sessionStorage.setItem(SKEY, JSON.stringify(s)); } catch {}
      return true;
    } catch { salir(); return false; }
  }
  // Vuelve a bajar el archivo (para ver datos nuevos) sin cerrar la sesión si algo falla
  async function refrescar() {
    if (!sesion || !raw) return false;
    try {
      const j = await bajarArchivo();
      if (archivo && j.iv === archivo.iv) return false; // sin cambios
      const entrada = j.usuarios[await idUsuario(sesion.usuario)];
      if (!entrada) { salir(); return true; }
      aplicar(j, raw, await abrirDatos(j, raw, entrada), sesion.usuario, entrada);
      return true;
    } catch { return false; }
  }
  function salir() {
    archivo = raw = datos = sesion = null; cuentas = []; tareas = []; porciones = {}; tareasToken = ''; miPid = null; cacheT = {};
    try { sessionStorage.removeItem(SKEY); localStorage.removeItem(SKEY); } catch {}
  }

  // ---------- Publicar en GitHub ----------
  async function gh(token, method, url, body) {
    const res = await fetch(`https://api.github.com${url}`, {
      method, headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(res.status === 401 ? 'El token no es válido o expiró.'
        : res.status === 403 || res.status === 404 ? 'El token no tiene permiso de escritura ("Contents: Read and write") sobre el repositorio.'
          : res.status === 409 ? 'Alguien publicó al mismo tiempo. Recarga la página e inténtalo de nuevo.' : j.message || `Error ${res.status}`);
    }
    return j;
  }
  const cifrarJSON = async (obj, llave) => {
    const gz = new Uint8Array(await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    const iv = rnd(12);
    return { iv: toB64(iv), data: toB64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await llaveDatos(llave), gz))) };
  };
  const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
  const ultimaFecha = (fs) => fs.reduce((m, r) => (r.fecha > m ? r.fecha : m), '');

  /**
   * Publica una nueva versión del archivo. Cambios posibles:
   *  - datos: {facturas, cotizaciones, metas, productos, procesos}
   *  - tareas: lista completa de tareas compartidas
   *  - altas: [{usuario, clave, rol, asesor}] (también sirve para cambiar contraseña, rol o asesor)
   *  - bajas: [usuario]
   * Pasar de un rol con acceso general a "asesor" (o al revés) cambia la llave del usuario,
   * por eso exige una contraseña nueva.
   */
  async function publicar({ datos: nuevos, tareas: nuevasTareas, altas = [], bajas = [], tareasToken: nuevoTT }, mensaje, token) {
    if (!raw || sesion?.rol !== 'admin') throw new Error('Solo un administrador puede publicar cambios.');
    if (!token) throw new Error('Falta el token de GitHub. Pégalo en Menú → Usuarios.');
    // Lo que no viene en "nuevos" se conserva (p. ej. el Excel de SAP no trae los negocios de HubSpot)
    const d = aplicarGrupos(nuevos ? { ...datos, ...nuevos } : datos);
    const tt = nuevoTT !== undefined ? nuevoTT : tareasToken;
    const ts = tt ? [] : (nuevasTareas || tareas); // con repositorio de tareas, el archivo principal ya no las lleva
    let cs = cuentas.map((c) => ({ ...c }));
    const usuarios = { ...archivo.usuarios };
    const pors = Object.fromEntries(Object.entries(porciones).map(([k, v]) => [k, { ...v }]));
    const pidDe = (u) => Object.keys(pors).find((k) => normUsuario(pors[k].usuario) === normUsuario(u));
    for (const u of bajas) {
      cs = cs.filter((c) => normUsuario(c.usuario) !== normUsuario(u));
      delete usuarios[await idUsuario(u)];
      const pid = pidDe(u); if (pid) delete pors[pid];
    }
    for (const a of altas) {
      const nombre = String(a.usuario).trim();
      let c = cs.find((x) => normUsuario(x.usuario) === normUsuario(nombre));
      const rolAntes = c?.rol;
      if (!c) { c = { usuario: nombre, rol: 'lector', creado: new Date().toISOString().slice(0, 10) }; cs.push(c); }
      if (a.rol) c.rol = a.rol;
      if (a.asesor !== undefined) c.asesor = a.asesor;
      if (a.area !== undefined) c.area = a.area;
      if (a.tecnico !== undefined) { if (a.tecnico) c.tecnico = true; else delete c.tecnico; } // técnico de campo: ve sus visitas
      if (c.rol !== 'asesor') { delete c.asesor; delete c.area; delete c.tecnico; }
      else if (!AREAS[c.area]) c.area = 'comercial';
      if (c.rol === 'asesor' && c.area === 'marketing') delete c.asesor; // solo Marketing: no recibe datos comerciales
      // Asesor sin usuario de SAP todavía: se puede crear y asignárselo después; mientras tanto no recibe datos comerciales
      const cruza = !rolAntes || (rolAntes === 'asesor') !== (c.rol === 'asesor');
      if (cruza && !a.clave) throw new Error('Para cambiar entre Asesor y otro rol hay que definir una contraseña nueva.');
      const id = await idUsuario(nombre);
      if (c.rol === 'asesor') {
        let pid = pidDe(nombre);
        if (!pid) { pid = hex(rnd(8)); pors[pid] = { usuario: nombre, llave: toB64(rnd(32)) }; }
        if (a.clave) usuarios[id] = { ...(await envolver(fromB64(pors[pid].llave), a.clave)), p: pid };
      } else {
        const pid = pidDe(nombre); if (pid) delete pors[pid];
        if (a.clave) usuarios[id] = await envolver(raw, a.clave);
      }
    }
    if (!cs.some((c) => c.rol === 'admin')) throw new Error('Debe quedar al menos un administrador.');
    const generado = nuevos ? new Date().toISOString() : (datos.generado || new Date().toISOString());
    const corte = ultimaFecha(d.facturas || []);
    const payload = { generado, corte, cuentas: cs, tareas: ts, porciones: pors, tareasToken: tt,
      ...Object.fromEntries(Object.entries(COLS).map(([n, cols]) => [n, columnar(d[n] || [], cols)])) };
    const general = await cifrarJSON(payload, raw);
    // Porción de cada asesor: solo sus filas y sus tareas
    const cajas = {};
    for (const [pid, { usuario, llave }] of Object.entries(pors)) {
      const c = cs.find((x) => normUsuario(x.usuario) === normUsuario(usuario));
      if (!c) continue;
      // Sus filas: las de su asesor de SAP y, si es asesor comercial o líder, las de su equipo (alcance).
      // Negocios de HubSpot: los que tienen como propietario o copropietario a alguien de su alcance
      // Un usuario solo de Marketing no recibe datos comerciales ni de HubSpot
      const ves = vistasDe(c), ver = ves.includes('comercial') ? alcance(d, c.asesor) : new Set(), suyo = (r) => ver.has(normNombre(r.asesor));
      const palabras = (k) => k.split(' ').filter((w) => w.length > 2 && !w.endsWith('.'));
      const verW = [...ver].map(palabras).filter((w) => w.length > 1);
      const nombreEn = (n) => { const k = normNombre(n); if (!k) return false; if (ver.has(k)) return true;
        const w = palabras(k); return w.length > 1 && verW.some((v) => w.every((x) => v.includes(x)) || v.every((x) => w.includes(x))); };
      const suyoN = (r) => ves.includes('hubspot') && (nombreEn(r.propietario) || nombreEn(r.copropietario));
      // Líneas de OFV: solo las de los negocios que ve
      const negIds = new Set((d.negocios || []).filter(suyoN).map((r) => String(r.id)));
      const suyoO = (r) => negIds.has(String(r.neg));
      cajas[pid] = await cifrarJSON({
        generado, corte, cuentas: [c], tareasToken: tt,
        tareas: ts.filter((t) => normUsuario(t.responsable) === normUsuario(usuario)),
        // Artículos por cliente: completos para quien ve Clientes (todos ven todo), nada para Solo Marketing
        ...Object.fromEntries(Object.entries(COLS).map(([n, cols]) => [n, columnar(n === 'equipo' ? equipoDe(d) : ['articulos', 'catalogo', 'ventasCli', 'stock'].includes(n) ? (ves.includes('clientes') ? d[n] || [] : [])
          : (d[n] || []).filter(n === 'negocios' ? suyoN : n === 'ofv' ? suyoO : suyo), cols)])),
      }, fromB64(llave));
    }
    const nuevo = { v: 2, cifrado: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', usuarios, ...general, porciones: cajas };
    const contenido = JSON.stringify(nuevo);

    const u = `/repos/${REPO.owner}/${REPO.repo}/contents/${ARCHIVO}`;
    const { sha } = await gh(token, 'GET', `${u}?ref=${REPO.branch}`);
    await gh(token, 'PUT', u, { message: mensaje, content: btoa(contenido), sha, branch: REPO.branch });
    try { localStorage.setItem(TKEY, token); } catch {}
    // Actualiza el estado local de inmediato
    archivo = nuevo; cuentas = cs; porciones = pors; tareasToken = tt;
    if (!tt) tareas = ts;
    if (nuevos) datos = { ...d, generado, corte };
    const yo = cs.find((c) => normUsuario(c.usuario) === normUsuario(sesion.usuario));
    if (yo) sesion.rol = yo.rol;
    return contenido;
  }

  // ---------- Repositorio de tareas (todos editan) ----------
  // Las tareas viven en un repositorio aparte (<repositorio>-tareas), en archivos cifrados:
  //  - general.enc.json  → tareas de administradores, lectores o sin asignar (llave general)
  //  - <pid>.enc.json    → tareas de cada asesor (llave de su porción)
  // Un asesor solo tiene la llave de su archivo. El token de ese repositorio solo sirve para él:
  // en el peor caso alguien podría alterar tareas, nunca la app ni los datos comerciales.
  const REPO_T = { owner: REPO.owner, repo: `${REPO.repo}-tareas`, branch: 'main' };
  let cacheT = {};          // {archivo: {sha, tareas}}
  let arbolEtag = '', arbol = null;
  const sinInterno = (t) => { const { _f, ...r } = t; return r; };
  async function descifrarJSON(caja, llave) {
    const plano = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(caja.iv) }, await llaveDatos(llave), fromB64(caja.data));
    return JSON.parse(await new Response(new Blob([plano]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
  }
  // Archivos que puede leer quien inició sesión, con su llave
  function misArchivos() {
    if (!sesion || !raw) return {};
    if (sesion.rol === 'asesor') return miPid ? { [miPid]: raw } : {};
    return { general: raw, ...Object.fromEntries(Object.entries(porciones).map(([pid, v]) => [pid, fromB64(v.llave)])) };
  }
  // ¿En qué archivo va una tarea? Según a quién está asignada.
  function archivoDe(t) {
    const pid = Object.keys(porciones).find((k) => normUsuario(porciones[k].usuario) === normUsuario(t.responsable));
    if (sesion.rol === 'asesor') return miPid;
    return pid || 'general';
  }
  async function ghT(method, url, body, extra = {}) {
    return fetch(`https://api.github.com/repos/${REPO_T.owner}/${REPO_T.repo}${url}`, {
      method, cache: 'no-store',
      headers: { Authorization: `Bearer ${tareasToken}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}), ...extra },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
  /** Baja las tareas que cambiaron. Devuelve true si hubo cambios. */
  async function cargarTareas(forzar = false) {
    if (!tareasToken || !sesion) return false;
    const res = await ghT('GET', `/git/trees/${REPO_T.branch}`, null, !forzar && arbolEtag ? { 'If-None-Match': arbolEtag } : {});
    if (res.status === 304 && arbol) return false;
    if (res.status === 404 || res.status === 409) arbol = { tree: [] };           // repositorio vacío
    else if (!res.ok) throw new Error(res.status === 401 ? 'El token de tareas no es válido o expiró.' : `No se pudieron leer las tareas (${res.status}).`);
    else { arbol = await res.json(); arbolEtag = res.headers.get('ETag') || ''; }
    const shas = Object.fromEntries((arbol.tree || []).filter((x) => x.path.endsWith('.enc.json')).map((x) => [x.path.replace('.enc.json', ''), x.sha]));
    let cambio = false;
    const nuevo = {};
    for (const [f, llave] of Object.entries(misArchivos())) {
      const sha = shas[f];
      if (!sha) { nuevo[f] = { sha: null, tareas: [] }; if (cacheT[f]?.sha) cambio = true; continue; }
      if (cacheT[f]?.sha === sha) { nuevo[f] = cacheT[f]; continue; }
      const rb = await ghT('GET', `/git/blobs/${sha}`, null, { Accept: 'application/vnd.github.raw+json' });
      if (!rb.ok) throw new Error(`No se pudieron leer las tareas (${rb.status}).`);
      try { nuevo[f] = { sha, tareas: (await descifrarJSON(await rb.json(), llave)).tareas || [] }; }
      catch { nuevo[f] = { sha, tareas: [] }; } // archivo de una llave anterior (p. ej. tras cambiar el rol)
      cambio = true;
    }
    cacheT = nuevo;
    const antes = JSON.stringify(tareas);
    tareas = Object.entries(cacheT).flatMap(([f, v]) => v.tareas.map((t) => ({ ...t, _f: f })));
    return cambio || antes !== JSON.stringify(tareas);
  }
  const puedeEditarTarea = (t) => sesion?.rol === 'admin' || (sesion?.rol === 'asesor' && normUsuario(t.responsable) === normUsuario(sesion.usuario));
  /**
   * Guarda tareas. cambiar(listaActual) devuelve la lista nueva; si otra persona guardó al mismo
   * tiempo, se vuelve a leer y se aplica el cambio de nuevo (hasta 3 intentos).
   */
  async function guardarTareas(cambiar, mensaje = 'Actualiza tareas', tokenPrincipal) {
    if (!sesion || sesion.rol === 'lector') throw new Error('Tu usuario solo puede ver las tareas.');
    if (!tareasToken) { // modo anterior: dentro del archivo principal (solo administrador)
      if (sesion.rol !== 'admin') throw new Error('El administrador aún no activó la edición de tareas para todos.');
      return publicar({ tareas: cambiar(tareas.map(sinInterno)).map(sinInterno) }, mensaje, tokenPrincipal);
    }
    for (let intento = 0; intento < 3; intento++) {
      if (intento) await cargarTareas(true);
      const actual = tareas.map((t) => ({ ...t }));
      const nueva = cambiar(actual.map(sinInterno));
      if (sesion.rol === 'asesor') {
        if (nueva.some((t) => normUsuario(t.responsable) !== normUsuario(sesion.usuario))) throw new Error('Solo puedes asignarte tareas a ti.');
        const ids = new Set(nueva.map((t) => t.id));
        if (actual.some((t) => !ids.has(t.id))) throw new Error('Solo el administrador puede eliminar tareas.');
      }
      // Agrupa por archivo y escribe solo los que cambiaron
      const grupos = Object.fromEntries(Object.keys(misArchivos()).map((f) => [f, []]));
      for (const t of nueva) { const f = archivoDe(t); if (!grupos[f]) throw new Error('No se pudo ubicar la tarea.'); grupos[f].push(t); }
      const llaves = misArchivos();
      let conflicto = false;
      try {
        for (const [f, lista] of Object.entries(grupos)) {
          if (JSON.stringify(lista) === JSON.stringify((cacheT[f]?.tareas) || [])) continue;
          const contenido = JSON.stringify({ v: 1, ...(await cifrarJSON({ tareas: lista }, llaves[f])) });
          const res = await ghT('PUT', `/contents/${f}.enc.json`, { message: mensaje, content: btoa(contenido), branch: REPO_T.branch, ...(cacheT[f]?.sha ? { sha: cacheT[f].sha } : {}) });
          if (res.status === 409 || res.status === 422) { conflicto = true; break; }
          if (!res.ok) throw new Error(res.status === 401 ? 'El token de tareas no es válido o expiró. Avísale al administrador.'
            : res.status === 403 || res.status === 404 ? 'El token de tareas no tiene permiso de escritura sobre el repositorio de tareas.' : `Error ${res.status} al guardar.`);
          const j = await res.json();
          cacheT[f] = { sha: j.content?.sha || null, tareas: lista };
        }
      } catch (e) { if (!conflicto) throw e; }
      if (!conflicto) {
        tareas = Object.entries(cacheT).flatMap(([f, v]) => v.tareas.map((t) => ({ ...t, _f: f })));
        arbolEtag = ''; // la próxima lectura trae el árbol nuevo
        return;
      }
    }
    throw new Error('Otra persona está guardando tareas al mismo tiempo. Inténtalo de nuevo en un momento.');
  }
  /** Activa el repositorio de tareas: comprueba el token, pasa allí las tareas existentes y lo guarda cifrado. */
  async function configurarTareas(nuevoToken, tokenPrincipal) {
    if (sesion?.rol !== 'admin') throw new Error('Solo un administrador puede hacer esto.');
    const previo = tareasToken, previas = tareas.map(sinInterno);
    tareasToken = nuevoToken.trim(); cacheT = {}; arbol = null; arbolEtag = '';
    try {
      const r = await ghT('GET', '');
      if (r.status === 404) throw new Error(`No se encontró el repositorio ${REPO_T.owner}/${REPO_T.repo}, o el token no tiene acceso a él.`);
      if (r.status === 401) throw new Error('El token de tareas no es válido o expiró.');
      const info = await r.json();
      if (!info.permissions?.push) throw new Error('El token de tareas no tiene permiso "Contents: Read and write" sobre el repositorio de tareas.');
      await cargarTareas(true);
      if (previas.length && !tareas.length) await guardarTareas(() => previas, 'Pasa las tareas existentes');
      await publicar({ tareasToken: tareasToken }, 'Activa la edición de tareas para todos', tokenPrincipal);
    } catch (e) { tareasToken = previo; if (!previo) tareas = previas; throw e; }
  }

  window.PotentaAuth = {
    iniciar, restaurar, refrescar, salir, publicar,
    sesion: () => sesion,
    esAdmin: () => sesion?.rol === 'admin',
    esAsesor: () => sesion?.rol === 'asesor',
    // Pestañas que puede ver el usuario: comercial, hubspot, marketing
    vistas: () => (sesion ? vistasDe(sesion) : []),
    equipoBase: () => EQUIPO_BASE.map((x) => ({ ...x })),
    metasCarteraBase: () => METAS_CARTERA_BASE.map((x) => ({ ...x })),
    metasCarteraDe,
    equipoDe,
    // Cargo del usuario en el equipo comercial ('' si no tiene)
    cargo: () => (sesion?.asesor ? equipoDe(datos).find((x) => normNombre(x.asesor) === normNombre(sesion.asesor))?.cargo || '' : ''),
    mismoNombre: (a, b) => normNombre(a) === normNombre(b),
    datos: () => datos,
    cuentas: () => cuentas.map((c) => ({ ...c })),
    tareas: () => tareas.map((t) => sinInterno(t)),
    cargarTareas, guardarTareas, configurarTareas, puedeEditarTarea,
    tareasActivas: () => !!tareasToken,
    repoTareas: REPO_T,
    // Nombres de asesores de SAP (para vincular usuarios con rol Asesor)
    asesoresSAP: () => [...new Set([...(datos?.metas || []), ...(datos?.facturas || [])].map((r) => r.asesor))]
      .filter((a) => a && a !== '(Sin propietario)').sort((a, b) => a.localeCompare(b, 'es')),
    token,
    olvidarToken: () => { try { localStorage.removeItem(TKEY); } catch {} },
    repo: REPO,
  };

  // ---------- Pantalla de inicio de sesión ----------
  window.renderLogin = (root, alEntrar) => {
    root.innerHTML = `
      <div class="login-wrap">
      <div class="login-brand">
        <img src="assets/potenta-icono.svg" alt="" width="56" height="61">
        <div><div class="login-name">POTENTA</div><div class="login-sub">Panel de gestión</div></div>
      </div>
      <form class="card login" id="l-form" autocomplete="on">
        <h2>Iniciar sesión</h2>
        <p class="muted">Ingresa con tu usuario y contraseña para acceder al panel.</p>
        <label for="l-user">Usuario</label>
        <input id="l-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required>
        <label for="l-pass" style="margin-top:10px">Contraseña</label>
        <input id="l-pass" name="password" type="password" autocomplete="current-password" required>
        <label class="check"><input type="checkbox" id="l-rec"> Mantener la sesión en este dispositivo</label>
        <p class="form-error" id="l-err" hidden></p>
        <button class="primary" type="submit" id="l-btn" style="width:100%;margin-top:12px">Entrar</button>
        <p class="muted" style="font-size:.8rem;margin:12px 0 0">¿Olvidaste tu contraseña? Pídele al administrador que la restablezca.</p>
      </form>
      </div>`;
    $('#l-user', root).focus();
    $('#l-form', root).onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('#l-btn', root), err = $('#l-err', root);
      btn.disabled = true; btn.textContent = 'Verificando…'; err.hidden = true;
      try {
        await iniciar($('#l-user', root).value, $('#l-pass', root).value, $('#l-rec', root).checked);
        alEntrar();
      } catch (ex) {
        err.textContent = ex.message || 'No se pudo iniciar sesión.'; err.hidden = false;
        btn.disabled = false; btn.textContent = 'Entrar';
        $('#l-pass', root).select();
      }
    };
  };
})();
