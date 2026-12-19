import type { Cv } from "@/lib/schemas";

type Estudio = Cv["estudios"][number];

/**
 * Un estudio «en curso» envejece solo: pasada su fecha de grado estimado, el
 * chip «En curso» dejaría de ser verdad (regla 23: todo dato con fecha de
 * cambio de estado trae su gate). La fecha de consulta es una perilla que se
 * inyecta, jamás el reloj, para que el resultado no cambie de un día a otro
 * en la CI. Devuelve los estudios que ya debieron cambiar de estado.
 */
export function estudiosVencidos(
  estudios: readonly Estudio[],
  consulta: string,
): Estudio[] {
  return estudios.filter(
    (e) =>
      e.estado === "en curso" &&
      e.finEstimado !== undefined &&
      e.finEstimado < consulta,
  );
}
