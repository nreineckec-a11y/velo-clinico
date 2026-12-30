// Las líneas de resultados que el lector no entiende van como imagen (solo esa línea) y nunca una con datos del paciente.
// Un examen FICTICIO se dibuja con algunas zonas borroneadas; la "IA" es interceptada. Requiere Playwright y Chromium.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {cargarMotor} from "./cargar-motor.mjs";
import {saltar, abrir, AJ_CLAUDE, esperarCasos, estados} from "./navegador.mjs";

const Anon = cargarMotor();
const LINEAS = ["LABORATORIO CLÍNICO CENTRAL", "Paciente: ROJAS MUÑOZ, CARMEN GLORIA", "RUT: 9.876.543-3", "Fecha de toma de muestra: 12/03/2025", "",
  "Hemoglobina          12,8     g/dL       (12,0 - 16,0)", "Hematocrito          38,9     %          (36 - 46)", "Creatinina           1,34     mg/dL      (0,7 - 1,3)",
  "Glucosa              112      mg/dL      (70 - 100)", "Colesterol total     214      mg/dL", "Potasio              4,8      mEq/L      (3,5 - 5,1)", "",
  "Validado por: TM Paula Fuentes Araya"];
// borrones: [línea, columna inicial, columna final]
const dibujar = ({lineas, borrones}) => {
  const c = document.createElement("canvas"), g = c.getContext("2d"), alto = 40, x0 = 110, y0 = 130; c.width = 1500; c.height = 1500;
  g.fillStyle = "#fff"; g.fillRect(0, 0, 1500, 1500); g.fillStyle = "#1c1c1c"; g.font = "24px 'DejaVu Sans Mono', monospace"; g.textBaseline = "top";
  lineas.forEach((l, i) => g.fillText(l, x0, y0 + i * alto));
  const a = g.measureText("0").width;
  for (const [l, i, j] of borrones){
    const x = x0 + i * a - 4, y = y0 + l * alto - 5, w = (j - i) * a + 8, h = 34, t = document.createElement("canvas"); t.width = w; t.height = h;
    t.getContext("2d").drawImage(c, x, y, w, h, 0, 0, w, h); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = "#fff"; g.fillRect(x, y, w, h);
    g.filter = "blur(3.4px)"; g.drawImage(t, x, y); g.filter = "none"; g.restore();
  }
  return c.toDataURL("image/png");
};
async function correr(ajustes, borrones, responder){
  const pg = await abrir(ajustes, responder);
  const url = await pg.evaluate(dibujar, {lineas: LINEAS, borrones});
  await pg.setInputFiles("#adjuntoAuto", [{name: "examen.png", mimeType: "image/png", buffer: Buffer.from(url.split(",")[1], "base64")}]);
  await esperarCasos(pg, 1);
  // (la foto con borrones puede pedir confirmación por nitidez)
  return pg;
}
const partes = pg => { const c = pg.envios[0].cuerpo.messages[0].content; return typeof c === "string" ? {texto: c, imgs: []} : {texto: c.find(p => p.type === "text").text, imgs: c.filter(p => p.type === "image")}; };
const casoDe = t => t.slice(t.indexOf("=== TEXTO DEL MÉDICO ==="));
const leer = async (pg, img) => { const ws = await pg.evaluate(async d => window.__velo.leer(new Blob([Uint8Array.from(atob(d), x => x.charCodeAt(0))], {type: "image/jpeg"}), "6"), img.source.data); return ws.map(w => w.texto).join(" "); };
const CON = Object.assign({}, AJ_CLAUDE, {nitidez: "no", recortes: true});

test("un resultado ilegible va como imagen: solo esa línea, con su marcador en el texto", {skip: saltar}, async () => {
  const pg = await correr(CON, [[7, 21, 25]]);
  assert.deepEqual(await estados(pg), ["Listo"]);
  const {texto, imgs} = partes(pg), caso = casoDe(texto);
  if (process.env.VELO_RECORTE && imgs[0]) fs.writeFileSync(process.env.VELO_RECORTE, Buffer.from(imgs[0].source.data, "base64"));
  assert.equal(imgs.length, 1, caso);
  assert.match(caso, /Creatinina.*\[RECORTE_1\]/, caso);
  assert.ok(!/RECORTE_2/.test(caso), caso);
  assert.match(texto, /RECORTES: donde el lector/);
  assert.ok(!/No se adjuntan imágenes/.test(texto));
  const visto = await leer(pg, imgs[0]);
  assert.match(visto, /Creatinina/);
  assert.ok(!/Hematocrito|Glucosa|ROJAS|CARMEN|Paula/i.test(visto), visto);
  assert.match(await pg.textContent("#casos"), /Líneas mandadas como imagen/);
  // Lo guardado en el dispositivo va cifrado, también los recortes
  const crudo = (await pg.evaluate(async () => (await window.__velo.crudos()).map(c => ({n: c.recortes.length, claves: Object.keys(c.recortes[0]).sort()}))))[0];
  assert.deepEqual(crudo, {n: 1, claves: ["datos", "iv"]});
  assert.deepEqual(pg.errores, []);
  await pg.context().close();
});

