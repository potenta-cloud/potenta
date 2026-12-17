/* Potenta · Descarga a Excel (.xlsx) sin librerías externas: arma el libro en el navegador */
(() => {
  'use strict';
  const enc = new TextEncoder();
  // Caracteres de control que Excel no acepta en el XML
  const CTRL = new RegExp(`[${String.fromCharCode(0)}-${String.fromCharCode(8)}${String.fromCharCode(11, 12)}${String.fromCharCode(14)}-${String.fromCharCode(31)}]`, 'g');
  const xml = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(CTRL, '');

  // ---------- ZIP sin compresión (lo que Excel necesita para abrir un .xlsx) ----------
  const TABLA_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  // comp: contenidos ya comprimidos (deflate) de cada archivo; si no vienen, se guardan sin comprimir
  function zip(archivos, comp) {
    const partes = [], central = []; let off = 0, i = -1;
    const d = new Date(), hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), fecha = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const [nombre, texto] of archivos) {
      i++;
      const n = enc.encode(nombre), raw = enc.encode(texto), crc = crc32(raw), b = comp ? comp[i] : raw, met = comp ? 8 : 0;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, met, true);
      h.setUint16(10, hora, true); h.setUint16(12, fecha, true); h.setUint32(14, crc, true); h.setUint32(18, b.length, true); h.setUint32(22, raw.length, true);
      h.setUint16(26, n.length, true); h.setUint16(28, 0, true);
      partes.push(new Uint8Array(h.buffer), n, b);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, met, true);
      c.setUint16(12, hora, true); c.setUint16(14, fecha, true); c.setUint32(16, crc, true); c.setUint32(20, b.length, true); c.setUint32(24, raw.length, true);
      c.setUint16(28, n.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), n);
      off += 30 + n.length + b.length;
    }
    const tam = central.reduce((s, x) => s + x.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, archivos.length, true); e.setUint16(10, archivos.length, true); e.setUint32(12, tam, true); e.setUint32(16, off, true);
    return new Blob([...partes, ...central, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // ---------- Libro ----------
  // Estilos: 0 normal · 1 encabezado en negrita · 2 número con miles · 3 porcentaje · 4 negrita con miles (subtotales) · 5 negrita
  const col = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  function hojaXml(filas) {
    const anchos = [];
    const rows = filas.map((f, r) => `<row r="${r + 1}">${f.map((c, i) => {
      const o = c && typeof c === 'object' ? c : { v: c };
      if (o.v == null || o.v === '') return '';
      const ref = `${col(i)}${r + 1}`;
      anchos[i] = Math.max(anchos[i] || 8, Math.min(60, String(o.v).length + 2));
      if (typeof o.v === 'number' && isFinite(o.v)) return `<c r="${ref}" s="${o.s ?? 2}"><v>${o.v}</v></c>`;
      return `<c r="${ref}" t="inlineStr" s="${o.s ?? 0}"><is><t xml:space="preserve">${xml(o.v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    const cols = anchos.length ? `<cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w || 8}" customWidth="1"/>`).join('')}</cols>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${rows}</sheetData></worksheet>`;
  }
  function libro(hojas) { return zip(archivosLibro(hojas)); }
  // Igual que libro, pero comprimido (los Excel grandes pesan unas 10 veces menos); si el navegador no puede, sin comprimir
  async function libroComprimido(hojas) {
    const f = archivosLibro(hojas);
    if (typeof CompressionStream === 'undefined') return zip(f);
    try {
      const comp = await Promise.all(f.map(([, t]) => new Response(new Blob([enc.encode(t)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer().then((x) => new Uint8Array(x))));
      return zip(f, comp);
    } catch { return zip(f); }
  }
  function archivosLibro(hojas) {
    const usados = new Set();
    hojas = hojas.map((h) => {
      let n = String(h.nombre || 'Hoja').replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Hoja', k = 2;
      while (usados.has(n.toLowerCase())) n = `${n.slice(0, 27)} (${k++})`;
      usados.add(n.toLowerCase()); return { ...h, nombre: n };
    });
    const f = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${hojas.map((h, i) => `<sheet name="${xml(h.nombre)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDEBE0"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="3" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="3" fontId="1" applyNumberFormat="1" applyFont="1"/><xf fontId="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
      ...hojas.map((h, i) => [`xl/worksheets/sheet${i + 1}.xml`, hojaXml(h.filas)]),
    ];
    return f;
  }

  // ---------- Desde las tablas que se ven en pantalla ----------
  // "$1.234" → 1234 · "30,8%" → 0,308 (formato %) · "▼ 5%" → -0,05 · el resto queda como texto
  function celda(txt, neg) {
    const t = txt.replace(/\s+/g, ' ').trim();
    if (!t || t === '—') return '';
    const m = t.match(/^([▲▼+-]?)\s*\$?\s*(-?[\d.]+(?:,\d+)?)\s*(%?)$/);
    if (!m) return { v: t, s: neg ? 5 : 0 };
    let n = Number(m[2].replace(/\./g, '').replace(',', '.'));
    if (!isFinite(n)) return { v: t };
    if (m[1] === '▼' || m[1] === '-') n = -Math.abs(n);
    return m[3] ? { v: n / 100, s: 3 } : { v: n, s: neg ? 4 : 2 };
  }
  function filasDe(tabla) {
    const out = [];
    tabla.querySelectorAll('tr').forEach((tr) => {
      if (tr.querySelector('.empty')) return;
      const enc = !!tr.closest('thead'), sub = tr.classList.contains('grupo-row');
      const f = [];
      tr.querySelectorAll('th, td').forEach((c) => {
        const t = (c.innerText || c.textContent || '');
        f.push(enc ? { v: t.trim(), s: 1 } : celda(t, sub));
        for (let k = 1; k < (c.colSpan || 1); k++) f.push('');
      });
      // Quita columnas vacías de barras: se resuelve después
      if (f.some((x) => x !== '' && (typeof x !== 'object' || x.v !== ''))) out.push(f);
    });
    // Columnas sin ningún dato (barras de progreso) se eliminan
    const n = Math.max(0, ...out.map((f) => f.length));
    const vacias = new Set([...Array(n).keys()].filter((i) => out.every((f) => { const x = f[i]; return x == null || x === '' || (typeof x === 'object' && x.v === ''); })));
    return out.map((f) => f.filter((_, i) => !vacias.has(i)));
  }
  function desdePantalla(root, archivo, info) {
    const hojas = [{ nombre: 'Resumen', filas: [[{ v: 'Potenta', s: 1 }], ...info.map((l) => [l])] }];
    root.querySelectorAll('table').forEach((t) => {
      if (t.closest('[hidden], .no-excel, .c-oculta')) return; // solo la pestaña abierta
      const card = t.closest('.card');
      let tit = (card?.querySelector('h2')?.innerText || 'Tabla').replace(/\s*\(\d[\d.]*\)\s*$/, '').trim();
      // Una segunda tabla dentro de la misma tarjeta lleva su subtítulo: "Por asesor (Pronóstico)"
      const sub = t.closest('.table-wrap')?.previousElementSibling;
      if (sub && sub.tagName === 'H3') tit = `${sub.innerText.trim()} (${tit.split(' ')[0]})`;
      const filas = filasDe(t);
      if (filas.length > 1) hojas.push({ nombre: tit, filas });
    });
    descargar(archivo, hojas);
  }
  async function descargar(archivo, hojas) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await libroComprimido(hojas));
    a.download = `${archivo.replace(/[\\/:*?"<>|]/g, '-')}.xlsx`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  window.PotentaExcel = { descargar, desdePantalla, libro, _celda: celda };
})();
