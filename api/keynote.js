/* ==========================================================================
   GET /api/keynote?p=<slug>
   Descarga la propuesta para Keynote (.pptx, que Keynote abre directo):
   las mismas láminas del PDF (16:9), con los textos editables.
   Cada lámina = imagen de fondo sin texto + tablas nativas + cajas de texto encima (core/keynote.js).
   ========================================================================== */
const K = require("../core/keynote.js");
const RESERVADOS = new Set(["index", "nueva", "_plantilla", "api", "core", "assets", "readme"]);
// Vercel corta respuestas de más de 4.5 MB: las imágenes se comprimen hasta que el archivo quede debajo de ~4.2 MB
const LIMITE_ARCHIVO = 4.2 * 1024 * 1024;

module.exports = async (req, res) => {
  const slug = String((req.query && req.query.p) || "");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 80 || RESERVADOS.has(slug))
    return res.status(400).send("Propuesta inválida.");

  let browser;
  try {
    const chromium = (await import("@sparticuz/chromium")).default;
    const puppeteer = (await import("puppeteer-core")).default;
    const PptxGenJS = require("pptxgenjs");
    const JSZip = require("jszip");
    chromium.setGraphicsMode = false;
    browser = await puppeteer.launch({
      args: await puppeteer.defaultArgs({ args: chromium.args, headless: "shell" }),
      // 1280 × 720 a 1.5× → láminas de 1920 × 1080
      defaultViewport: { width: 1280, height: 720, deviceScaleFactor: 1.5 },
      executablePath: await chromium.executablePath(),
      headless: "shell"
    });
    const page = await browser.newPage();
    const host = req.headers["x-forwarded-host"] || req.headers.host;
    const r = await page.goto(`https://${host}/${slug}`, { waitUntil: "networkidle0", timeout: 30000 });
    if (!r || r.status() !== 200) return res.status(404).send("No encontré esa propuesta.");

    // Mide el texto a lo ancho de Futura (la fuente que usa Keynote) y arma el deck (igual que para el PDF)
    await page.evaluate(K.medirComoFutura);
    const titulo = await page.evaluate(async () => {
      if (typeof window.prepararDeck !== "function") throw new Error("La página no tiene deck.");
      await window.prepararDeck();
      return `Propuesta ${window.PROPUESTA.proyecto} – ${window.PROPUESTA.cliente}`;
    });
    await page.addStyleTag({ content: "html,body{margin:0!important;padding:0!important;background:#fff!important}body>:not(#deck){display:none!important}#deck{display:block!important}" });

    // Textos de cada lámina (y los oculta para la imagen de fondo)
    const laminas = await page.evaluate(K.extraer);
    await page.addStyleTag({ content: K.CSS_SIN_TEXTO });

    const els = await page.$$("#deck > .d-slide");
    if (els.length !== laminas.length) throw new Error("No coinciden las láminas.");
    const foto = (el, q) => el.screenshot({ type: "jpeg", quality: q });
    const imgs = [];
    for (const el of els) imgs.push(Buffer.from(await foto(el, 82)));
    const armar = async () => {
      laminas.forEach((L, i) => { L.img = "image/jpeg;base64," + imgs[i].toString("base64"); });
      return K.escribir(K.armar(PptxGenJS, laminas, { titulo }), JSZip, "nodebuffer");
    };
    // Si pesa demasiado, vuelve a tomar las imágenes pesadas con más compresión hasta que el archivo quepa
    let archivo = await armar();
    for (let q = 68; q >= 40 && archivo.length > LIMITE_ARCHIVO; q -= 14) {
      for (let i = 0; i < els.length; i++) if (imgs[i].length > 80000) imgs[i] = Buffer.from(await foto(els[i], q));
      archivo = await armar();
    }
    if (archivo.length > 4.6 * 1024 * 1024) throw new Error("la propuesta tiene demasiadas láminas con fotos para un solo archivo.");

    const nombre = `${titulo.replace(/[\\/:*?"<>|]+/g, " ").trim()}.pptx`;
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    res.setHeader("Content-Disposition", `attachment; filename="propuesta-${slug}.pptx"; filename*=UTF-8''${encodeURIComponent(nombre)}`);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(archivo);
  } catch (err) {
    return res.status(500).send("No se pudo generar el archivo de Keynote: " + err.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
};
