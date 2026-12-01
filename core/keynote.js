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
      const bloques = new Map(), orden = [], marcar = [];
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
        if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const cs = getComputedStyle(el);
        const rg = document.createRange(); rg.selectNodeContents(n);
        const rects = [...rg.getClientRects()].filter((q) => q.width > 0.5 && q.height > 0.5);
        if (!rects.length) continue;
        let b = el; while (b !== sl && !esBloque(b)) b = b.parentElement;
        // Línea base de la primera línea = arriba del texto + ascenso de su fuente
        if (!bloques.has(b)) { bloques.set(b, { el: b, runs: [], rects: [], base: rects[0].top + ascenso(cs) }); orden.push(b); }
        const blq = bloques.get(b);
        let t = n.nodeValue;
        if (!/pre/.test(cs.whiteSpace)) t = t.replace(/\s+/g, " ");
        t = mayus(t, cs.textTransform);
        const fill = color(cs.webkitTextFillColor || cs.color);
        const sw = px(cs.webkitTextStrokeWidth);
        blq.runs.push({
          t, fam: cs.fontFamily, peso: +cs.fontWeight || 400, it: cs.fontStyle !== "normal", size: px(cs.fontSize),
          fill: fill && fill.a > 0.02 ? fill : null,
          stroke: sw > 0 ? { w: sw, ...(color(cs.webkitTextStrokeColor) || { hex: "000000", a: 1 }) } : null,
          ls: cs.letterSpacing === "normal" ? 0 : px(cs.letterSpacing),
          u: /underline/.test(cs.textDecorationLine), nowrap: /nowrap|pre/.test(cs.whiteSpace)
        });
        blq.rects.push(...rects);
        // Texto directo de un contenedor flex/grid: se acomoda por su propio rectángulo, no por el del contenedor
        if (el === b && /flex|grid/.test(cs.display)) blq.anon = true;
        marcar.push(el);
      }

      const textos = orden.map((b) => {
        const blq = bloques.get(b), bcs = getComputedStyle(b);
        // Espacios: sin espacios al inicio/fin del bloque ni dobles entre pedazos
        blq.runs.forEach((r, i) => {
          const prev = blq.runs[i - 1];
          if (i === 0 || (prev && (prev.br || / $/.test(prev.t)))) r.t = r.t.replace(/^ +/, "");
          if (r.br || i === blq.runs.length - 1) r.t = r.t.replace(/ +$/, "");
        });
        const runs = blq.runs.filter((r) => r.t);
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
      marcar.forEach((el) => el.setAttribute("data-kx", ""));
      return { textos };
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
  const CSS_SIN_TEXTO = "[data-kx]{-webkit-text-fill-color:transparent!important;-webkit-text-stroke-color:transparent!important;text-shadow:none!important;text-decoration-color:transparent!important}";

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

    laminas.forEach((L) => {
      const s = pptx.addSlide();
      if (L.img) s.background = { data: L.img.replace(/^data:/, "") };
      (L.textos || []).forEach((b) => {
        const runs = b.runs.map((r) => {
          const f = fuente(r);
          const o = { fontFace: f.face, bold: f.bold, italic: r.it, fontSize: PT(r.size), breakLine: !!r.br };
          if (r.fill) { o.color = r.fill.hex; if (r.fill.a < 1) o.transparency = Math.round((1 - r.fill.a) * 100); }
          else { o.color = (r.stroke && r.stroke.hex) || "000000"; o.transparency = 100; }
          if (r.stroke) o.outline = { size: Math.max(0.5, PT(r.stroke.w)), color: r.stroke.hex };
          if (r.ls) o.charSpacing = PT(r.ls);
          if (r.u) o.underline = { style: "sng" };
          return { text: r.t, options: o };
        });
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
    return pptx;
  }

  const K = { extraer, medirComoFutura, CSS_SIN_TEXTO, armar, fuente };
  if (typeof module !== "undefined" && module.exports) module.exports = K;
  else root.KEYNOTE_4S = K;
})(typeof window !== "undefined" ? window : this);
