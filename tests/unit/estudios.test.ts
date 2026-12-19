import { describe, expect, it } from "vitest";
import { getCv } from "@/lib/content";
import { cvSchema } from "@/lib/schemas";

/**
 * Un estudio «en curso» (la Maestría de la Universidad Ean): decisión del
 * dueño, 2026-12-20 — se dice que está en curso y NADA más: ni cuándo empezó
 * ni cuándo termina. Sin fecha no hay cambio de estado que vigilar (regla 23
 * no aplica): al graduarse, el dueño lo pasa a «terminado» con su año.
 */
const enCurso = (locale: "es" | "en") =>
  getCv(locale).estudios.filter((e) => e.estado === "en curso");

// Un año suelto en cualquier campo mostrado del estudio.
const ANIO = /\b(?:19|20)\d{2}\b/;

describe("estudios en curso", () => {
  it("hay al menos uno y los mismos en los dos idiomas", () => {
    expect(enCurso("es").length).toBeGreaterThan(0);
    expect(enCurso("en")).toHaveLength(enCurso("es").length);
  });

  it("no muestra fecha alguna: ni de inicio ni de fin, en ningún campo", () => {
    for (const locale of ["es", "en"] as const)
      for (const e of enCurso(locale)) {
        expect(e.periodo, `${locale}: ${e.titulo}`).toBe("");
        for (const campo of [e.titulo, e.institucion, e.nota])
          expect(campo, `${locale}: ${e.titulo}`).not.toMatch(ANIO);
        expect(e.nota, `${locale}: ${e.titulo}`).not.toMatch(
          /\b(desde|inicio|since|started?|expected graduation|grado estimado)\b/i,
        );
      }
  });

  it("el esquema rechaza un estudio «en curso» con periodo", () => {
    const base = getCv("es");
    const roto = {
      ...base,
      estudios: [{ ...enCurso("es")[0], periodo: "2027 — 2028" }],
    };
    expect(cvSchema.safeParse(roto).success).toBe(false);
  });

  it("un estudio terminado conserva su periodo", () => {
    const terminados = getCv("es").estudios.filter(
      (e) => e.estado === "terminado",
    );
    expect(terminados.length).toBeGreaterThan(0);
    for (const e of terminados) expect(e.periodo).toMatch(ANIO);
  });
});
