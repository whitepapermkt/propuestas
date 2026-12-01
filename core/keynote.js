/* ==========================================================================
   4S REAL ESTATE · Deck → Keynote / PowerPoint (.pptx)
   Keynote no tiene un formato que se pueda generar desde la web, pero abre
   .pptx directo. Cada lámina del deck (el mismo del PDF) se convierte en:
     · fondo = imagen de la lámina SIN texto (fotos, mapas, tarjetas, íconos)
     · encima, los textos como cajas de texto editables, en su posición, con
       su fuente, tamaño y color.
   Lo usa /api/keynote (Chromium en el servidor):
     1) extraer()  → corre en la página con el deck armado: lee los textos de
                     cada lámina y los oculta para tomar la imagen de fondo
     2) armar()    → arma el .pptx con PptxGenJS
   ========================================================================== */
(function (root) {
  /* ---------- 1) En la página: textos de cada lámina ---------- */
  // Autocontenida (se manda tal cual a page.evaluate): no usa nada de fuera.
  function extraer() {
    const deck = document.getElementById("deck");
    if (!deck) throw new Error("No hay deck.");
    const color = (c) => {
      const m = String(c || "").match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      const a = p.length > 3 ? p[3] : 1;
      return { hex: p.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase(), a };
    };
    const px = (v) => parseFloat(v) || 0;
    const esBloque = (el) => !/^(inline|contents)$/.test(getComputedStyle(el).display);
    const mayus = (t, tt) => (tt === "uppercase" ? t.toLocaleUpperCase("es") : tt === "lowercase" ? t.toLocaleLowerCase("es")
      : tt === "capitalize" ? t.replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toLocaleUpperCase("es")) : t);

    // Distancia del borde superior del texto a su línea base, por fuente y tamaño. Se mide en un elemento de
    // prueba aparte (al final del deck, fuera de las láminas) para no insertar nada junto a los textos.
    const ascensos = new Map();
    const ascenso = (cs) => {
      const k = [cs.fontFamily, cs.fontSize, cs.fontWeight, cs.fontStyle].join("|");
      if (!ascensos.has(k)) {
        const t = document.createElement("div");
        t.style.cssText = "position:absolute;left:-9999px;top:0;white-space:nowrap;line-height:normal;margin:0;padding:0";
        Object.assign(t.style, { fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle });
        const tx = document.createTextNode("Hxg"), pr = document.createElement("div");
        pr.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline;margin:0;padding:0";
        t.append(tx, pr); deck.appendChild(t);
        const rg = document.createRange(); rg.selectNodeContents(tx);
        ascensos.set(k, pr.getBoundingClientRect().top - rg.getClientRects()[0].top);
        t.remove();
      }
      return ascensos.get(k);
    };

    // Formato de un pedazo de texto (fuente, tamaño, color, contorno, espaciado…)
    const pedazo = (n, cs) => {
      let t = n.nodeValue;
      if (!/pre/.test(cs.whiteSpace)) t = t.replace(/\s+/g, " ");
      const fill = color(cs.webkitTextFillColor || cs.color);
      const sw = px(cs.webkitTextStrokeWidth);
      return {
        t: mayus(t, cs.textTransform), fam: cs.fontFamily, peso: +cs.fontWeight || 400, it: cs.fontStyle !== "normal", size: px(cs.fontSize),
        fill: fill && fill.a > 0.02 ? fill : null,
        stroke: sw > 0 ? { w: sw, ...(color(cs.webkitTextStrokeColor) || { hex: "000000", a: 1 }) } : null,
        ls: cs.letterSpacing === "normal" ? 0 : px(cs.letterSpacing),
        u: /underline/.test(cs.textDecorationLine), nowrap: /nowrap|pre/.test(cs.whiteSpace)
      };
    };
    // Espacios: sin espacios al inicio/fin de un párrafo ni dobles entre pedazos
    const limpiar = (runs) => {
      runs.forEach((r, i) => {
        const prev = runs[i - 1];
        if (i === 0 || (prev && (prev.br || / $/.test(prev.t)))) r.t = r.t.replace(/^ +/, "");
        if (r.br || i === runs.length - 1) r.t = r.t.replace(/ +$/, "");
      });
      return runs.filter((r) => r.t);
    };
    let marcar = [], marcarTablas = [];
    const sueltos = new Set(); // dentro de una tabla, pero van como caja de texto aparte (p. ej. el número del gantt)
    const visible = (el) => !el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const flotado = (el, hasta) => { for (let e = el; e && e !== hasta; e = e.parentElement) if (getComputedStyle(e).float !== "none") return true; return false; };
    // Color de fondo detrás de un elemento (el primero no transparente hacia arriba)
    const fondoDe = (el) => { for (let e = el; e; e = e.parentElement) { const c = color(getComputedStyle(e).backgroundColor); if (c && c.a > 0.05) return c.hex; } return "FFFFFF"; };

    /* Tablas → tablas de Keynote (celdas, combinadas, colores, márgenes, textos y viñetas).
       Las separaciones entre filas/celdas (border-spacing) se hacen con bordes del color del fondo. */
    const tablaDe = (T, R) => {
      const tcs = getComputedStyle(T), sep = tcs.borderCollapse === "separate";
      const bs = tcs.borderSpacing.split(" ").map(px), hs = sep ? bs[0] || 0 : 0, vs = sep ? (bs.length > 1 ? bs[1] : bs[0]) || 0 : 0;
      const filas = [...T.rows].filter((r) => r.getBoundingClientRect().height > 0.5);
      if (!filas.length) return null;
      const fr = filas.map((r) => r.getBoundingClientRect());
      // Bordes de filas: a la mitad de cada separación
      const ys = [fr[0].top - vs / 2];
      for (let i = 0; i < fr.length - 1; i++) ys.push((fr[i].bottom + fr[i + 1].top) / 2);
      ys.push(fr[fr.length - 1].bottom + vs / 2);
      // Bordes de columnas: el inicio de cada celda (las combinadas abarcan varias)
      const celdas = filas.flatMap((r) => [...r.cells]).filter((c) => c.getBoundingClientRect().width > 0.5);
      const lefts = [...new Set(celdas.map((c) => Math.round(c.getBoundingClientRect().left * 2) / 2))].sort((a, b) => a - b)
        .filter((v, i, a) => !i || v - a[i - 1] > 1.5);
      const derecha = Math.max(...celdas.map((c) => c.getBoundingClientRect().right));
      const xs = lefts.map((v) => v - hs / 2).concat(derecha + hs / 2);
      const col = (x) => { let k = 0, d = Infinity; xs.forEach((v, i) => { const e = Math.abs(v - x); if (e < d) { d = e; k = i; } }); return k; };
      const detras = fondoDe(T.parentElement);
      const borde = (w, c) => (w > 0.5 ? { type: "solid", pt: +(w * 0.75).toFixed(2), color: c } : { type: "none" });
      const rows = filas.map((fila, ri) => [...fila.cells].filter((c) => c.getBoundingClientRect().width > 0.5).map((c) => {
        const cr = c.getBoundingClientRect(), ccs = getComputedStyle(c);
        const c0 = col(cr.left - hs / 2), c1 = col(cr.right + hs / 2);
        // Relleno: el elemento más al fondo que cubre la celda completa (p. ej. la barra del gantt)
        let relleno = null;
        [c, ...c.querySelectorAll("*")].forEach((e) => {
          const er = e.getBoundingClientRect(), bg = color(getComputedStyle(e).backgroundColor);
          if (bg && bg.a > 0.05 && er.width >= cr.width * 0.9 && er.height >= cr.height * 0.9) relleno = bg.hex;
        });
        // Párrafos: cada bloque dentro de la celda (los elementos de un flex en fila van en el mismo párrafo)
        const parrafos = new Map();
        const tw2 = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
        for (let n = tw2.nextNode(); n; n = tw2.nextNode()) {
          const el = n.parentElement;
          if (!n.nodeValue.trim() || !visible(el) || flotado(el, c)) continue;
          let b = el; while (b !== c && !esBloque(b)) b = b.parentElement;
          let enFila = false;
          if (b !== c) {
            const pe = b.parentElement, pcs = getComputedStyle(pe);
            if (pe !== c && c.contains(pe) && /flex/.test(pcs.display) && !/column/.test(pcs.flexDirection)) {
              // Flex en fila (número + nombre): el último elemento va en la celda, con sangría hasta donde empieza;
              // los anteriores (el número) van como caja aparte en su lugar
              const items = [...pe.children].filter((x) => x.textContent.trim());
              if (items.length > 1 && b !== items[items.length - 1]) { sueltos.add(b); continue; }
              b = pe; enFila = true;
            }
          }
          if (!parrafos.has(b)) {
            const bcs = getComputedStyle(b), li = el.closest("li"), esLi = !!li && c.contains(li);
            // Viñeta: el punto del deck es li::before (left en px desde el borde del li)
            const xb = esLi ? li.getBoundingClientRect().left + px(getComputedStyle(li, "::before").left) - cr.left : null;
            // Espacio antes del párrafo (margen de arriba del bloque; en la 1.ª viñeta, también el de la lista)
            const mt = (b !== c ? px(bcs.marginTop) : 0) + (esLi && li === li.parentElement.firstElementChild ? px(getComputedStyle(li.parentElement).marginTop) : 0);
            parrafos.set(b, { runs: [], bullet: esLi, xb, x0: Infinity, x1: -Infinity, tops: [], mt,
              align: /center/.test(bcs.textAlign) ? "center" : /right|end/.test(bcs.textAlign) ? "right" : "left",
              lh: bcs.lineHeight === "normal" ? null : px(bcs.lineHeight) });
          }
          const pa = parrafos.get(b), r = pedazo(n, getComputedStyle(el));
          const rg2 = document.createRange(); rg2.selectNodeContents(n);
          [...rg2.getClientRects()].forEach((q) => { if (q.width > 0.5) { pa.x0 = Math.min(pa.x0, q.left - cr.left); pa.x1 = Math.max(pa.x1, q.right - cr.left); pa.tops.push([q.top, q.height]); } });
          // Elementos de un flex en fila (p. ej. número + nombre en el gantt): separados por espacio
          if (enFila && pa.runs.length && !/\s$/.test(pa.runs[pa.runs.length - 1].t) && !/^\s/.test(r.t)) r.t = "  " + r.t;
          pa.runs.push(r);
          marcar.push(el);
        }
        return {
          cs: c.colSpan > 1 || c1 - c0 > 1 ? c1 - c0 : 1, rs: c.rowSpan > 1 ? c.rowSpan : 1,
          relleno, valign: /middle/.test(ccs.verticalAlign) ? "middle" : /bottom/.test(ccs.verticalAlign) ? "bottom" : "top",
          pad: [ccs.paddingTop, ccs.paddingRight, ccs.paddingBottom, ccs.paddingLeft].map(px),
          w: cr.width, ox: hs / 2, // ancho de la celda y media separación (la celda de Keynote llega a la mitad del hueco)
          h: ys[Math.min(ys.length - 1, ri + (c.rowSpan > 1 ? c.rowSpan : 1))] - ys[ri], gapV: vs, // alto de su fila en Keynote
          // Bordes [arriba, derecha, abajo, izquierda]: separación de la tabla (color del fondo) o borde propio
          borde: [["Top", vs], ["Right", hs], ["Bottom", vs], ["Left", hs]].map(([lado, gap]) => {
            const w = px(ccs["border" + lado + "Width"]);
            if (w > 0.5 && ccs["border" + lado + "Style"] !== "none") return borde(w, (color(ccs["border" + lado + "Color"]) || { hex: "000000" }).hex);
            // Sin borde: línea de 1 pt del color de la celda (cubre la junta entre celdas; con menos, Keynote deja una línea clara)
            return gap > 0.5 ? borde(gap, detras) : { type: "solid", pt: 1, color: relleno || detras };
          }),
          parrafos: [...parrafos.values()].map((pa) => {
            let lineas = 0, top = -Infinity, alto = 0;
            pa.tops.sort((a, b) => a[0] - b[0]).forEach(([t, h]) => { if (t > top + Math.min(h, alto || h) * 0.5) { lineas++; top = t; alto = h; } });
            const { tops, ...resto } = pa;
            return { ...resto, lineas, runs: limpiar(pa.runs) };
          }).filter((pa) => pa.runs.length)
        };
      }));
      marcarTablas.push(T);
      return { x: xs[0] - R.left, y: ys[0] - R.top, colW: xs.slice(1).map((v, i) => v - xs[i]), rowH: ys.slice(1).map((v, i) => v - ys[i]), rows };
    };

    return [...deck.querySelectorAll(":scope > .d-slide")].map((sl) => {
      const R = sl.getBoundingClientRect();
      // Textos que no se pueden pasar a una caja normal (girados, verticales, gigantes decorativos, SVG): se quedan en la imagen
      const fijo = (el) => {
        for (let e = el; e && e !== sl; e = e.parentElement) {
          const c = getComputedStyle(e);
          if (c.transform !== "none" || c.writingMode !== "horizontal-tb") return true;
        }
        return !!el.closest("svg") || px(getComputedStyle(el).fontSize) > 200;
      };
      const bloques = new Map(), orden = [];
      const tablasEl = [...sl.querySelectorAll("table.d-tb, table.d-gantt")];
      const tablas = tablasEl.map((T) => tablaDe(T, R)).filter(Boolean);
      const tw = document.createTreeWalker(sl, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let n = tw.nextNode(); n; n = tw.nextNode()) {
        if (n.nodeType === 1) {
          // <br>: salto de línea en el texto de su bloque
          if (n.tagName === "BR") {
            let b = n.parentElement; while (b !== sl && !esBloque(b)) b = b.parentElement;
            const blq = bloques.get(b);
            if (blq && blq.runs.length) blq.runs[blq.runs.length - 1].br = true;
          }
          continue;
        }
        if (!n.nodeValue.trim()) continue;
        const el = n.parentElement;
        if (!el) continue;
        if (fijo(el)) continue; // se queda visible en la imagen
        const tb = el.closest("table");
        if (tb && tablasEl.includes(tb) && !flotado(el, tb) && ![...sueltos].some((x) => x.contains(el))) continue; // va dentro de la tabla de Keynote
        if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const cs = getComputedStyle(el);
        const rg = document.createRange(); rg.selectNodeContents(n);
        const rects = [...rg.getClientRects()].filter((q) => q.width > 0.5 && q.height > 0.5);
        if (!rects.length) continue;
        let b = el; while (b !== sl && !esBloque(b)) b = b.parentElement;
        // Línea base de la primera línea = arriba del texto + ascenso de su fuente
        if (!bloques.has(b)) { bloques.set(b, { el: b, runs: [], rects: [], base: rects[0].top + ascenso(cs) }); orden.push(b); }
        const blq = bloques.get(b);
        blq.runs.push(pedazo(n, cs));
        blq.rects.push(...rects);
        // Texto directo de un contenedor flex/grid: se acomoda por su propio rectángulo, no por el del contenedor
        if (el === b && /flex|grid/.test(cs.display)) blq.anon = true;
        marcar.push(el);
      }

      const textos = orden.map((b) => {
        const blq = bloques.get(b), bcs = getComputedStyle(b);
        const runs = limpiar(blq.runs);
        if (!runs.length) return null;
        // Rectángulo del texto y caja de contenido del bloque (ancho en el que se acomodan las líneas)
        const U = blq.rects.reduce((a, q) => ({ l: Math.min(a.l, q.left), t: Math.min(a.t, q.top), r: Math.max(a.r, q.right), b: Math.max(a.b, q.bottom) }),
          { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity });
        const br = b.getBoundingClientRect();
        const cl = br.left + px(bcs.borderLeftWidth) + px(bcs.paddingLeft), cr = br.right - px(bcs.borderRightWidth) - px(bcs.paddingRight);
        // Líneas que ocupa el texto (rectángulos que se enciman en vertical = misma línea)
        // (renglón nuevo = empieza más de media altura abajo del anterior; los renglones pueden encimarse un poco)
        let lineas = 0, top = -Infinity, alto = 0;
        [...blq.rects].sort((a, q) => a.top - q.top).forEach((q) => {
          if (q.top > top + Math.min(q.height, alto || q.height) * 0.5) { lineas++; top = q.top; alto = q.height; }
        });
        // Una sola línea, sin cortes o texto suelto en flex/grid: la caja se ajusta al texto (con holgura al armar)
        const libre = blq.anon || lineas === 1 || runs.every((r) => r.nowrap) || cr - cl < 4;
        const l = libre ? U.l : Math.min(cl, U.l), r = libre ? U.r : Math.max(cr, U.r);
        const al = bcs.textAlign;
        let align = /center/.test(al) ? "center" : /right|end/.test(al) ? "right" : /justify/.test(al) ? "justify" : "left";
        // Texto suelto centrado por flex/grid (p. ej. el número dentro del círculo): se centra también en Keynote
        if (blq.anon && lineas === 1) {
          const cc = (cl + cr) / 2, uc = (U.l + U.r) / 2;
          align = Math.abs(uc - cc) < 3 ? "center" : Math.abs(U.r - cr) < 3 ? "right" : "left";
        }
        // Pastilla/etiqueta con fondo o borde ajustada a su texto (p. ej. "Entregable: …"): centrado, para que si la
        // Futura de Keynote sale un poco más ancha crezca parejo hacia los dos lados y no se salga por uno
        const fondo = (color(bcs.backgroundColor) || { a: 0 }).a > 0.05 || px(bcs.borderLeftWidth) > 0;
        if (!blq.anon && lineas === 1 && fondo && Math.abs((cr - cl) - (U.r - U.l)) < 3) align = "center";
        return {
          x: l - R.left, y: U.t - R.top, w: r - l, h: U.b - U.t, base: blq.base - R.top, libre, lineas, align,
          lh: bcs.lineHeight === "normal" ? null : px(bcs.lineHeight),
          runs
        };
      }).filter(Boolean);

      // Marca (un atributo no mueve nada) los elementos con texto extraído, para ocultarlos en la imagen de fondo.
      // Al final: si se marcaran durante la lectura, los hijos heredarían el relleno transparente antes de leerse.
      marcar.forEach((el) => el.setAttribute("data-kx", "")); marcar = [];
      marcarTablas.forEach((T) => T.setAttribute("data-ktabla", "")); marcarTablas = [];
      return { textos, tablas };
    });
  }

  // En el servidor no hay Futura (licencia): el deck se mide con Jost. Para que las líneas se corten igual que
  // con la Futura que usará Keynote, Jost se agranda a lo ancho de Futura (Book ≈ 103 %, Bold ≈ 110 %; medido).
  // Solo afecta la medición: el texto se oculta en la imagen y en Keynote sale en Futura. Va ANTES de prepararDeck().
  async function medirComoFutura() {
    if (document.fonts && [...document.fonts].some((f) => /Futura/i.test(f.family) && f.status === "loaded")) return "futura";
    for (const sh of document.styleSheets) {
      let rules; try { rules = sh.cssRules; } catch (_) { continue; }
      for (let i = rules.length - 1; i >= 0; i--)
        if (rules[i] instanceof CSSFontFaceRule && /Jost 4S/.test(rules[i].style.getPropertyValue("font-family"))) sh.deleteRule(i);
    }
    const st = document.createElement("style");
    const src = 'src:url("assets/fonts/Jost-latin.woff2") format("woff2")';
    st.textContent = `@font-face{font-family:"Jost 4S";font-weight:300 550;${src};size-adjust:103%}` +
      `@font-face{font-family:"Jost 4S";font-weight:551 900;${src};size-adjust:110%}`;
    document.head.appendChild(st);
    await Promise.all(['400 16px "Jost 4S"', '700 16px "Jost 4S"'].map((f) => document.fonts.load(f)));
    return "jost";
  }

  // Imagen de fondo sin texto: en los elementos marcados solo se vuelve transparente el relleno/contorno de las
  // letras (no "color", para no borrar viñetas ni bordes que usan currentColor). Nada se agrega ni se mueve.
  const CSS_SIN_TEXTO = "[data-ktabla]{visibility:hidden!important}[data-kx]{-webkit-text-fill-color:transparent!important;-webkit-text-stroke-color:transparent!important;text-shadow:none!important;text-decoration-color:transparent!important}";

  /* ---------- 2) Armar el .pptx ---------- */
  // Fuentes del deck: Futura y Bebas Neue. "Futura" en Keynote toma la Futura Book del equipo si está instalada
  // (la del deck original) y si no, la Futura del sistema (todas las Mac/iPhone la traen); negritas → Futura Bold
  const fuente = (r) => (/bebas/i.test(r.fam) ? { face: "Bebas Neue", bold: r.peso >= 600 }
    : { face: "Futura", bold: r.peso >= 550 });

  function armar(PptxGenJS, laminas, opts) {
    opts = opts || {};
    const pptx = new PptxGenJS();
    pptx.defineLayout({ name: "DECK_4S", width: 13.333, height: 7.5 });
    pptx.layout = "DECK_4S";
    pptx.author = "4S Real Estate"; pptx.company = "4S Real Estate";
    if (opts.titulo) pptx.title = opts.titulo;
    const IN = (v) => +(v / 96).toFixed(4), PT = (v) => +(v * 0.75).toFixed(2);
    // Interlineado exacto de cada caja (el de la lámina; si es "normal", el alto del renglón medido)
    const interlineado = (b) => b.lh || (b.lineas === 1 ? b.h : 1.2 * Math.max(...b.runs.map((r) => r.size)));
    // Posición vertical por la línea base de la primera línea (no depende de la fuente con que se midió).
    // Medido en Keynote: con interlineado exacto S, la primera línea base queda a 0.795 × S del borde de la caja
    // (igual en Futura y Bebas, cualquier tamaño; error < 1 px).
    const ajusteY = opts.ajusteY || ((b) => (b.base != null ? b.base - 0.795 * interlineado(b) : b.y));

    // Formato de un pedazo de texto en PowerPoint/Keynote
    const opc = (r) => {
      const f = fuente(r);
      const o = { fontFace: f.face, bold: f.bold, italic: r.it, fontSize: PT(r.size) };
      if (r.fill) { o.color = r.fill.hex; if (r.fill.a < 1) o.transparency = Math.round((1 - r.fill.a) * 100); }
      else { o.color = (r.stroke && r.stroke.hex) || "000000"; o.transparency = 100; }
      if (r.stroke) o.outline = { size: Math.max(0.5, PT(r.stroke.w)), color: r.stroke.hex };
      if (r.ls) o.charSpacing = PT(r.ls);
      if (r.u) o.underline = { style: "sng" };
      return o;
    };
    // Celda de tabla: párrafos (con viñetas), relleno, márgenes, bordes y combinadas
    // En celdas, Keynote usa UN solo margen para los 4 lados: se deja en 0 y la posición horizontal exacta de cada
    // párrafo va como sangría (izquierda y derecha). Keynote solo respeta la sangría izquierda en párrafos con viñeta:
    // los que no la tienen llevan una viñeta invisible (carácter de ancho cero). PptxGenJS no permite sangrías, así
    // que cada párrafo lleva una marca temporal (paraSpaceBefore = n/100) y escribir() pone las sangrías al final.
    const sangrias = [], EMU = (v) => Math.round(Math.max(0, v) * 9525);
    const M = 3; // margen de celda en px: Keynote aplica ~3 px aunque se pida 0, así que se pide exacto y se descuenta
    const celda = (c) => {
      const text = [], ox = (c.ox || 0) - M;
      const interl = (pa) => pa.lh || 1.2 * Math.max(...pa.runs.map((r) => r.size));
      // Si el texto (más el margen mínimo de Keynote) no cabe en el alto de la fila, Keynote la agranda y la tabla
      // se recorre: se aprieta un poco el interlineado de la celda (máximo 20 %) para que quepa en su alto
      const alto = c.parrafos.reduce((a, pa) => a + (pa.lineas || 1) * interl(pa), 0);
      const cabe = (c.h || Infinity) - 2 * M - 1; // (los bordes no cuentan: Keynote los dibuja encima)
      const ajuste = alto > cabe ? Math.max(0.8, cabe / alto) : 1;
      c.parrafos.forEach((pa, i) => {
        const S = interl(pa) * ajuste;
        let bullet = false, sang = null;
        if (pa.bullet && isFinite(pa.x0)) {
          bullet = true;
          sang = { marL: EMU(pa.x0 + ox), indent: -EMU(pa.x0 - (pa.xb != null ? pa.xb : pa.x0 - 13)), marR: pa.lineas > 1 ? EMU(c.pad[1] + ox) : 0 };
        } else if (pa.align === "left" && isFinite(pa.x0)) {
          if (pa.x0 + ox > 0.5) bullet = { characterCode: "200B" };
          // Sangría derecha solo si el texto corta línea (así corta en el mismo ancho); en una línea, sin límite
          sang = { marL: EMU(pa.x0 + ox), indent: -EMU(pa.x0 + ox), marR: pa.lineas > 1 ? EMU(c.pad[1] + ox) : 0 };
        } else if (pa.align === "right" && isFinite(pa.x1)) {
          sang = { marL: 0, indent: 0, marR: EMU(c.w - pa.x1 + ox) };
        }
        if (i > 0 && pa.mt > 0.5) sang = { ...(sang || { marL: 0, indent: 0, marR: 0 }), spc: Math.round(pa.mt * 0.75 * 100) };
        const marca = sang ? sangrias.push(sang) / 100 : undefined;
        pa.runs.forEach((r, j) => text.push({ text: r.t, options: { ...opc(r), align: pa.align, lineSpacing: PT(S), paraSpaceBefore: marca,
          bullet, breakLine: j === pa.runs.length - 1 && i < c.parrafos.length - 1 } }));
      });
      return {
        // Celda vacía: un carácter invisible de 1 pt (vacía, Keynote le pone su letra por defecto y agranda la fila)
        text: text.length ? text : [{ text: "\u200B", options: { fontSize: 1, lineSpacing: 1 } }],
        options: { fill: c.relleno ? { color: c.relleno } : undefined, valign: c.valign, border: c.borde,
          margin: Array(4).fill(+(M / 96).toFixed(4)), colspan: c.cs > 1 ? c.cs : undefined, rowspan: c.rs > 1 ? c.rs : undefined }
      };
    };

    laminas.forEach((L) => {
      const s = pptx.addSlide();
      if (L.img) s.background = { data: L.img.replace(/^data:/, "") };
      // Tablas nativas (debajo de las cajas de texto sueltas)
      (L.tablas || []).forEach((T) => {
        s.addTable(T.rows.map((r) => r.map(celda)), {
          x: IN(T.x), y: IN(T.y), w: IN(T.colW.reduce((a, v) => a + v, 0)), colW: T.colW.map(IN), rowH: T.rowH.map(IN), margin: 0
        });
      });
      (L.textos || []).forEach((b) => {
        const runs = b.runs.map((r) => ({ text: r.t, options: { ...opc(r), breakLine: !!r.br } }));
        // Una sola línea: sin cortes (Keynote la deja en un renglón, anclada a su alineación).
        // Varias líneas: se acomodan en el mismo ancho que en la lámina, con un poco de holgura.
        const una = b.lineas === 1;
        const extra = una ? 0 : b.libre ? Math.max(8, b.w * 0.08) : 3;
        const x = b.align === "right" ? b.x - extra : b.align === "center" ? b.x - extra / 2 : b.x;
        s.addText(runs, {
          x: IN(x), y: IN(ajusteY(b)), w: IN(b.w + extra), h: IN(Math.max(b.h, 8)),
          margin: 0, align: b.align, valign: "top", wrap: !una, fit: "none", isTextBox: true,
          lineSpacing: PT(interlineado(b))
        });
      });
    });
    pptx._sangrias = sangrias;
    return pptx;
  }

  // Escribe el .pptx y pone las sangrías de los párrafos de las tablas (marcas de armar()). tipo: "nodebuffer" | "base64"
  async function escribir(pptx, JSZip, tipo) {
    const S = pptx._sangrias || [];
    const zip = await JSZip.loadAsync(await pptx.write({ outputType: "arraybuffer" }));
    for (const nombre of Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))) {
      const x = await zip.file(nombre).async("string");
      const y = x.replace(/<a:pPr([^>]*)>((?:(?!<\/a:pPr>)[\s\S])*?)<a:spcBef><a:spcPts val="(\d+)"\/><\/a:spcBef>/g, (m0, at, medio, k) => {
        const s = S[+k - 1];
        if (!s) return m0;
        return `<a:pPr${at.replace(/\s(marL|marR|indent)="[^"]*"/g, "")} marL="${s.marL}" marR="${s.marR || 0}" indent="${s.indent}">${medio}` +
          (s.spc ? `<a:spcBef><a:spcPts val="${s.spc}"/></a:spcBef>` : "");
      });
      // La marca de fin de párrafo trae 12 pt por defecto y Keynote la usa para el alto mínimo de las filas
      // (las agranda): se deja en 1 pt (no se ve)
      const z = y.replace(/<a:endParaRPr lang="en-US" sz="1200" dirty="0"\/>/g, '<a:endParaRPr lang="en-US" sz="100" dirty="0"/>');
      if (z !== x) zip.file(nombre, z);
    }
    return zip.generateAsync({ type: tipo, compression: "DEFLATE", compressionOptions: { level: 6 } });
  }

  const K = { extraer, medirComoFutura, CSS_SIN_TEXTO, armar, escribir, fuente };
  if (typeof module !== "undefined" && module.exports) module.exports = K;
  else root.KEYNOTE_4S = K;
})(typeof window !== "undefined" ? window : this);
