/* ==========================================================================
   4S REAL ESTATE · Versión PDF de la propuesta
   Arma, solo al imprimir, un deck horizontal 16:9 con el mismo formato del
   PDF/Keynote de 4S: láminas institucionales (imágenes en assets/pdf/) +
   láminas del proyecto generadas con window.PROPUESTA.
   El botón "Descargar PDF" llama a window.descargarPDF().
   ========================================================================== */
(function () {
  const B = window.BASE_4S;
  const P = window.PROPUESTA;
  if (!B || !P) return;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const mxn = (n) => "$" + Number(n).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const list = (arr, fn) => (arr || []).map(fn).join("");
  const img = (n) => `assets/pdf/${n}.jpg`;

  // Láminas fijas del deck (exportadas del PDF original)
  const INSTITUCIONAL = ["01-portada", "02-vision", "03-modelo-negocio", "04-expertise", "05-portafolio", "06-clientes-mexico", "07-clientes-internacional", "08-awards"];
  // Láminas de introducción de cada servicio (s4s-pNN = página NN del catálogo SERVICIOS 4S 2025).
  //   "nombre"                      → lámina fija
  //   { estudio: "oferta" }         → lámina generada con el giro del estudio (si ese alcance va incluido)
  //   { si: "bloque", img: [...] }  → solo si ese bloque de alcance va incluido
  //   { variante: "x", img: [...] } → solo para esa variante (ej. tipo de sitio web)
  const INTRO_SERVICIO = {
    "estudio-mercado": ["11-estudio-mercado-portada", "12-estudio-mercado-pilares", { estudio: "oferta" }, { estudio: "demanda" }],
    "definicion-producto": ["17-definicion-producto-portada", "18-definicion-producto-diagrama", "19-definicion-producto-proceso"],
    "modelo-financiero": ["s4s-p22", "s4s-p23"],
    "preventa-simulada": ["s4s-p17", { si: "presencial", img: ["s4s-p18"] }, { si: "digital", img: ["s4s-p19"] }, "s4s-p20"],
    "concepto-creativo": ["s4s-p25", "s4s-p26", "s4s-p27", "s4s-p28", "s4s-p29"],
    "lanzamiento-comercial": ["s4s-p31", "s4s-p32"],
    "diagnostico-comercial": ["s4s-p70", "s4s-p71", "s4s-p72", "s4s-p73", "s4s-p74"],
    "direccion-comercial": ["s4s-p75", "s4s-p76", "s4s-p77", "s4s-p78", "s4s-p79", "s4s-p80"],
    "gerencia-comercial": ["s4s-p81", "s4s-p82", "s4s-p83", "s4s-p84", "s4s-p85", { inversion: true }]
  };
  const intro = (s, repetido) => list(INTRO_SERVICIO[s.id], (x) => {
    if (repetido && (typeof x === "string" || x.si || x.variante)) return ""; // en multiproyecto, la metodología fija va una vez
    if (typeof x === "string") return fija(x);
    if (x.estudio) return s.alcanceIds.has(x.estudio) ? estudioLamina(s, x.estudio) : "";
    if (x.si) return s.alcanceIds.has(x.si) ? list(x.img, fija) : "";
    if (x.variante) return s.variante === x.variante ? list(x.img, fija) : "";
    if (x.inversion) return inversionGerencia(s);
    return "";
  });

  // Gerencia Comercial · "Inversión servicios" (catálogo p. 86): la lámina original con la inversión y frecuencia de la propuesta
  function inversionGerencia(s) {
    const t = String(s.inversionTexto || "").trim();
    const m = t.match(/^([\d.,]+\s*%)\s*(.*)$/);
    const inv = m ? m[1].replace(/\s+/g, "") : t;
    const frec = m ? m[2].charAt(0).toUpperCase() + m[2].slice(1) : "";
    return lamina("d-img d-invg", `<img src="${img("s4s-p86")}" alt="">
      <span class="d-invg__c d-invg__inv">${esc(inv)}</span><span class="d-invg__c d-invg__frec">${esc(frec)}</span>`);
  }

  // Duración y precio según el tipo de cobro (único, mensual o comisión)
  const duracion = (s) => (s.cobro === "mensual" || s.cobro === "comision" ? `${s.meses} ${s.meses === 1 ? "Mes" : "Meses"}` : `${s.semanas} Semanas`);
  const precio = (s) => (s.cobro === "comision" ? `<span class="d-mxn__txt">${esc(s.inversionTexto)}</span>`
    : s.cobro === "mensual" ? `${mxn(s.inversion)}<span class="d-mxn__txt d-mxn__txt--mes">${mxn(s.mensual)} × ${s.meses} meses</span>` : mxn(s.inversion));

  // Multiproyecto: cada servicio lleva "proyecto" y se numera dentro de su proyecto
  const nPorProy = {};
  const servicios = P.servicios.map((s, i) => (s.proyecto == null ? B.resolver(s, i) : B.resolver(s, (nPorProy[s.proyecto] = (nPorProy[s.proyecto] ?? -1) + 1))));
  const subtotal = servicios.reduce((a, s) => a + s.inversion, 0);
  const desc = P.descuento?.monto > 0 ? P.descuento : null;
  const total = subtotal - (desc?.monto || 0);
  const proys = P.proyectos?.length ? P.proyectos : null;
  const srvDe = (k) => servicios.filter((s) => s.proyecto === k);
  const subProy = (k) => srvDe(k).reduce((a, s) => a + s.inversion, 0);
  const generales = proys ? servicios.filter((s) => s.proyecto == null) : [];
  const proyDe = (s) => (proys && s.proyecto != null ? proys[s.proyecto] : null);
  const girosDe = (s) => proyDe(s)?.giros || P.giros || [];
  const ciudadDe = (s) => proyDe(s)?.ciudad || P.ciudad;
  // Subtotal y descuento (si hay) + total, al pie de las tablas de inversión
  const totales = () => `<div class="d-total">${desc ? `<span class="d-total__det">Subtotal ${mxn(subtotal)}<i></i>${esc(desc.concepto)} <em>−${mxn(desc.monto)}</em></span>` : ""}<span>Total</span><b>${mxn(total)}</b></div>`;

  const pie = `<p class="d-pie">4SREALESTATE.COM · REAL ESTATE FORESIGHT</p>`;
  const lamina = (cls, html) => `<section class="d-slide ${cls}">${html}</section>`;
  const fija = (n) => lamina("d-img", `<img src="${img(n)}" alt="">`);
  const titulo = (hueco, lleno, invertido) =>
    `<h2 class="d-tit">${invertido ? `${esc(lleno)} <span class="d-out">${esc(hueco)}</span>` : `<span class="d-out">${esc(hueco)}</span> ${esc(lleno)}`}</h2>`;
  const cliente = `<div class="d-cli"><b>${esc(P.cliente)} · ${esc(P.proyecto)}</b><span>${esc(P.ciudad)}</span></div>`;

  // 09 · Portada del proyecto con los mapas
  function portada() {
    const conImg = (P.mapas || []).filter((m) => m.img);
    const mapas = (proys ? conImg.filter((m) => !m.proyecto) : conImg).slice(0, 2);
    const ciudadCorta = { "San Luis Potosí": "SLP", "Ciudad de México": "CDMX" }[P.ciudad] || P.ciudad;
    if (proys) return lamina("d-portada", `
      <div class="d-mapas d-mapas--${mapas.length}">
        ${list(mapas, (m) => `<figure><img src="${esc(m.img)}" alt=""><figcaption>${esc(m.titulo)}</figcaption></figure>`)}
      </div>
      <div class="d-portada__txt">
        <h1 class="d-tit d-tit--xl">Propuesta <span class="d-out">Estratégica</span></h1>
        <p><b>${esc(P.cliente)}</b><br>${esc(P.proyecto)} - ${proys.length} proyectos | ${esc(P.fecha)}</p>
      </div>`) + proyectosLaminas();
    return lamina("d-portada", `
      <div class="d-mapas d-mapas--${mapas.length}">
        ${list(mapas, (m) => `<figure><img src="${esc(m.img)}" alt=""><figcaption>${esc(m.titulo)}</figcaption></figure>`)}
      </div>
      <div class="d-portada__txt">
        <h1 class="d-tit d-tit--xl">Propuesta <span class="d-out">Estratégica</span></h1>
        <p><b>${esc(P.cliente)}</b><br>${esc(P.proyecto)} - ${esc(ciudadCorta)} | ${esc(P.fecha)}</p>
      </div>`);
  }

  // Multiproyecto: lámina con la lista de proyectos + una portada por proyecto que tenga imágenes
  function proyectosLaminas() {
    const lista = lamina("d-tabla", `
      <div class="d-head">${titulo("Proyectos", "Incluidos")}${cliente}</div>
      <table class="d-tb d-tb--proy">
        <thead><tr><th>#</th><th>Proyecto</th><th>Ubicación</th><th>Giros</th></tr></thead>
        <tbody>${list(proys, (p, i) => `<tr><td class="d-num">#${i + 1}</td><td class="d-srv">${esc(p.nombre)}</td><td>${esc(p.ciudad)}</td><td>${esc((p.giros || []).join(", "))}</td></tr>`)}</tbody>
      </table>
      ${pie}`);
    return lista;
  }
  // Portada de cada proyecto: sus imágenes (si tiene) o una portada tipográfica
  function portadaProyecto(p, i) {
      const mp = (P.mapas || []).filter((m) => m.img && m.proyecto === i).slice(0, 2);
      if (!mp.length) return lamina("d-linea", `
        <div class="d-linea__txt">
          <p class="d-linea__sup">Proyecto ${i + 1} de ${proys.length}</p>
          <h2 class="d-tit d-linea__tit">${esc(p.nombre)}</h2>
          <p class="d-linea__sub">${esc([p.ciudad, ...(p.giros || [])].filter(Boolean).join(" | "))}</p>
          <ul class="d-linea__srv">${list(srvDe(i), (s) => `<li><b>${s.num}</b>${esc(s.nombreLargo?.split(":")[0] || s.nombre)}</li>`)}</ul>
        </div>
        <span class="d-linea__marca">${String(i + 1).padStart(2, "0")}</span>
        ${pie}`);
      return lamina("d-portada", `
        <div class="d-mapas d-mapas--${mp.length}">
          ${list(mp, (m) => `<figure><img src="${esc(m.img)}" alt=""><figcaption>${esc(m.titulo)}</figcaption></figure>`)}
        </div>
        <div class="d-portada__txt">
          <h1 class="d-tit d-tit--xl">Proyecto <span class="d-out">${String(i + 1).padStart(2, "0")}</span></h1>
          <p><b>${esc(p.nombre)}</b><br>${esc([p.ciudad, ...(p.giros || [])].filter(Boolean).join(" | "))}</p>
        </div>`);
  }

  // Multiproyecto · Inversión por proyecto (después de la propuesta de servicios)
  function inversionProyectos() {
    if (!proys) return "";
    const filas = proys.map((p, i) => ({ n: `#${i + 1}`, nombre: p.nombre, sub: [p.ciudad, ...(p.giros || [])].filter(Boolean).join(" · "),
      items: srvDe(i).map((x) => `${x.nombre}: ${x.cobro === "comision" ? x.inversionTexto : mxn(x.inversion)}`), monto: mxn(subProy(i)) }));
    if (generales.length) filas.push({ n: "+", nombre: "Servicios generales", sub: "Para todos los proyectos", items: generales.map((s) => s.nombre), monto: generales.map(precio).join("<br>") });
    const paginas = trozos(filas, (f) => Math.max(72, 30 + f.items.length * 21), 440);
    return paginas.map((grupo, k) => lamina("d-tabla", `
      <div class="d-head">${titulo("Inversión por", "Proyecto")}${cliente}</div>
      <table class="d-tb">
        <thead><tr><th>#</th><th>Proyecto</th><th>Servicios</th><th class="r">Inversión MXN</th></tr></thead>
        <tbody>${list(grupo, (f) => `
          <tr><td class="d-num">${f.n}</td><td class="d-srv">${esc(f.nombre)}${f.sub ? `<small class="d-srv__sub">${esc(f.sub)}</small>` : ""}</td><td class="d-esp"><ul>${list(f.items, (t) => `<li>${esc(t)}</li>`)}</ul></td><td class="d-mxn">${f.monto}</td></tr>`)}
        </tbody>
      </table>
      ${k === paginas.length - 1 ? totales() : `<p class="d-sigue">Continúa en la siguiente lámina →</p>`}
      ${pie}`)).join("");
  }

  // 13/14 · Estudio de Oferta / Demanda con los giros, la medición de demanda y los puntos elegidos
  const ICONOS = { "validación de zona": "s13-validacion-zona-mapa", "unidades": "s13-unidades-m2-ocupacion", "lotes": "s13-unidades-m2-ocupacion", "precios de referencia": "s13-precios-referencia",
    "segmentación": "s14-segmentacion-mercado", "preferencias": "s14-preferencias-mercado", "capacidad": "s14-capacidad-mercado" };
  function estudioLamina(s, id) {
    const g = s.giro || {};
    // Giros con alcances detallados (Comercial): la lámina muestra la plantilla completa; el resto, lo elegido en el formulario
    const fuente = g.detalle || !s.giro ? B.alcanceGenerico(s.variantes?.length ? s.variantes : s.variante || "comercial") : s.alcances;
    const a = (fuente || []).find((x) => x.id === id);
    if (!a) return "";
    const oferta = id === "oferta";
    const principal = oferta ? "Análisis de oferta" : "Análisis de demanda", lateral = oferta ? "Benchmark" : "Mercado meta";
    const grupos = a.grupos || [];
    // Lámina resumen: solo el grupo principal (Big Data / Estimación van en las láminas de alcances)
    const tarjetasE = grupos.filter((x) => x.titulo === principal).flatMap((x) => x.items);
    const der = (grupos.find((x) => x.titulo === lateral)?.items || []).map((t) => {
      const k = t.indexOf(": ");
      const [tit, txt] = k > 0 ? [t.slice(0, k), t.slice(k + 2)] : ["", t];
      const ico = Object.entries(ICONOS).find(([p]) => tit.toLowerCase().startsWith(p));
      return `<div class="d-est__ico">${ico ? `<img src="assets/deck/icons/${ico[1]}.png" alt="">` : "<i></i>"}<div>${tit ? `<h5>${esc(tit)}</h5>` : ""}<p>${esc(txt.charAt(0).toUpperCase() + txt.slice(1))}</p></div></div>`;
    });
    const giros = girosDe(s).length ? `<h4>Giros</h4><p class="d-est__giros">${list(girosDe(s), (x) => `${esc(x)}<br>`)}</p>` : "";
    const medio = oferta
      ? `${giros}<h4>Benchmark</h4><p>Determinar las condiciones generales de la oferta directa e indirecta del producto en cuestión a analizar.</p><p>El análisis se complementa con Big Data (reventa y producto informal) de los giros anteriormente señalados.</p>`
      : `${list(g.demanda || [], (t) => `<p>${esc(t)}</p>`)}${giros}`;
    const intro = oferta
      ? `Análisis de <b>Oferta Formal e Informal</b> de la zona en análisis, con el fin de identificar los principales indicadores del mercado: ${esc(g.ofertaIntro || "precios por m² en renta/venta, ocupación, estacionamientos y giros presentes, entre otros")}.`
      : "Análisis cuantitativo de respuestas a compradores y/o inversionistas de la zona para conocer sus preferencias de mercado y disposición de compra del producto en el terreno en análisis.";
    return lamina("d-est", `
      <div class="d-est__top">
        <div><p class="d-est__sup">${oferta ? "Competencia" : "Mercado meta"}</p>
          <h2 class="d-tit d-est__tit"><span class="d-out">Estudio de</span> ${oferta ? "Oferta" : "Demanda"}</h2></div>
        <p class="d-est__intro">${intro}</p>
      </div>
      <div class="d-est__cols">
        <div><h4>${principal}</h4><div class="d-est__cards">${list(tarjetasE, (t) => `<div class="d-card">${esc(t.replace(/\.$/, ""))}</div>`)}</div></div>
        <div class="d-est__medio">${medio}</div>
        <div class="d-est__der">${der.join("")}</div>
      </div>
      ${pie}`);
  }

  // 10 · Nuevos proyectos (cadena de valor): resalta en rojo los pasos y complementos incluidos
  const ids = new Set(servicios.map((s) => s.id));
  const PASOS = [ // posición de cada columna / círculo en la lámina (px de 1280 × 720)
    { ids: ["estudio-mercado"], x: 137, w: 122 }, { ids: ["definicion-producto"], x: 265, w: 121 }, { ids: ["modelo-financiero"], x: 391, w: 122 },
    { ids: ["concepto-creativo"], x: 565, w: 121, gris: 1 }, { ids: ["lanzamiento-comercial"], x: 691, w: 122, gris: 1 },
    { ids: ["direccion-comercial", "gerencia-comercial"], x: 988, w: 122, y: 285, h: 294 }
  ];
  const CIRCULOS = [{ id: "preventa-simulada", x: 388, y: 569 }, { id: "diagnostico-comercial", x: 1131, y: 580 }];
  function cadena() {
    const cols = PASOS.filter((p) => p.ids.some((id) => ids.has(id)))
      .map((p) => `<i class="d-cad__col${p.gris ? " d-cad__col--gris" : ""}" style="left:${p.x}px;width:${p.w}px;top:${p.y || 203}px;height:${p.h || 376}px"></i>`);
    const circ = CIRCULOS.filter((c) => ids.has(c.id)).map((c) => `<i class="d-cad__circ" style="left:${c.x}px;top:${c.y}px"></i>`);
    return lamina("d-img d-cad", `<img src="${img("s4s-p08")}" alt="">${cols.join("")}${circ.join("")}`);
  }

  // Portada de línea de servicio: título en Bebas (sólido + contorno), número o letra en contorno y servicios incluidos
  function portadaLinea(l, lista = servicios) {
    const [p1, ...resto] = l.nombre.split(" ");
    const incl = lista.filter((s) => l.ids.includes(s.id));
    return lamina("d-linea", `
      <div class="d-linea__txt">
        <p class="d-linea__sup">Línea de servicio</p>
        <h2 class="d-tit d-linea__tit">${esc(p1)}${resto.length ? `<br><span class="d-out">${esc(resto.join(" "))}</span>` : ""}</h2>
        ${l.sub ? `<p class="d-linea__sub">${esc(l.sub)}</p>` : ""}
        ${l.ids.length > 1 ? `<ul class="d-linea__srv">${list(incl, (s) => `<li><b>${s.num}</b>${esc(s.nombreLargo?.split(":")[0] || s.nombre)}</li>`)}</ul>` : ""}
      </div>
      <span class="d-linea__marca">${esc(l.marca)}</span>
      ${pie}`);
  }

  // Grupos de alcance en tarjetas (con 3+ grupos la última lleva filete rojo, como el deck)
  const tarjetas = (grupos) => `
    <div class="d-cards${grupos.length > 2 ? " d-cards--rojo" : ""}" style="--cols:${grupos.length === 4 ? 2 : Math.min(grupos.length, 3)}">
      ${list(grupos, (g) => `<div class="d-card"><h4>${esc(g.titulo)}</h4><ul>${list(g.items, (i) => `<li>${esc(i)}</li>`)}</ul></div>`)}
    </div>`;

  // Tabla de add-ons con el formato del deck original ("Integraciones adicionales", catálogo p. 33).
  // Solo cambian los datos: add-ons elegidos, puntos, tiempo e inversión.
  function addons(s, a, cat) {
    const filas = (a.grupos || []).map((g) => {
      const cg = cat.grupos.find((x) => x.titulo === g.titulo);
      const ad = cg?.addon || {};
      const desc = cg && ad.nombre ? cg.items[0] : null;
      const vinetas = g.items.filter((t) => t !== desc);
      const precio = g.precio ?? ad.precio;
      return {
        pre: ad.pre || "", nombre: ad.nombre || g.titulo.split(" · ")[0], sub: ad.sub || "",
        desc: desc && g.items.includes(desc) ? desc : "", descNota: ad.descNota || "", vinetas,
        tiempo: g.tiempo ?? ad.tiempo ?? (g.titulo.split(" · ")[1] || ""),
        precio: precio ? `$${Number(precio).toLocaleString("es-MX")} MXN` : "",
        precioNota: g.precioNota ?? ad.precioNota ?? ""
      };
    });
    // Alto estimado por fila (≈80 caracteres por renglón en la columna de especificaciones; 4+ viñetas van en 2 columnas)
    const alto = (f) => Math.max(72, 20 + 16.3 * (Math.ceil((f.desc + f.descNota).length / 80) +
      (f.vinetas.length >= 4 ? Math.ceil(f.vinetas.length / 2) : f.vinetas.reduce((n, v) => n + Math.ceil(v.length / 80), 0))));
    const [fuerte, ...ligero] = String(a.titulo).replace(/^[\d.]+\s*/, "").split(" ");
    return trozos(filas, alto, 435).map((grupo) => lamina("d-add", `
      <p class="d-add__sup">${esc(s.pdf?.titulo || s.nombreLargo || s.nombre)}</p>
      <h2 class="d-add__tit"><b>${esc(fuerte)}</b>${ligero.length ? `<span>${esc(ligero.join(" "))}</span>` : ""}</h2>
      <div class="d-add__head"><span>Add-on</span><span>Especificaciones</span></div>
      <table class="d-add__tb"><tbody>${list(grupo, (f) => `
        <tr>
          <th>${f.pre ? `<span>${esc(f.pre)}</span>` : ""}<b>${esc(f.nombre)}</b>${f.sub ? `<span>${esc(f.sub)}</span>` : ""}</th>
          <td class="d-add__esp">${f.desc || f.descNota ? `<p>${esc(f.desc)}${f.descNota ? ` <i>${esc(f.descNota)}</i>` : ""}</p>` : ""}${f.vinetas.length ? `<ul${f.vinetas.length >= 4 ? ` class="d-add__2" style="grid-template-rows:repeat(${Math.ceil(f.vinetas.length / 2)},auto)"` : ""}>${list(f.vinetas, (v) => `<li>${esc(v)}</li>`)}</ul>` : ""}</td>
          <td class="d-add__t">${esc(f.tiempo)}</td>
          <td class="d-add__p">${f.precio ? `<b>${esc(f.precio)}</b>` : ""}${f.precioNota ? `<i>${esc(f.precioNota)}</i>` : ""}</td>
        </tr>`)}</tbody></table>
      <p class="d-add__v d-add__v--a">Real Estate Foresight</p><p class="d-add__v d-add__v--b">4SRealEstate.com</p>`));
  }

  function alcances(s) {
    const lista = s.alcances || [];
    const tituloSrv = s.pdf?.titulo || s.nombreLargo || s.nombre;
    const catAlc = Object.values(B.servicios[s.id]?.alcances || {}).flat();
    return lista.flatMap((a, k) => {
      const cat = catAlc.find((c) => a.id && c.id === a.id);
      if (cat?.tabla === "addons") return addons(s, a, cat);
      const [nombre, sufijo] = a.titulo.split(" · ");
      const pill = a.entregable ? `<span class="d-pill">Entregable: ${esc(a.entregable)}</span>` : "";
      // plano: los puntos en una sola lista; los grupos "aparte" (ej. Estimación) en su tarjeta debajo
      const aparte = (g) => cat?.grupos?.find((x) => x.titulo === g.titulo)?.aparte;
      const sueltos = (a.grupos || []).filter((g) => aparte(g));
      const cuerpo = a.plano
        ? `<div class="d-cards d-cards--lista"><div class="d-card"><ul>${list((a.grupos || []).filter((g) => !aparte(g)).flatMap((g) => g.items), (i) => `<li>${esc(i)}</li>`)}</ul></div></div>` +
          (sueltos.length ? `<div class="d-cards d-cards--rojo d-cards--aparte" style="--cols:${sueltos.length}">${list(sueltos, (g) => `<div class="d-card"><h4>${esc(g.titulo)}</h4><ul>${list(g.items, (i) => `<li>${esc(i)}</li>`)}</ul></div>`)}</div>` : "")
        : tarjetas(a.grupos || []);

      // Servicios con ficha (objetivo, antecesor…), como "2. Definición e Innovación de Producto"
      if (s.objetivo) {
        const ficha = [
          ["Servicio 4S", s.nombreLargo],
          ["Área de operación 4S", s.area],
          ["Servicio antecesor 4S", s.antecesor],
          ["Duración", s.semanas ? duracion(s).toLowerCase() : ""]
        ].filter(([, v]) => v);
        const req = s.pdf?.requerimientos || (s.requerimientos || []).join(" ");
        return lamina("d-alc", `
          <p class="d-sup">Descripción de alcances y entregables</p>
          <h2 class="d-tit d-tit--alc">${s.num}. ${esc(tituloSrv)}</h2>
          ${k === 0 ? `
            <div class="d-ficha">
              ${list(ficha, ([l, v]) => `<div><small>${esc(l)}</small><b>${esc(v)}</b></div>`)}
              ${req ? `<div class="d-ficha__req"><small>Requerimientos</small><p>${esc(req)}</p></div>` : ""}
            </div>
            <div class="d-obj"><small>Objetivo general de servicio</small><p>${esc(s.objetivo)}</p></div>` : ""}
          <div class="d-alc__bar${k ? " d-alc__bar--sola" : ""}"><span class="d-lbl">Alcance</span>${pill}</div>
          ${cuerpo}
          ${pie}`);
      }

      const etiqueta = sufijo ? (/^alcance/i.test(sufijo) ? sufijo : `Alcance ${sufijo}`) : "";
      return lamina("d-alc", `
        <p class="d-sup">Descripción de alcances y entregables</p>
        <div class="d-alc__head">
          <h2 class="d-tit d-tit--alc">${s.num}.${k + 1} ${esc(nombre.replace(/^[\d.]+\s*/, ""))}</h2>
          <div class="d-alc__der">${etiqueta ? `<span class="d-lbl">${esc(etiqueta)}</span>` : ""}${pill}</div>
        </div>
        ${a.nota ? `<p class="d-nota">${esc(a.nota)}</p>` : ""}
        ${cuerpo}
        ${pie}`);
    });
  }

  // 22 · Propuesta de servicios
  function propuestaServicios() {
    const espec = (s) => {
      // Estudio de mercado: giros analizados + especificaciones extra ("Se considera:")
      if (s.pdf?.especGiros && girosDe(s).length) {
        const extras = B.especExtras(s, ciudadDe(s));
        return `<p>${esc(s.pdf.especIntro)}</p><ul>${list(girosDe(s), (e) => `<li>${esc(e)}</li>`)}</ul>` +
          (extras.length ? `<p class="d-esp__sub">Se considera:</p><ul>${list(extras, (e) => `<li>${esc(e)}</li>`)}</ul>` : "");
      }
      const items = s.especificaciones || [];
      const intro = s.pdf?.especIntro;
      if (!items.length) return "";
      if (!intro && items.length === 1) return `<p>${esc(items[0])}</p>`;
      return `${intro ? `<p>${esc(intro)}</p>` : ""}<ul>${list(items, (e) => `<li>${esc(e)}</li>`)}</ul>`;
    };
    // Varias láminas si no caben: alto estimado por fila según sus líneas de especificaciones (el total va en la última)
    const lineas = (s) => (s.pdf?.especGiros && girosDe(s).length ? girosDe(s).length + B.especExtras(s, ciudadDe(s)).length + 2 : (s.especificaciones || []).length + 1);
    // Multiproyecto: una fila con el nombre del proyecto antes de sus servicios
    const filasT = proys ? servicios.flatMap((s, i) => (s.proyecto != null && servicios[i - 1]?.proyecto !== s.proyecto ? [{ hdr: s.proyecto }, s] : [s])) : servicios;
    const paginas = trozos(filasT, (s) => (s.hdr != null ? 38 : Math.max(72, 26 + lineas(s) * 16)), proys ? 420 : 470);
    return paginas.map((filas, k) => lamina("d-tabla", `
      <div class="d-head">${titulo("Propuesta de", "Servicios")}${cliente}</div>
      <table class="d-tb">
        <thead><tr><th>#</th><th>Servicio</th><th>Entrega</th><th>Especificaciones generales</th><th class="r">Inversión MXN</th></tr></thead>
        <tbody>${list(filas, (s) => s.hdr != null ? `
          <tr class="d-tb__proy"><td colspan="5">${String(s.hdr + 1).padStart(2, "0")} · ${esc(proys[s.hdr].nombre)}<span>${esc(proys[s.hdr].ciudad || "")}</span></td></tr>` : `
          <tr><td class="d-num">#${s.num}</td><td class="d-srv">${esc(s.pdf?.titulo || s.nombreLargo || s.nombre)}</td><td>${duracion(s)}</td><td class="d-esp">${espec(s)}</td><td class="d-mxn">${precio(s)}</td></tr>`)}
        </tbody>
      </table>
      ${k === paginas.length - 1 ? totales() : `<p class="d-sigue">Continúa en la siguiente lámina →</p>`}
      ${pie}`)).join("");
  }

  // Reparte filas en láminas según un alto estimado por fila
  function trozos(filas, alto, max) {
    const out = [[]]; let h = 0;
    filas.forEach((f) => {
      const a = alto(f);
      if (h + a > max && out[out.length - 1].length) { out.push([]); h = 0; }
      out[out.length - 1].push(f); h += a;
    });
    return out;
  }

  // 23 · Tiempos estimados (con muchas filas se reparte en varias láminas; con muchas semanas solo se muestran los meses)
  function tiempos() {
    const c = P.cronograma;
    if (!c?.filas?.length || !c.meses?.length) return "";
    const nSem = c.meses.reduce((a, m) => a + m.semanas, 0);
    const porLamina = 16, paginas = [];
    for (let i = 0; i < c.filas.length; i += porLamina) paginas.push(c.filas.slice(i, i + porLamina));
    const anchoSem = 770 / nSem, conSemanas = anchoSem >= 22;
    const mes = (m) => (m.semanas * anchoSem >= 90 ? m.nombre : m.semanas * anchoSem >= 34 ? m.nombre.slice(0, 3) : m.nombre.slice(0, 1));
    const celdas = (f) => {
      let h = "";
      for (let w = 0; w < nSem; ) {
        if (w === f.desde) {
          const span = f.hasta - f.desde + 1;
          h += `<td colspan="${span}"><i class="d-bar d-bar--${f.tipo === "hito" ? "hito" : "trabajo"}"></i></td>`;
          w += span;
        } else { h += "<td></td>"; w++; }
      }
      return h;
    };
    return paginas.map((filas) => {
      const alto = Math.min(68, Math.floor((conSemanas ? 330 : 360) / filas.length));
      return lamina("d-tiempos", `
      <div class="d-head">${titulo("Estimados", "Tiempos", true)}${cliente}</div>
      <table class="d-gantt${filas.length > 9 ? " d-gantt--compacto" : ""}" style="--alto:${alto}px">
        <thead>
          <tr><th class="d-gantt__lbl"></th>${list(c.meses, (m) => `<th class="d-mes${conSemanas ? "" : " d-mes--corto"}" colspan="${m.semanas}">${esc(mes(m))}</th>`)}</tr>
          ${conSemanas ? `<tr><th class="d-gantt__lbl"></th>${list(c.meses, (m) => Array.from({ length: m.semanas }, (_, i) => `<th class="d-sem">S${i + 1}</th>`).join(""))}</tr>` : ""}
        </thead>
        <tbody>${list(filas, (f) => `<tr><th class="d-gantt__lbl"><div><em>${esc(f.n)}</em><span>${esc(f.nombre)}</span></div></th>${celdas(f)}</tr>`)}</tbody>
      </table>
      <p class="d-txt">Desglose de tiempos para el proyecto. La información presentada en la siguiente tabla es estimada y puede llegar a cambiar. <b>4S Real Estate</b> vigila la ruta crítica y notifica por escrito sobre cambios que afecten la relación de tiempos en variables entregables.</p>
      ${pie}`);
    }).join("");
  }

  // 24 · Orden de trabajo (cada pago y cada mensualidad en su fila; más de 12 filas → varias láminas)
  function ordenTrabajo() {
    if (!P.pagos?.length) return "";
    // Las mensualidades de un mismo servicio van en una fila ("3 mensualidades de $30,000.00 · Noviembre – Enero");
    // el detalle mes a mes está en "Pagos por mes"
    const pagos = B.agruparPagos ? B.agruparPagos(P.pagos) : P.pagos, porLamina = 12, paginas = [];
    for (let i = 0; i < pagos.length; i += porLamina) paginas.push(pagos.slice(i, i + porLamina));
    return paginas.map((filas, k) => lamina("d-tabla", `
      <div class="d-head">${titulo("De trabajo", "Orden", true)}${cliente}</div>
      <table class="d-tb d-tb--pagos${filas.length > 4 ? " d-tb--muchos" : ""}${filas.length > 7 ? " d-tb--mas" : ""}">
        <thead><tr><th>#</th><th>Servicio</th><th>Concepto</th><th>Fechas</th><th class="r">Inversión MXN</th></tr></thead>
        <tbody>${list(filas, (p, i) => `
          <tr><td class="d-num">#${k * porLamina + i + 1}</td><td class="d-srv">${esc(p.servicio)}</td><td>${esc(p.concepto)}</td><td>${esc(p.fecha)}</td><td class="d-mxn">${p.montoTexto ? `<span class="d-mxn__txt">${esc(p.montoTexto)}</span>` : mxn(p.monto)}</td></tr>`)}
        </tbody>
      </table>
      ${k === paginas.length - 1 ? `<div class="d-total"><span>Total</span><b>${mxn(P.pagos.reduce((a, p) => a + p.monto, 0))}</b></div>
      ${P.notaPagos ? `<p class="d-legal">${esc(P.notaPagos)}</p>` : ""}` : `<p class="d-sigue">Continúa en la siguiente lámina →</p>`}
      ${pie}`)).join("");
  }

  // Pagos por mes (después de la orden de trabajo): una tarjeta por mes, como en la web, con el monto del mes y
  // el desglose de lo que se paga (proyecto · servicio, concepto y monto). Hasta 4 meses en una fila; más, 3 por fila
  // y hasta 6 por lámina. Si el desglose no cabe, ajustar() reduce el texto.
  function pagosMes() {
    const meses = B.pagosPorMes ? B.pagosPorMes(P.pagos) : [];
    if (meses.length < 2) return "";
    const porLamina = meses.length <= 4 ? 4 : 6, paginas = [];
    for (let i = 0; i < meses.length; i += porLamina) paginas.push(meses.slice(i, i + porLamina));
    const total = meses.reduce((a, m) => a + m.monto, 0);
    return paginas.map((grupo, k) => {
      const filas = grupo.length > 4 ? 2 : 1, cols = filas === 2 ? 3 : grupo.length, max = filas === 2 ? 4 : 7;
      return lamina("d-tabla d-pmes", `
      <div class="d-head">${titulo("Por mes", "Pagos", true)}${cliente}</div>
      <div class="d-pm${filas === 2 ? " d-pm--2" : ""}" style="--cols:${cols}">${list(grupo, (m) => {
        const items = m.pagos.length > max ? m.pagos.slice(0, max - 1) : m.pagos, resto = m.pagos.length - items.length;
        return `<div class="d-pm__card">
          <p class="d-pm__mes">${esc(m.mes)}</p>
          <p class="d-pm__monto">${mxn(m.monto)}</p>
          <ul class="d-pm__items">${list(items, (p) => `<li><span>${esc(p.servicio)}</span><b>${p.montoTexto ? esc(p.montoTexto) : mxn(p.monto)}</b>${p.concepto ? `<small>${esc(p.concepto)}</small>` : ""}</li>`)}${resto ? `<li class="d-pm__mas">+ ${resto} pago${resto > 1 ? "s" : ""} más</li>` : ""}</ul>
        </div>`;
      })}</div>
      ${k === paginas.length - 1 ? `<div class="d-total"><span>Total</span><b>${mxn(total)}</b></div>` : `<p class="d-sigue">Continúa en la siguiente lámina →</p>`}
      ${pie}`);
    }).join("");
  }

  function armar() {
    if (document.getElementById("deck")) return document.getElementById("deck");
    // Cada línea de servicio (Servicios Digitales, Dirección y Gerencia Comercial…) abre con su portada
    const vistos = new Set();
    const bloque = (lista) => {
      let lineaAnt = null;
      return lista.map((s) => {
        const l = B.lineaDe(s.id), nueva = !lineaAnt || lineaAnt.nombre !== l.nombre, repetido = vistos.has(s.id);
        lineaAnt = l; vistos.add(s.id);
        return (nueva && l.portadaPDF !== false && !repetido ? (l.portadaImg ? fija(l.portadaImg) : portadaLinea(l, lista)) : "") + intro(s, repetido) + alcances(s).join("");
      }).join("");
    };
    const porServicio = proys
      ? proys.map((p, k) => portadaProyecto(p, k) + bloque(srvDe(k))).join("") + bloque(generales)
      : bloque(servicios);
    const deck = document.createElement("div");
    deck.id = "deck";
    deck.innerHTML =
      list(INSTITUCIONAL, fija) +
      portada() +
      cadena() +
      porServicio +
      propuestaServicios() +
      inversionProyectos() +
      tiempos() +
      ordenTrabajo() +
      pagosMes() +
      fija("25-venues") +
      fija("26-cierre");
    document.body.appendChild(deck);
    document.documentElement.classList.add("deck-listo");
    return deck;
  }

  // Si los alcances no caben sobre el pie (p. ej. con puntos propios), reduce el texto de las tarjetas hasta que quepan
  function ajustar(deck) {
    const antes = deck.style.cssText;
    deck.style.cssText = "display:block;position:absolute;left:-20000px;top:0";
    // Parte de cero en cada llamada (p. ej. si la primera fue antes de cargar las fuentes)
    deck.querySelectorAll(".d-card, .d-esp, .d-tb, .d-tb td").forEach((el) => { el.style.fontSize = el.style.borderSpacing = el.style.paddingTop = el.style.paddingBottom = ""; });
    deck.querySelectorAll(".d-est").forEach((sl) => sl.style.removeProperty("--fs"));
    deck.querySelectorAll(".d-alc").forEach((sl) => {
      const cards = sl.querySelector(".d-cards");
      const card = cards && cards.querySelector(".d-card");
      if (!card) return;
      const tope = sl.getBoundingClientRect().top + 720 - 58;
      let fs = parseFloat(getComputedStyle(card).fontSize);
      while (cards.getBoundingClientRect().bottom > tope && fs > 11) {
        fs -= 0.5;
        cards.querySelectorAll(".d-card").forEach((c) => { c.style.fontSize = fs + "px"; });
      }
    });
    // Propuesta de servicios con muchas especificaciones: compacta filas y texto hasta que el total quede sobre el pie
    deck.querySelectorAll(".d-tabla").forEach((sl) => {
      const tb = sl.querySelector(".d-tb:not(.d-tb--pagos)"), tot = sl.querySelector(".d-total") || sl.querySelector(".d-sigue");
      if (!tb || !tot) return;
      const tope = sl.getBoundingClientRect().top + 720 - 58;
      const pasa = () => tot.getBoundingClientRect().bottom > tope;
      if (pasa()) {
        tb.style.borderSpacing = "0 6px";
        tb.querySelectorAll("td").forEach((td) => { td.style.paddingTop = td.style.paddingBottom = "8px"; });
      }
      let fs = 16.4;
      while (pasa() && fs > 10.5) {
        fs -= 0.25;
        tb.querySelectorAll(".d-esp").forEach((td) => { td.style.fontSize = fs + "px"; });
      }
    });
    deck.querySelectorAll(".d-pmes").forEach((sl) => {
      const grid = sl.querySelector(".d-pm"), tot = sl.querySelector(".d-total") || sl.querySelector(".d-sigue");
      if (!grid || !tot) return;
      sl.style.removeProperty("--pm");
      const tope = sl.getBoundingClientRect().top + 720 - 58;
      let fs = 14;
      while (tot.getBoundingClientRect().bottom > tope && fs > 10.5) { fs -= 0.5; sl.style.setProperty("--pm", fs + "px"); }
    });
    deck.querySelectorAll(".d-est").forEach((sl) => {
      const tope = sl.getBoundingClientRect().top + 720 - 58;
      const cols = [...sl.querySelectorAll(".d-est__cols > div")];
      let fs = 16.5;
      while (cols.some((c) => c.getBoundingClientRect().bottom > tope) && fs > 11) {
        fs -= 0.5;
        sl.style.setProperty("--fs", fs + "px");
      }
    });
    deck.style.cssText = antes;
  }

  const fuentes = () => (document.fonts
    ? ['400 16px "Futura 4S"', '700 16px "Futura 4S"', '400 16px "Jost 4S"', '600 16px "Jost 4S"', '700 16px "Bebas Neue"', '300 16px "Bebas Neue"']
        .map((f) => document.fonts.load(f).catch(() => null))
        .concat(document.fonts.ready)
    : []);
  const cargadas = (deck) =>
    Promise.all(
      [...deck.querySelectorAll("img")].map((im) =>
        im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; })
      ).concat(fuentes())
    );
  // Precarga las fuentes del deck para que Cmd+P (sin el botón) también mida el texto con la fuente final
  if (document.readyState === "complete") fuentes(); else addEventListener("load", fuentes);

  // Nombre del archivo al "Guardar como PDF" (igual que el deck original)
  let tituloWeb = document.title;
  const tituloPDF = `Propuesta ${P.proyecto} – ${P.cliente}`;
  addEventListener("beforeprint", () => { ajustar(armar()); tituloWeb = document.title; document.title = tituloPDF; });
  addEventListener("afterprint", () => { document.title = tituloWeb; });

  // Arma el deck y espera imágenes y fuentes (también lo usa /api/pdf en el servidor)
  window.prepararDeck = async () => {
    const deck = armar();
    await cargadas(deck);
    ajustar(deck);
  };

  // Celulares/tablets: su "Imprimir" ignora el tamaño 16:9 y saca carta vertical → PDF hecho en el servidor
  const esMovil = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const slug = location.pathname.replace(/\/+$/, "").split("/").pop().replace(/\.html$/, "");

  // Hoja inferior en el celular: Compartir (WhatsApp, correo, AirDrop, Archivos…) o Abrir
  function hojaPDF(file) {
    document.getElementById("hoja-pdf")?.remove();
    const url = URL.createObjectURL(file);
    const puedeCompartir = !!(navigator.canShare && navigator.canShare({ files: [file] }));
    const h = document.createElement("div");
    h.id = "hoja-pdf";
    h.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(15,16,17,.55);display:flex;align-items:flex-end;justify-content:center;font-family:inherit";
    const bs = "display:block;width:100%;padding:15px;border-radius:999px;font:inherit;font-size:14px;letter-spacing:.12em;text-transform:uppercase;text-align:center;text-decoration:none;cursor:pointer;";
    h.innerHTML = `<div style="background:#fff;color:#0f1011;width:100%;max-width:480px;border-radius:18px 18px 0 0;padding:22px 20px calc(20px + env(safe-area-inset-bottom));display:grid;gap:10px">
        <p style="margin:0 0 6px;font-size:15px;text-align:center">PDF listo · ${file.name.replace(/[&<>"]/g, "")}</p>
        ${puedeCompartir ? `<button type="button" data-a="compartir" style="${bs}border:0;background:#e5383b;color:#fff">Compartir PDF</button>` : ""}
        <a href="${url}" download="${file.name.replace(/"/g, "")}" target="_blank" rel="noopener" style="${bs}border:1.5px solid #0f1011;color:#0f1011">${puedeCompartir ? "Abrir PDF" : "Abrir / guardar PDF"}</a>
        <button type="button" data-a="cerrar" style="${bs}border:0;background:none;color:#55575a">Cerrar</button>
      </div>`;
    const cerrar = () => { h.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
    h.addEventListener("click", async (e) => {
      const a = e.target.closest("[data-a]")?.dataset.a;
      if (e.target === h || a === "cerrar") return cerrar();
      if (a === "compartir") {
        try { await navigator.share({ files: [file], title: file.name.replace(/\.pdf$/, "") }); cerrar(); }
        catch (err) { if (err.name !== "AbortError") location.href = url; }
      }
    });
    document.body.appendChild(h);
  }

  window.descargarPDF = async (btn) => {
    const texto = btn && btn.textContent;
    if (esMovil() && /^[a-z0-9-]+$/.test(slug) && location.protocol.startsWith("http")) {
      if (btn) { btn.disabled = true; btn.textContent = "Generando PDF…"; }
      try {
        const r = await fetch(`/api/pdf?p=${slug}`);
        if (!r.ok) throw new Error(await r.text());
        const nombre = `${tituloPDF.replace(/[\\/:*?"<>|]+/g, " ").trim()}.pdf`;
        hojaPDF(new File([await r.blob()], nombre, { type: "application/pdf" }));
      } catch (e) {
        location.href = `/api/pdf?p=${slug}`; // respaldo: descarga directa
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = texto; }
      }
      return;
    }
    if (btn) { btn.disabled = true; btn.textContent = "Preparando PDF…"; }
    try {
      await window.prepararDeck();
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = texto; }
    }
    window.print();
  };
})();
