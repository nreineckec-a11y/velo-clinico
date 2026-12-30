// Los formatos de cada institución (formatos.mjs, documentos FICTICIOS): qué se oculta, qué queda y qué se reconoce.
import test from "node:test";
import assert from "node:assert/strict";
import {cargarMotor} from "./cargar-motor.mjs";
import {FORMATOS, deteriorar} from "./formatos.mjs";
const Anon = cargarMotor(), pl = Anon.plegar, HOY = "2025-12-29";
const RX = /[\p{L}\p{N}]+(?:[.\-\/][\p{L}\p{N}]+)*/gu, junto = t => pl(t).replace(/\s+/g, " ");
// Títulos, cargos y unidades que van junto a un dato, pero no son un dato
const NEUTRO = new Set("dr dra tm qf med region metropolitana la reina nunoa pasaje dias meses mes es dia y".split(" "));
const proteger = (t, escrito) => Anon.protegerAuto(t, {escrito, hoy: HOY}).cons.salida;
function fugas(d, salida){
  const toks = new Set(pl(salida).match(RX) || []), out = new Set();
  for (const s of d.secretos) for (const w of pl(s).match(RX) || []) if (w.length >= 3 && !NEUTRO.has(w) && toks.has(w)) out.add(w);
  return [...out];
}

for (const d of FORMATOS) test("formato " + d.id + ": sin datos a la vista y con todo lo clínico", () => {
  for (const escrito of [false, true]){
    const sal = proteger(d.texto, escrito);
    assert.deepEqual(fugas(d, sal), [], sal);
    for (const s of d.secretos) if (/\d+ d[ií]as?/.test(s)) assert.ok(!junto(sal).includes(junto(s)), "edad exacta a la vista: " + s + "\n" + sal);
    for (const v of d.visibles) assert.ok(junto(sal).includes(junto(v)), "se ocultó «" + v + "» en:\n" + sal);
  }
});

test("se reconoce de qué institución es cada documento", () => {
  const f = id => (Anon.formatosDe(FORMATOS.find(d => d.id === id).texto)[0].f || {}).id;
  const esperado = {A1_diagnomed: "diagnomed", A2_integramedica: "exlab", A4_vidaintegra: "peticion", A6_metropolitano: "minsal", A7_salvador: "minsal", A8_ucchristus: "uclab", A9_clini: "clinilab",
    A10_redsalud: "redsaludlab", A11_alemana: "alemanalab", B1_redsalud_imagen: "redsaludimg", B2_sanasalud: "sanasalud", B4_clini_imagen: "cliniimg", B5_imalab: "imalab", C11_incae: "examia", C16_alemana_eeg: "alemanaeeg"};
  for (const [id, x] of Object.entries(esperado)) assert.equal(f(id), x, id);
  for (const d of FORMATOS) assert.ok(Anon.formatosDe(d.texto)[0].f, "sin reconocer: " + d.id);
  // Un texto cualquiera no es un formato
  assert.equal(Anon.formatosDe("Paciente con HTA en control, refiere cefalea. Losartán 50 mg cada 12 h.")[0].f, null);
});

test("cada página con su formato; la guía de lectura no nombra a la institución", () => {
  const t = "--- Página 1 ---\n" + FORMATOS.find(d => d.id === "A8_ucchristus").texto + "\n\n--- Página 2 ---\nUrea   g/L   0.31\n\n--- Página 3 ---\n" + FORMATOS.find(d => d.id === "A10_redsalud").texto;
  const r = Anon.resumenFormatos(t);
  assert.deepEqual([...r].map(x => x.id + ":" + [...x.paginas]), ["uclab:1,2", "redsaludlab:3"]);
  for (const f of Anon.FORMATOS) assert.ok(!f.guia || !/christus|redsalud|alemana|salvador|metropolitano|clini\b|bupa|diagnomed|vidaintegra|blanco|carabineros|cordillera/i.test(f.guia), f.id);
});

// Un lector con errores: letras cambiadas, dos puntos perdidos y columnas pegadas. No llega a cero (ahí están la segunda
// lectura y la revisión del médico), pero no puede volver a subir. Antes de los formatos era 25 %.
test("texto deteriorado: sobrevive menos del 2,5 % de las palabras que identifican", () => {
  let total = 0, quedan = 0; const peores = [];
  for (const d0 of FORMATOS) for (let k = 1; k <= 6; k++){
    const d = deteriorar(d0, k, 0.03), f = fugas(d, proteger(d.texto, false)); quedan += f.length; if (f.length) peores.push(d.id + "/" + k + ": " + f.join(" "));
    for (const s of d.secretos) total += (pl(s).match(RX) || []).filter(w => w.length >= 3 && !NEUTRO.has(w)).length;
  }
  assert.ok(quedan / total < 0.025, (100 * quedan / total).toFixed(2) + " %\n" + peores.join("\n"));
});

test("prosa clínica con mayúsculas: no se toma por nombres", () => {
  for (const t of ["Paciente Hipertensa Insulinorresistente en control. Refiere Disnea de esfuerzo.", "Cultivo de orina\nE. COLI\nSensible: Nitrofurantoína, Gentamicina\nResistente: Ampicilina",
    "Hallazgos: Hígado Esteatósico. Quiste Renal Izquierdo Bosniak II.\nImpresión: Diverticulosis Colónica\nEsteatosis Hepática Moderada", "Nombre genérico: Paracetamol Codeína\nNombre del fármaco: Enalapril Maleato",
    "INTERCONSULTA A UROLOGIA\nHiperplasia Prostática Benigna, IPSS 18", "Vive con hija y nietos. Pareja sin antecedentes."])
    for (const escrito of [true, false]) assert.equal(proteger(t, escrito), t);
});

test("recortes: ninguna línea del encabezado de un formato conocido va como imagen", () => {
  const W = 1500, H = 900, g = new Uint8Array(W * H).fill(255); let y = 40; const ws = []; let linea = 0;
  const lineas = [["Red", "de", "Salud", "UC·CHRISTUS"], ["Nombre", "ZQWX"], ["RUT-Pasaporte", "1Z"], ["Muestra", "Creatinina", "8820"], ["Sexo", "F", "Edad", "4I"], ["Todo", "resultado", "de", "examen", "debe", "ser", "interpretado"], ["Creatinina", "1,3A", "mg/dL"]];
  for (const l of lineas){ let x = 40; for (const w of l){ ws.push({texto: w, caja: {x0: x, y0: y, x1: x + w.length * 13, y1: y + 24}, conf: /^(?:8820|4I|1,3A|1Z|ZQWX)$/.test(w) ? 30 : 95, linea}); x += w.length * 13 + 14; } y += 60; linea++; }
  const r = Anon.filasDudosas(ws, ws, [], g, W, H);
  assert.equal(r.filas.length, 1, JSON.stringify(r.filas.map(f => f.caja))); assert.equal(r.filas[0].caja.y0, 40 + 60 * 6);
});