test("una línea ilegible con datos del paciente o del personal nunca va como imagen", {skip: saltar}, async () => {
  // Se borronean el nombre, el RUT y quien valida, además de un resultado
  const pg = await correr(CON, [[1, 10, 36], [2, 5, 16], [12, 14, 36], [8, 21, 24]]);
  const {texto, imgs} = partes(pg), caso = casoDe(texto);
  assert.ok(imgs.length <= 1, String(imgs.length));
  for (const l of caso.split("\n")) if (/RECORTE_/.test(l)) assert.match(l, /Glucosa/, caso);
  if (imgs.length){ const v = await leer(pg, imgs[0]); assert.ok(!/ROJAS|CARMEN|GLORIA|Paciente|RUT|Validado|Paula|Fuentes|9\.876/i.test(v), v); }
  await pg.context().close();
});

test("todo legible, u opción apagada: no va ninguna imagen", {skip: saltar}, async () => {
  let pg = await correr(CON, []);
  assert.equal(partes(pg).imgs.length, 0, casoDe(partes(pg).texto)); assert.ok(!/RECORTE/.test(partes(pg).texto)); await pg.context().close();
  pg = await correr(Object.assign({}, CON, {recortes: false}), [[7, 21, 25]]);
  assert.equal(partes(pg).imgs.length, 0); assert.ok(!/RECORTE/.test(partes(pg).texto));
  await pg.context().close();
});

// --- motor
const pal = (texto, x0, y0, conf = 92) => ({texto, conf, caja: {x0, y0, x1: x0 + texto.length * 13, y1: y0 + 22}, linea: y0});
const fila = (y, ...ps) => ps.map(([t, x, c]) => pal(t, x, y, c));
const dudosas = ws => Anon.filasDudosas(ws, ws, [], null, 1200, 1000);
test("motor: qué líneas se ofrecen como recorte y cuáles se retienen", () => {
  const n = ws => { const r = dudosas(ws); return [r.filas.length, r.retenidas]; };
  assert.deepEqual(n(fila(100, ["Creatinina", 40], ["1,3A", 300, 30], ["mg/dL", 420])), [1, 0]);
  assert.deepEqual(n(fila(100, ["Creatinina", 40], ["1,34", 300], ["mg/dL", 420])), [0, 0]);
  // Rótulos y datos de identificación: nunca
  assert.deepEqual(n(fila(100, ["Paciente", 40], ["R0jas", 300, 30], ["Hb", 420], ["12", 480])), [0, 1]);
  assert.deepEqual(n(fila(100, ["Glucosa", 40], ["11Z", 300, 30], ["Validado", 420], ["por", 540])), [0, 1]);
  // Una línea sin nada que la reconozca como clínica: no se sabe qué es
  assert.deepEqual(n(fila(100, ["Xiqm", 40, 30], ["98A7", 300, 30])), [0, 1]);
  // Una cifra dudosa dentro de una frase tampoco: el borde del recorte puede mostrar parte de un nombre
  assert.deepEqual(n(fila(100, ["se", 40], ["indica", 80], ["tomar", 180], ["durante", 260], ["1Q", 370, 30], ["horas", 420], ["y", 500], ["luego", 530])), [0, 1]);
  // Una frase con resultados y una palabra ilegible: podría ser un nombre
  assert.deepEqual(n(fila(100, ["Xrtqa", 40, 30], ["evoluciona", 120], ["bien", 260], ["con", 320], ["Creatinina", 370], ["de", 510], ["1,3A", 545, 30], ["mg/dL", 610], ["al", 690], ["alta", 725])), [0, 1]);
  // Palabras a distinta altura (el valor podría ser de otro examen): no se manda
  assert.deepEqual(n([pal("Triglicéridos", 40, 100), Object.assign(pal("2S", 300, 112, 30), {linea: 100}), Object.assign(pal("U/L", 360, 112), {linea: 100})]), [0, 1]);
});
test("motor: la segunda lectura descarta un recorte con un nombre del caso o un rótulo", () => {
  const ents = [{tipo: "NOMBRE", token: "munoz", num: false}];
  assert.equal(Anon.recorteSeguro(fila(10, ["Creatinina", 10], ["1,34", 200], ["mg/dL", 300]), ents), true);
  assert.equal(Anon.recorteSeguro(fila(10, ["Creatinina", 10], ["Muñoz", 200]), ents), false);
  assert.equal(Anon.recorteSeguro(fila(10, ["RUT", 10], ["9.876.543-3", 200]), []), false);
});
test("motor: lo que asoma de la línea vecina queda en blanco en el recorte", () => {
  const W = 200, g = new Uint8Array(W * 100).fill(0), f = {caja: {x0: 20, y0: 40, x1: 180, y1: 60}, corte: {x0: 10, y0: 30, x1: 190, y1: 70}};
  const r = Anon.recorteDeFila(f, [{caja: {x0: 20, y0: 20, x1: 180, y1: 36}}], g, W);
  assert.equal(r.g[2 * r.w + 50], 255); assert.equal(r.g[20 * r.w + 50], 0);
});
