/* Potenta · Administración de usuarios (solo administradores) */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ROLES = { admin: 'Administrador', lector: 'Lector', asesor: 'Asesor' };
  const ORDEN = { admin: 0, lector: 1, asesor: 2 };
  // Qué pestañas ve un usuario con rol Asesor
  const AREAS = { comercial: 'Comercial y HubSpot', marketing: 'Solo Marketing', ambas: 'Comercial, HubSpot y Marketing' };
  const areaDe = (c) => (AREAS[c.area] ? c.area : 'comercial');
  const optsArea = (sel) => Object.entries(AREAS).map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('');
  let msg = '';

  function render(root) {
    const A = window.PotentaAuth;
    if (!A.esAdmin()) {
      root.innerHTML = '<div class="page-head"><h1>Usuarios</h1></div><p class="muted">Solo un administrador puede gestionar usuarios.</p>';
      return;
    }
    const yo = A.sesion().usuario.toLowerCase();
    const cs = A.cuentas().sort((a, b) => (ORDEN[a.rol] - ORDEN[b.rol]) || a.usuario.localeCompare(b.usuario, 'es'));
    const asesores = A.asesoresSAP();
    // Grupo de cada asesor: todos los nombres de SAP y de HubSpot, con el grupo que tienen hoy
    const nn = (x) => String(x ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const d = A.datos() || {};
    const nombres = new Map(), deDatos = new Map();
    const asignados = new Map((d.grupos || []).map((g) => [nn(g.asesor), g.region]));
    const sumar = (n, reg) => {
      n = String(n ?? '').trim(); if (!n || n.startsWith('(')) return;
      const k = nn(n); if (!nombres.has(k)) nombres.set(k, n);
      if (reg && reg !== 'Sin asignar' && !deDatos.has(k)) deDatos.set(k, reg);
    };
    (d.grupos || []).forEach((g) => sumar(g.asesor));
    [...(d.metas || []), ...(d.procesos || []), ...(d.facturas || []), ...(d.cotizaciones || [])].forEach((r) => sumar(r.asesor, r.region));
    (d.negocios || []).forEach((r) => { sumar(r.propietario); sumar(r.copropietario); });
    const filasG = [...nombres].map(([k, n]) => ({ n, region: asignados.get(k) || deDatos.get(k) || 'Sin asignar', aqui: asignados.has(k) }))
      .sort((a, b) => (b.region === 'Sin asignar') - (a.region === 'Sin asignar') || a.n.localeCompare(b.n, 'es'));
    const faltan = filasG.filter((x) => x.region === 'Sin asignar').length;
    // Calidad de datos: revisiones que afectan a los números de Comercial y HubSpot
    const money = (n) => new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(n) || 0);
    const int = (n) => new Intl.NumberFormat('es-EC').format(Math.round(Number(n) || 0));
    const lista = (xs, n = 6) => (xs.length ? xs.slice(0, n).map(esc).join(', ') + (xs.length > n ? ` y ${xs.length - n} más` : '') : '');
    const unicos = (xs) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    const val = (rs) => rs.reduce((x, r) => x + (r.valor || 0), 0);
    const hoy = new Date(), hoyIso = hoy.toISOString().slice(0, 10);
    const diasDesde = (iso) => (iso ? (Date.parse(hoyIso) - Date.parse(String(iso).slice(0, 10))) / 864e5 : 0);
    const fac = d.facturas || [], cot = d.cotizaciones || [], neg = d.negocios || [], met = d.metas || [];
    const anioAct = fac.length ? Math.max(...fac.map((r) => r.anio)) : null;
    const facAct = fac.filter((r) => r.anio === anioAct);
    const conMeta = new Set(met.filter((x) => x.meta > 0).map((x) => nn(x.asesor)));
    const vendieron = new Set(facAct.map((r) => nn(r.asesor)));
    const sapNombres = new Set([...fac, ...met, ...(d.procesos || []), ...(d.grupos || [])].map((r) => nn(r.asesor)));
    const sinMeta = unicos(facAct.filter((r) => r.asesor && !conMeta.has(nn(r.asesor))).map((r) => r.asesor));
    const metaSinVenta = unicos(met.filter((x) => x.meta > 0 && !vendieron.has(nn(x.asesor))).map((x) => x.asesor));
    const facNeg = fac.filter((r) => !(r.valor > 0));
    const facSin = fac.filter((r) => !r.asesor || !r.cliente);
    const cotViejas = cot.filter((r) => r.resultado === 'Abierta' && diasDesde(r.fecha) > 90);
    const ABIERTAS = ['P', 'D', 'C', 'S', 'N'];
    const negAb = neg.filter((r) => ABIERTAS.includes(r.etapa));
    const propNoSap = unicos(neg.filter((r) => r.propietario && !sapNombres.has(nn(r.propietario))).map((r) => r.propietario));
    const negSinValor = negAb.filter((r) => !(r.valor > 0));
    const negSinProp = neg.filter((r) => !r.propietario);
    const negSinFecha = neg.filter((r) => (r.etapa === 'W' && !r.fped) || (r.etapa === 'F' && !r.ffac && !r.fped));
    const negViejos = negAb.filter((r) => diasDesde(r.creado) > 365);
    const horasSync = d.generado ? (Date.now() - Date.parse(d.generado)) / 36e5 : null;
    const revisiones = [
      ['Última actualización de los datos', horasSync == null ? null : horasSync > 24 ? 'warn' : 'ok', '', '', d.generado ? `${new Date(d.generado).toLocaleString('es-EC', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}${horasSync > 24 ? ' · hace más de un día: revisa que el sincronizador esté corriendo en la PC' : ''}` : 'Sin fecha'],
      ['Asesores sin región (Costa / Sierra)', faltan ? 'warn' : 'ok', faltan, '', faltan ? `${lista(filasG.filter((x) => x.region === 'Sin asignar').map((x) => x.n))}. Sus ventas y negocios no suman a Costa ni a Sierra. Asígnalos abajo.` : ''],
      [`Asesores con ventas en ${anioAct ?? ''} sin meta`, sinMeta.length ? 'warn' : 'ok', sinMeta.length, val(facAct.filter((r) => sinMeta.includes(r.asesor))), sinMeta.length ? `${lista(sinMeta)}. No aparecen en el cumplimiento: carga su meta en Actualizar datos → Metas.` : ''],
      [`Metas de asesores sin ventas en ${anioAct ?? ''}`, metaSinVenta.length ? 'warn' : 'ok', metaSinVenta.length, '', metaSinVenta.length ? `${lista(metaSinVenta)}. Si ya no trabajan aquí, quita su meta: infla la meta total.` : ''],
      ['Facturas con valor cero o negativo', facNeg.length ? 'info' : 'ok', facNeg.length, val(facNeg), facNeg.length ? 'Pueden ser notas de crédito o anulaciones; ya restan en los totales.' : ''],
      ['Facturas sin asesor o sin cliente', facSin.length ? 'warn' : 'ok', facSin.length, val(facSin), facSin.length ? 'Corrige el vendedor o el cliente en SAP.' : ''],
      ['Cotizaciones abiertas con más de 90 días', cotViejas.length ? 'warn' : 'ok', cotViejas.length, val(cotViejas), cotViejas.length ? `Bajan la conversión y casi seguro están perdidas: ciérralas en SAP. Asesores: ${lista(unicos(cotViejas.map((r) => r.asesor)), 5)}.` : ''],
    ];
    if (neg.length) revisiones.push(
      ['Propietarios de HubSpot que no están en SAP', propNoSap.length ? 'warn' : 'ok', propNoSap.length, '', propNoSap.length ? `${lista(propNoSap)}. Revisa que el nombre sea igual en los dos sistemas o asígnales región abajo.` : ''],
      ['Negocios abiertos sin valor', negSinValor.length ? 'warn' : 'ok', negSinValor.length, '', negSinValor.length ? `No suman en el pronóstico. Asesores: ${lista(unicos(negSinValor.map((r) => r.propietario)), 5)}.` : ''],
      ['Negocios sin propietario', negSinProp.length ? 'warn' : 'ok', negSinProp.length, val(negSinProp), negSinProp.length ? 'Asígnales un propietario en HubSpot.' : ''],
      ['Negocios en Pedido o Facturación sin fecha', negSinFecha.length ? 'info' : 'ok', negSinFecha.length, val(negSinFecha), negSinFecha.length ? 'Se movieron de etapa antes de que HubSpot guardara la fecha; no cuentan en el mes a mes ni en el ciclo de venta.' : ''],
      ['Negocios abiertos creados hace más de un año', negViejos.length ? 'warn' : 'ok', negViejos.length, val(negViejos), negViejos.length ? `Inflan el pronóstico: ciérralos o dalos por perdidos. Asesores: ${lista(unicos(negViejos.map((r) => r.propietario)), 5)}.` : ''],
    );
    const nRev = revisiones.filter((r) => r[1] === 'warn').length;
    const optsAsesor = (sel, vacio = 'Elige el asesor de SAP…') => `<option value="">${vacio}</option>${asesores.map((x) => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('')}`;
    root.innerHTML = `
      <div class="page-head"><h1>Usuarios</h1><span class="muted">${cs.length} con acceso</span></div>
      <div class="card" style="margin-bottom:16px">
        <h2>Quién tiene acceso</h2>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Usuario</th><th class="nosort">Rol</th><th class="nosort">Área que ve</th><th class="nosort">Ve los datos de</th><th class="nosort">Desde</th><th class="nosort"></th></tr></thead>
          <tbody>${cs.map((c) => `<tr data-u="${esc(c.usuario)}">
            <td><b>${esc(c.usuario)}</b>${c.usuario.toLowerCase() === yo ? ' <span class="muted">(tú)</span>' : ''}</td>
            <td><select data-rol style="width:auto;min-width:132px" ${c.usuario.toLowerCase() === yo ? 'disabled title="No puedes cambiar tu propio rol"' : ''}>${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${c.rol === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
            <td>${c.rol === 'asesor' ? `<select data-area style="width:auto">${optsArea(areaDe(c))}</select><label class="mk-check" title="Ve y marca sus visitas de campo en Tareas"><input type="checkbox" data-tec ${c.tecnico ? 'checked' : ''}> Técnico de campo</label>` : '<span class="muted">Todo</span>'}</td>
            <td>${c.rol !== 'asesor' ? '<span class="muted">Toda la empresa</span>' : areaDe(c) === 'marketing' ? '<span class="muted">Solo sus actividades de marketing</span>' : `${c.asesor ? '' : '<span class="badge warn" style="margin-bottom:4px">Sin usuario SAP</span><br>'}<select data-asesor>${optsAsesor(c.asesor, c.asesor ? undefined : 'Asígnale su asesor de SAP…')}</select>`}</td>
            <td class="muted">${esc(c.creado || '—')}</td>
            <td class="row-actions"><button class="small" data-reset>Cambiar contraseña</button> ${c.usuario.toLowerCase() === yo ? '' : '<button class="small danger" data-del>Quitar acceso</button>'}</td>
          </tr>`).join('')}</tbody>
        </table></div>
        <div class="toolbar" style="margin-top:10px"><button class="small primary" data-guardar disabled>💾 Guardar cambios</button> <span class="muted" style="font-size:.85rem" data-pend-acc></span></div>
        <p class="muted" style="font-size:.85rem;margin:10px 0 0"><b>Administrador:</b> ve y cambia todo, actualiza datos y gestiona usuarios. <b>Lector:</b> consulta todo (Comercial, HubSpot y Tareas). <b>Asesor:</b> ve solo el área que elijas — <b>Comercial y HubSpot</b> (sus propias ventas, metas, cotizaciones y negocios, más la pestaña <i>Mis actividades comerciales</i>), <b>Solo Marketing</b> (<i>Mis actividades de marketing</i>) o ambas. Marca <b>Técnico de campo</b> a los asesores que hacen visitas: verán y marcarán sus visitas en Tareas; sus datos van cifrados aparte, así que no puede ver los de los demás.</p>
      </div>

      <div class="card" style="margin-bottom:16px" id="u-calidad">
        <div class="card-head"><h2>Calidad de datos</h2>${nRev ? `<span class="badge warn">${nRev} por revisar</span>` : '<span class="badge ok">Todo en orden</span>'}</div>
        <p class="muted" style="margin-top:0;font-size:.85rem">Revisiones automáticas sobre los datos de SAP y HubSpot. Lo que sale en amarillo hace que algún número de Comercial o HubSpot no sea exacto.</p>
        <div class="table-wrap flat"><table>
          <thead><tr><th class="nosort">Revisión</th><th class="nosort">Estado</th><th class="nosort num">Cantidad</th><th class="nosort num">Valor</th><th class="nosort">Detalle</th></tr></thead>
          <tbody>${revisiones.map(([t, n, c, v, det]) => `<tr><td><b>${esc(t)}</b></td><td>${n ? `<span class="badge ${n}">${n === 'ok' ? 'Bien' : n === 'warn' ? 'Revisar' : 'Info'}</span>` : ''}</td>
            <td class="num">${c === '' ? '' : int(c)}</td><td class="num">${v === '' ? '' : money(v)}</td><td class="wrap" style="font-size:.85rem;white-space:normal;min-width:260px">${det}</td></tr>`).join('')}</tbody>
        </table></div>
      </div>

      <div class="card" style="margin-bottom:16px" id="u-grupos">
        <div class="card-head"><h2>Grupo de cada asesor</h2>${faltan ? `<span class="badge warn">${faltan} sin grupo</span>` : '<span class="badge ok">Todos con grupo</span>'}</div>
        <p class="muted" style="margin-top:0;font-size:.85rem">Elige si cada asesor es de <b>Costa</b> o de <b>Sierra</b>. Lo que elijas aquí manda sobre lo que traiga SAP y se usa en Comercial, HubSpot, el sincronizador y el Excel. Cuando entre un asesor nuevo, aparecerá arriba como <b>Sin asignar</b>.</p>
        <div class="table-wrap flat scroll" style="max-height:420px"><table>
          <thead><tr><th class="nosort">Asesor</th><th class="nosort">Grupo</th><th class="nosort">De dónde sale</th></tr></thead>
          <tbody>${filasG.map((x) => `<tr data-g="${esc(x.n)}"><td><b>${esc(x.n)}</b></td>
            <td><select data-grupo style="width:auto">${['Costa', 'Sierra', 'Sin asignar'].map((r) => `<option ${x.region === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td>
            <td class="muted" style="font-size:.85rem">${x.aqui ? 'Asignado aquí' : x.region === 'Sin asignar' ? '<span class="badge warn">Falta asignar</span>' : 'Según SAP'}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">Todavía no hay asesores en los datos.</td></tr>'}</tbody>
        </table></div>
        <div class="toolbar" style="margin-top:12px"><button class="small primary" data-guardar disabled>💾 Guardar cambios</button> <span class="muted" style="font-size:.85rem" data-pend-gr></span></div>
      </div>

      <form class="card" id="u-alta" style="margin-bottom:16px">
        <h2>Agregar usuario</h2>
        <div class="form-grid">
          <div><label for="u-nombre">Usuario</label><input id="u-nombre" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="p. ej. ivette.osorio"></div>
          <div><label for="u-rol">Rol</label><select id="u-rol">${Object.entries(ROLES).map(([k, l]) => `<option value="${k}" ${k === 'asesor' ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div id="u-area-box"><label for="u-area">Área que ve</label><select id="u-area">${optsArea('comercial')}</select><label class="mk-check"><input type="checkbox" id="u-tec"> Técnico de campo</label></div>
          <div id="u-asesor-box"><label for="u-asesor">Asesor de SAP</label><select id="u-asesor">${optsAsesor('')}</select><label class="mk-check" title="Lo creas ahora y luego le asignas su asesor de SAP en la tabla de usuarios"><input type="checkbox" id="u-sinsap"> Todavía no tiene usuario SAP (lo asigno después)</label></div>
          <div><label for="u-clave">Contraseña</label><input id="u-clave" type="password" required minlength="8" autocomplete="new-password"></div>
          <div><label for="u-clave2">Repetir contraseña</label><input id="u-clave2" type="password" required minlength="8" autocomplete="new-password"></div>
        </div>
        <button class="primary" type="submit" style="margin-top:12px">💾 Guardar y agregar usuario</button>
      </form>

      <div class="card">
        <h2>Token de GitHub</h2>
        <p class="muted" style="margin-top:0">Los cambios de usuarios se publican en GitHub. Usa el mismo token del importador de Excel; se guarda solo en este navegador.</p>
        <input type="password" id="u-token" value="${esc(A.token())}" placeholder="github_pat_…" autocomplete="off">
        <div class="toolbar" style="margin-top:8px"><button class="small primary" id="u-guardar-token">💾 Guardar token</button></div>
        <p id="u-msg" class="${msg.startsWith('✔') ? 'ok-msg' : 'form-error'}" ${msg ? '' : 'hidden'}>${esc(msg)}</p>
      </div>
      <div class="imp-barra" id="u-barra" hidden><span id="u-btxt"></span><button class="primary" data-guardar>💾 Guardar cambios</button></div><div class="imp-esp"></div>`;

    const token = () => $('#u-token', root).value.trim();
    const aviso = (t) => { msg = t; const p = $('#u-msg', root); p.textContent = t; p.hidden = !t; p.className = t.startsWith('✔') ? 'ok-msg' : 'form-error'; p.scrollIntoView({ block: 'nearest' }); };
    // Cambios pendientes: se acumulan y se publican juntos con cualquier botón Guardar
    const pend = { acc: {}, grupos: null };
    const nPend = () => Object.keys(pend.acc).length + (pend.grupos ? 1 : 0);
    const pintarPend = () => {
      const nA = Object.keys(pend.acc).length, partes = [];
      if (nA) partes.push(`${nA === 1 ? 'acceso de 1 usuario' : `accesos de ${nA} usuarios`} (${Object.keys(pend.acc).join(', ')})`);
      if (pend.grupos) partes.push('grupos Costa / Sierra');
      $('[data-pend-acc]', root).textContent = nA ? `Sin guardar: ${nA === 1 ? '1 usuario' : `${nA} usuarios`}` : '';
      $('[data-pend-gr]', root).textContent = pend.grupos ? 'Sin guardar' : '';
      $$('[data-guardar]', root).forEach((b) => { b.disabled = !nPend(); });
      $('#u-barra', root).hidden = !nPend();
      $('#u-btxt', root).textContent = `Tienes cambios sin guardar: ${partes.join(' y ')}.`;
    };
    const anotar = (u, cambio) => { pend.acc[u] = { ...(pend.acc[u] || {}), ...cambio }; pintarPend(); };
    const ejecutar = async (cambios, mensaje, ok, btn) => {
      // Suma lo pendiente (salvo usuarios que se dan de baja) para no perderlo al publicar
      const bajas = (cambios.bajas || []).map((x) => x.toLowerCase());
      const extra = Object.entries(pend.acc).filter(([u]) => !bajas.includes(u.toLowerCase())).map(([usuario, c]) => ({ usuario, ...c }));
      const altas = [...extra];
      for (const a of cambios.altas || []) { const i = altas.findIndex((x) => x.usuario === a.usuario); if (i >= 0) altas[i] = { ...altas[i], ...a }; else altas.push(a); }
      cambios = { ...cambios, altas, ...(pend.grupos ? { datos: { ...(cambios.datos || {}), grupos: pend.grupos } } : {}) };
      if (nPend() && extra.length + (pend.grupos ? 1 : 0) > 0 && !/pendientes/.test(mensaje)) mensaje += ' (y cambios pendientes de Usuarios)';
      const txt = btn?.textContent; if (btn) { btn.disabled = true; btn.textContent = 'Publicando…'; }
      try { await A.publicar(cambios, mensaje, token()); msg = `✔ ${ok} Los demás lo verán en 1 a 10 minutos.`; render(root); }
      catch (e) { aviso(`No se pudo publicar: ${e.message}`); if (btn) { btn.disabled = false; btn.textContent = txt; } }
    };
    const validar = (u, c1, c2) => {
      if (!/^[a-zA-Z0-9._@-]{3,40}$/.test(u)) return 'El usuario debe tener de 3 a 40 caracteres: letras, números, punto, guion o @ (sin espacios).';
      if (c1.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
      if (c1 !== c2) return 'Las contraseñas no coinciden.';
      return '';
    };

    $('#u-alta', root).onsubmit = (e) => {
      e.preventDefault();
      const u = $('#u-nombre', root).value.trim(), c1 = $('#u-clave', root).value, c2 = $('#u-clave2', root).value, rol = $('#u-rol', root).value;
      const area = rol === 'asesor' ? $('#u-area', root).value : undefined;
      const sinSap = $('#u-sinsap', root).checked;
      const asesor = rol === 'asesor' && area !== 'marketing' ? (sinSap ? '' : $('#u-asesor', root).value) : undefined;
      const err = validar(u, c1, c2); if (err) return aviso(err);
      if (rol === 'asesor' && area !== 'marketing' && !asesor && !sinSap) return aviso('Elige a qué asesor de SAP corresponde este usuario, o marca "Todavía no tiene usuario SAP".');
      if (A.cuentas().some((c) => c.usuario.toLowerCase() === u.toLowerCase())) return aviso('Ese usuario ya existe. Usa "Cambiar contraseña" si quieres restablecerla.');
      const tecnico = rol === 'asesor' && $('#u-tec', root).checked;
      ejecutar({ altas: [{ usuario: u, clave: c1, rol, asesor, area, ...(tecnico ? { tecnico } : {}) }] }, `Agrega usuario ${u}`, `Usuario "${u}" agregado.`, e.submitter);
    };
    const gruposUI = () => $$('tr[data-g]', root).map((tr) => ({ asesor: tr.dataset.g, region: $('[data-grupo]', tr).value })).filter((g) => g.region !== 'Sin asignar');
    const gruposIni = JSON.stringify(gruposUI());
    $$('[data-grupo]', root).forEach((sel) => sel.onchange = () => { const g = gruposUI(); pend.grupos = JSON.stringify(g) === gruposIni ? null : g; pintarPend(); });
    $$('[data-guardar]', root).forEach((b) => b.onclick = (e) => {
      if (!nPend()) return;
      const partes = [];
      if (Object.keys(pend.acc).length) partes.push(`accesos de ${Object.keys(pend.acc).join(', ')}`);
      if (pend.grupos) partes.push('grupos Costa / Sierra');
      ejecutar({}, `Actualiza usuarios: ${partes.join(' y ')} (cambios pendientes)`, 'Cambios guardados.', e.currentTarget);
    });
    $('#u-guardar-token', root).onclick = () => {
      const t = token(); if (!t) return aviso('Pega el token antes de guardarlo.');
      try { localStorage.setItem('potenta-gh-token', t); aviso('✔ Token guardado en este navegador.'); } catch { aviso('No se pudo guardar el token en este navegador.'); }
    };
    const verAsesor = () => { const as = $('#u-rol', root).value === 'asesor';
      $('#u-area-box', root).hidden = !as; $('#u-asesor-box', root).hidden = !as || $('#u-area', root).value === 'marketing';
      $('#u-asesor', root).disabled = $('#u-sinsap', root).checked; };
    $('#u-rol', root).onchange = verAsesor; $('#u-area', root).onchange = verAsesor; $('#u-sinsap', root).onchange = verAsesor; verAsesor();
    pintarPend();
    $$('tr[data-u]', root).forEach((tr) => {
      const u = tr.dataset.u;
      const rol = $('[data-rol]', tr);
      const antes = A.cuentas().find((c) => c.usuario === u);
      rol.onchange = () => {
        const nuevo = rol.value;
        if ((antes.rol === 'asesor') === (nuevo === 'asesor')) {
          return anotar(u, { rol: nuevo });
        }
        // Cambia la llave que abre sus datos: hace falta una contraseña nueva
        rol.value = antes.rol;
        window.openDialog({
          title: `Cambiar a ${ROLES[nuevo]}: ${u}`,
          ok: 'Aceptar',
          body: `<p class="muted" style="margin-top:0">${nuevo === 'asesor' ? 'Desde ahora solo verá sus propios datos.' : 'Desde ahora verá los datos de toda la empresa.'} Por seguridad, este cambio requiere definir una contraseña nueva para el usuario.</p>
            <div class="form-grid">
              ${nuevo === 'asesor' ? `<div class="full"><label for="rr">Área que ve</label><select id="rr" name="area">${optsArea(areaDe(antes))}</select></div>
              <div class="full" id="ra-box"><label for="ra">Asesor de SAP <span class="muted">(no hace falta si es solo Marketing)</span></label><select id="ra" name="asesor">${optsAsesor(antes.asesor)}</select><label class="mk-check"><input type="checkbox" name="sinsap"> Todavía no tiene usuario SAP (lo asigno después)</label></div>` : ''}
              <div><label for="r1">Nueva contraseña</label><input id="r1" name="c1" type="password" required minlength="8" autocomplete="new-password"></div>
              <div><label for="r2">Repetir</label><input id="r2" name="c2" type="password" required minlength="8" autocomplete="new-password"></div>
            </div>`,
          onSubmit: (fd) => {
            const err = validar(u, fd.c1, fd.c2); if (err) return err;
            if (nuevo === 'asesor' && fd.area !== 'marketing' && !fd.asesor && !fd.sinsap) return 'Elige el asesor de SAP o marca "Todavía no tiene usuario SAP".';
            rol.value = nuevo;
            anotar(u, { rol: nuevo, clave: fd.c1, ...(nuevo === 'asesor' ? { area: fd.area, asesor: fd.area === 'marketing' || fd.sinsap ? '' : fd.asesor } : {}) });
          },
        });
      };
      const selR = $('[data-area]', tr);
      if (selR) selR.onchange = () => {
        const area = selR.value;
        if (area === 'marketing' || antes.asesor || pend.acc[u]?.asesor) return anotar(u, { area });
        // Pasa a ver Comercial: hay que elegir su asesor de SAP
        selR.value = areaDe(antes);
        window.openDialog({
          title: `${u}: ${AREAS[area]}`, ok: 'Aceptar',
          body: `<p class="muted" style="margin-top:0">Para ver Comercial y HubSpot, elige de qué asesor de SAP son sus datos.</p><label for="ra2">Asesor de SAP</label><select id="ra2" name="asesor">${optsAsesor('')}</select><label class="mk-check"><input type="checkbox" name="sinsap"> Todavía no tiene usuario SAP (lo asigno después)</label>`,
          onSubmit: (fd) => { if (!fd.asesor && !fd.sinsap) return 'Elige el asesor de SAP o marca "Todavía no tiene usuario SAP".';
            selR.value = area; anotar(u, { area, asesor: fd.sinsap ? '' : fd.asesor }); },
        });
      };
      const ct = $('[data-tec]', tr);
      if (ct) ct.onchange = () => anotar(u, { tecnico: ct.checked });
      const selA = $('[data-asesor]', tr);
      if (selA) selA.onchange = () => { if (selA.value) anotar(u, { asesor: selA.value }); };
      $('[data-reset]', tr).onclick = () => {
        window.openDialog({
          title: `Nueva contraseña para ${u}`,
          ok: 'Guardar y publicar',
          body: '<div class="form-grid"><div><label for="r1">Nueva contraseña</label><input id="r1" name="c1" type="password" required minlength="8" autocomplete="new-password"></div><div><label for="r2">Repetir</label><input id="r2" name="c2" type="password" required minlength="8" autocomplete="new-password"></div></div>',
          onSubmit: (fd) => {
            const err = validar(u, fd.c1, fd.c2); if (err) return err;
            ejecutar({ altas: [{ usuario: u, clave: fd.c1 }] }, `Cambia contraseña de ${u}`, `Contraseña de "${u}" cambiada.`);
          },
        });
      };
      const del = $('[data-del]', tr);
      if (del) del.onclick = () => window.openDialog({
        title: 'Quitar acceso', ok: 'Quitar acceso',
        body: `<p>¿Quitar el acceso de <b>${esc(u)}</b>? Ya no podrá iniciar sesión.</p>`,
        onSubmit: () => { ejecutar({ bajas: [u] }, `Quita acceso a ${u}`, `"${u}" ya no tiene acceso.`); },
      });
    });
  }

  window.renderUsuarios = (root) => render(root);
})();
