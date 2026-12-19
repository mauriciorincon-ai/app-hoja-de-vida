import { describe, expect, it } from "vitest";
import { getCv } from "@/lib/content";
import { estudiosVencidos } from "@/lib/estudios";
import { cvSchema } from "@/lib/schemas";

/**
 * Un estudio «en curso» (la Maestría de la Universidad Ean, 2026-12-19):
 * decisión del dueño — NO se muestra cuándo empezó, solo «en curso» y el grado
 * estimado. Y como «en curso» caduca, regla 23: la fecha de consulta es una
 * perilla de este archivo, jamás el reloj.
 */
const FECHA_DE_CONSULTA = "2026-12-19";

const enCurso = (locale: "es" | "en") =>
  getCv(locale).estudios.filter((e) => e.estado === "en curso");

describe("estudios en curso", () => {
  it("hay al menos uno y el mismo en los dos idiomas, con el mismo grado estimado", () => {
    expect(enCurso("es").length).toBeGreaterThan(0);
    expect(enCurso("en").map((e) => e.finEstimado)).toEqual(
      enCurso("es").map((e) => e.finEstimado),
    );
  });

  it("muestra el grado estimado y nunca una fecha de inicio: un solo año, sin rango", () => {
    for (const locale of ["es", "en"] as const)
      for (const e of enCurso(locale)) {
        const anios = e.periodo.match(/\d{4}/g) ?? [];
        expect(anios, `${locale}: ${e.titulo}`).toHaveLength(1);
        expect(e.periodo, `${locale}: ${e.titulo}`).not.toMatch(/[—–-]/);
        expect(e.periodo, `${locale}: ${e.titulo}`).not.toMatch(
          /\b(desde|inicio|since|started?|from)\b/i,
        );
        // El año del texto es el de la fecha ISO: no se desfasan.
        expect(e.finEstimado?.slice(0, 4)).toBe(anios[0]);
      }
  });

  it("ningún estudio en curso venció a la fecha de consulta", () => {
    for (const locale of ["es", "en"] as const)
      expect(
        estudiosVencidos(getCv(locale).estudios, FECHA_DE_CONSULTA).map(
          (e) => e.titulo,
        ),
      ).toEqual([]);
  });

  it("el esquema exige `finEstimado` a un estudio «en curso»", () => {
    const base = getCv("es");
    const roto = {
      ...base,
      estudios: [{ ...base.estudios[0], finEstimado: undefined }],
    };
    expect(cvSchema.safeParse(roto).success).toBe(false);
  });
});

describe("estudiosVencidos (la matriz de envejecimiento)", () => {
  const estudios = getCv("es").estudios;
  const fin = enCurso("es")[0].finEstimado as string;

  it("el día del grado estimado todavía está en curso; el día siguiente, vencido", () => {
    expect(estudiosVencidos(estudios, fin)).toEqual([]);
    expect(estudiosVencidos(estudios, "2028-07-01")).toHaveLength(1);
  });

  it("un estudio terminado jamás vence", () => {
    const terminados = estudios.filter((e) => e.estado === "terminado");
    expect(estudiosVencidos(terminados, "2099-01-01")).toEqual([]);
  });
});
