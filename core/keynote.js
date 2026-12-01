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
      const bloques = new Map(), orden = [], nodos = [];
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
        if (!el || fijo(el)) continue;
        if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const cs = getComputedStyle(el);
        const rg = document.createRange(); rg.selectNodeContents(n);
        const rects = [...rg.getClientRects()].filter((q) => q.width > 0.5 && q.height > 0.5);
        if (!rects.length) continue;
        let b = el; while (b !== sl && !esBloque(b)) b = b.parentElement;
        if (!bloques.has(b)) { bloques.set(b, { el: b, runs: [], rects: [], primero: n }); orden.push(b); }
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
        nodos.push(n);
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
        let lineas = 0, fin = -Infinity;
        [...blq.rects].sort((a, q) => a.top - q.top).forEach((q) => { if (q.top >= fin - 2) { lineas++; fin = q.bottom; } else fin = Math.max(fin, q.bottom); });
        // Una sola línea, sin cortes o texto suelto en flex/grid: la caja se ajusta al texto (con holgura al armar)
        const libre = blq.anon || lineas === 1 || runs.every((r) => r.nowrap) || cr - cl < 4;
        const l = libre ? U.l : Math.min(cl, U.l), r = libre ? U.r : Math.max(cr, U.r);
        // Línea base de la primera línea (para alinear el texto igual que en la lámina)
        const probe = document.createElement("span");
        probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline;padding:0;margin:0;border:0";
        blq.primero.parentNode.insertBefore(probe, blq.primero);
        const base = probe.getBoundingClientRect().top;
        probe.remove();
        const al = bcs.textAlign;
        return {
          x: l - R.left, y: U.t - R.top, w: r - l, h: U.b - U.t, base: base - R.top, libre, lineas,
          align: /center/.test(al) ? "center" : /right|end/.test(al) ? "right" : /justify/.test(al) ? "justify" : "left",
          lh: bcs.lineHeight === "normal" ? null : px(bcs.lineHeight),
          runs
        };
      }).filter(Boolean);

      // Oculta los textos que pasaron a cajas (la imagen de fondo queda sin ellos)
      nodos.forEach((n) => {
        const s = document.createElement("span");
        s.setAttribute("data-kt", "");
        n.parentNode.insertBefore(s, n); s.appendChild(n);
      });
      return { textos };
    });
  }

  // Estilo que deja invisibles los textos marcados (sin mover nada)
  const CSS_SIN_TEXTO = "[data-kt]{color:transparent!important;-webkit-text-fill-color:transparent!important;-webkit-text-stroke:0 transparent!important;text-shadow:none!important;text-decoration-color:transparent!important}";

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
    // Posición vertical: la caja empieza donde la primera línea deja su línea base igual que en la lámina
    const ajusteY = opts.ajusteY || ((b) => b.y);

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
        // Un poco de holgura para que Keynote no corte líneas que en la lámina sí caben
        const extra = b.libre ? Math.max(8, b.w * 0.08) : 3;
        const x = b.align === "right" ? b.x - extra : b.align === "center" ? b.x - extra / 2 : b.x;
        s.addText(runs, {
          x: IN(x), y: IN(ajusteY(b)), w: IN(b.w + extra), h: IN(Math.max(b.h, 8)),
          margin: 0, align: b.align, valign: "top", wrap: true, fit: "none", isTextBox: true,
          lineSpacing: b.lh ? PT(b.lh) : undefined
        });
      });
    });
    return pptx;
  }

  const K = { extraer, CSS_SIN_TEXTO, armar, fuente };
  if (typeof module !== "undefined" && module.exports) module.exports = K;
  else root.KEYNOTE_4S = K;
})(typeof window !== "undefined" ? window : this);
