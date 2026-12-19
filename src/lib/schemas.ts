import { z } from "zod";
import { aniosCumplidos, DESDE_RE, esFuturo } from "../../scripts/anios.mjs";
import {
  contarPiezas,
  FRENTES_CONTABLES,
} from "../../scripts/contar-piezas.mjs";
import { MOTIVOS } from "./contacto-constantes";

/**
 * Iconos monolínea (Lucide, trazo 1.5, sin color) que un estudio o una
 * certificación puede declarar en el YAML (revisión post-S8). Un nombre que no
 * esté aquí rompe el build: el icono es dato, no adivinanza por palabra clave.
 */
export const ICONOS_FORMACION = [
  "universidad",
  "idiomas",
  "curso",
  "insignia",
  "datos",
  "codigo",
] as const;
export type IconoFormacion = (typeof ICONOS_FORMACION)[number];
/** Nombre de archivo bajo `public/logos/`: sin rutas, sin mayúsculas, svg o png. */
export const ARCHIVO_LOGO = /^[a-z0-9-]+\.(svg|png)$/;
/** Altura por defecto y cotas (px) de un logo de institución en las tarjetas. */
export const LOGO_ALTO = 20;
export const LOGO_ALTO_MIN = 12;
export const LOGO_ALTO_MAX = 48;

/**
 * Contratos del contenido versionado (data/*.yaml). El build FALLA si el
 * contenido no cumple estos schemas (fail-safe del patrón "contenido = datos
 * versionados"). Las claves están en español porque son la interfaz de
 * edición del dueño del contenido (ver docs/MANUAL-DE-USO.md).
 */

/**
 * Una cifra de la banda de un caso de estudio. Misma forma que un logro de la
 * HOME (prefijo · valor · sufijo · etiqueta) para que las pinte el mismo
 * `Counter`, pero sin `desde`: un caso de estudio cuenta un periodo cerrado.
 */
const cifraSchema = z.object({
  valor: z.number(),
  prefijo: z.string().default(""),
  sufijo: z.string().default(""),
  decimales: z.number().int().min(0).max(2).default(0),
  etiqueta: z.string().min(1),
});

export const cvSchema = z.object({
  identidad: z.object({
    nombre: z.string().min(1),
    // Nombre legal para footer/JSON-LD (Person.name); `nombre` es la marca pública
    nombreCompleto: z.string().min(1).optional(),
    eyebrow: z.string().min(1),
    titular: z.string().min(1),
    resumen: z.string().min(1),
    // Perfil largo (content pack §3) — aún sin sección propia en la HOME;
    // entra con la iteración de contenido del S2 (detalle/chat)
    perfil: z.string().default(""),
    ubicacion: z.string().min(1),
    email: z.string().email(),
    // Solo la parte LOCAL del correo del dominio («hola»): el dominio lo pone
    // el build desde la URL del sitio, porque la regla 16 lo prohíbe en el
    // repo (scripts/correos.mjs). Sin arroba: si alguien pega la dirección
    // entera, el build se detiene antes de que el dominio entre al repo.
    emailDelDominio: z
      .string()
      .regex(/^[a-z0-9._-]+$/, "solo la parte antes de la arroba, sin dominio")
      .optional(),
    enlaces: z
      .array(
        z.object({
          etiqueta: z.string().min(1),
          url: z.string().url(),
        }),
      )
      .default([]),
  }),
  trayectoria: z
    .array(
      z.object({
        // El periodo REAL: el que leen el PDF, /cv, el chat y los casos.
        periodo: z.string().min(1),
        // Solo la línea de tiempo de la HOME, cuando su año de transición no
        // puede ser el real (decisión estética del dueño, revisión post-S8):
        // Vesting fue 2023–2025, pero en la línea dice «2024» para no repetir
        // el 2023 de Pichincha. Todo lo demás lee `periodo`.
        periodoEnLaHome: z.string().min(1).optional(),
        rol: z.string().min(1),
        organizacion: z.string().min(1),
        descripcion: z.string().min(1),
        // El "grueso" del rol (capa 2): logros completos con métricas,
        // expandibles en el timeline y presentes en el PDF ATS
        bullets: z.array(z.string().min(1)).default([]),
        actual: z.boolean().default(false),
        // QUÉ ES ESTE HITO (2026-10-04, revisión LinkedIn definitivo): un
        // `empleo` en una organización, o el puesto de `proyectos-propios` que
        // el dueño trabaja por su cuenta en paralelo a sus empleos. Un puesto
        // propio NO cuenta como empleo: no exige caso de estudio, no entra en
        // la regla de años de transición de la línea de tiempo y el PDF ATS lo
        // pinta en su propia sección, para que nadie lo lea como empleador.
        tipo: z.enum(["empleo", "proyectos-propios"]).default("empleo"),
        // El case study de ESTA experiencia, si lo tiene: el slug de un
        // proyecto con `casestudy`. Desde que la sección Proyectos dejó la
        // HOME (revisión post-S7), la puerta a cada case study es su hito.
        proyecto: z
          .string()
          .regex(/^[a-z0-9-]+$/, "proyecto must be a kebab-case slug")
          .optional(),
      }),
    )
    .min(1),
  // Estudios (revisión post-S7): sección propia. Antes vivían disfrazados de
  // hito «Formación» dentro de la trayectoria, y el PDF los separaba por el
  // texto del periodo — un dato que dependía de una palabra. Ahora son datos.
  estudios: z
    .array(
      z
        .object({
          titulo: z.string().min(1),
          institucion: z.string().min(1),
          // Vacío hasta que el dueño ponga los años: no se inventa una fecha.
          periodo: z.string().default(""),
          nota: z.string().default(""),
          // Revisión post-S8: icono monolínea de la institución, como dato.
          icono: z.enum(ICONOS_FORMACION).default("universidad"),
          // Logo de la institución en `public/logos/` (post-S8). Si está, va en
          // vez del icono; el test de contenido exige que el archivo exista.
          logo: z.string().regex(ARCHIVO_LOGO).optional(),
          // Altura del logo en px (post-S8, a pedido del dueño): un escudo cuadrado
          // pesa menos que un logotipo ancho a la misma altura, así que la altura
          // es dato. Acotada para que ningún logo sea cartel.
          logoAlto: z
            .number()
            .int()
            .min(LOGO_ALTO_MIN)
            .max(LOGO_ALTO_MAX)
            .default(LOGO_ALTO),
          // El estado de un estudio (2026-12-19), como el de una certificación:
          // «en curso» se pinta con chip y NO lleva fecha de inicio (decisión del
          // dueño): solo el grado estimado, en `periodo`, y su fecha ISO en
          // `finEstimado`, que es la que vigila `estudioVencido`.
          estado: z.enum(["terminado", "en curso"]).default("terminado"),
          finEstimado: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/, "finEstimado must be an ISO date")
            .optional(),
        })
        .refine((e) => e.estado === "terminado" || !!e.finEstimado, {
          message:
            "un estudio «en curso» declara `finEstimado` (el grado estimado)",
          path: ["finEstimado"],
        }),
    )
    .default([]),
  logros: z
    .array(
      z
        .object({
          // Corrección de contenido 2026-09-12: un logro puede declarar `desde`
          // ("YYYY-MM") y su `valor` se CALCULA en build como años cumplidos —
          // el número deja de envejecer solo. S29: o `contar` (un frente del
          // Portafolio), y su `valor` es cuántas piezas tiene publicadas
          // (`scripts/contar-piezas.mjs`, la misma cuenta que la puerta de la
          // home). Sin ninguno de los dos, `valor` es obligatorio; con dos, el
          // build falla: un total escrito a mano caducaría en días.
          valor: z.number().optional(),
          desde: z.string().regex(DESDE_RE, "desde must be YYYY-MM").optional(),
          contar: z.enum(FRENTES_CONTABLES).optional(),
          prefijo: z.string().default(""),
          sufijo: z.string().default(""),
          decimales: z.number().int().min(0).max(2).default(0),
          etiqueta: z.string().min(1),
          descripcion: z.string().min(1),
        })
        .transform((l, ctx) => {
          const fuentes = [l.valor, l.desde, l.contar].filter(
            (x) => x !== undefined,
          );
          if (fuentes.length > 1) {
            ctx.addIssue({
              code: "custom",
              path: ["valor"],
              message:
                "un logro lleva UNA sola fuente de su cifra: `valor`, `desde` o `contar`",
            });
            return z.NEVER;
          }
          if (l.contar !== undefined) {
            return { ...l, valor: contarPiezas(l.contar) };
          }
          if (l.desde !== undefined) {
            if (esFuturo(l.desde)) {
              ctx.addIssue({
                code: "custom",
                path: ["desde"],
                message: `desde ${l.desde} está en el futuro: un logro no se cuenta antes de empezar`,
              });
              return z.NEVER;
            }
            return { ...l, valor: aniosCumplidos(l.desde) };
          }
          if (l.valor === undefined) {
            ctx.addIssue({
              code: "custom",
              path: ["valor"],
              message:
                "un logro lleva `valor`, o `desde` o `contar` para calcularlo",
            });
            return z.NEVER;
          }
          return { ...l, valor: l.valor };
        }),
    )
    .min(1),
  proyectos: z
    .array(
      z.object({
        // Slug de URL del case study — idéntico en ES y EN para el hreflang
        slug: z
          .string()
          .min(1)
          .regex(/^[a-z0-9-]+$/, "slug must be a kebab-case slug"),
        nombre: z.string().min(1),
        resumen: z.string().min(1),
        stack: z.array(z.string().min(1)).default([]),
        destacado: z.boolean().default(false),
        // Narrativa del case study (ADR-009): con esto presente, el proyecto
        // gana página propia en /{locale}/proyectos/<slug> — cero código.
        //
        // Revisión 2026-09-24 (ADR-009, enmienda): la forma pasó de cuatro
        // listas cortas a una pieza editorial completa, y el esquema la EXIGE.
        // El dueño encontró el caso de Vesting «súper simple» después de 148 mil
        // palabras de corpus a fondo: la prosa existía y la página no la
        // mostraba. Un caso sin titular, sin cifras, sin capítulos o sin lección
        // ya no compila — el mismo invariante que impide un hito sin contenido.
        casestudy: z
          .object({
            // La tesis del caso en una frase: va bajo el título, en grande.
            titular: z.string().min(1),
            contexto: z.string().min(1),
            reto: z.string().min(1),
            // La banda de cifras: 3 o 4, cada una sacada de su documento a fondo
            // (lo vigila tests/unit/casos-de-estudio.test.ts).
            cifras: z.array(cifraSchema).min(3).max(4),
            // «Cómo lo hice»: capítulos numerados con título y un párrafo corto.
            // Reemplaza a `acciones`, que eran frases sueltas sin el porqué.
            capitulos: z
              .array(
                z.object({
                  titulo: z.string().min(1),
                  texto: z.string().min(1),
                }),
              )
              .min(3)
              .max(6),
            impacto: z.array(z.string().min(1)).min(1),
            // «Lo que me llevo»: una frase del propio corpus, en cita editorial.
            leccion: z.string().min(1),
          })
          .optional(),
      }),
    )
    .min(1),
  // Contenido versionado sin sección propia todavía (content pack §6–§7):
  // se valida desde ya para que el S2 solo tenga que renderizarlo.
  certificaciones: z
    .array(
      z
        .object({
          nombre: z.string().min(1),
          // Revisión post-S8 (2026-09-12): el tercer estado de una credencial.
          // «en curso» se lista con chip y sin fecha; el gate de contenido
          // exige que cada mención de su código lleve «en curso» al lado.
          estado: z.enum(["obtenida", "en curso"]).default("obtenida"),
          fecha: z.string().default(""),
          nota: z.string().default(""),
          // Link Credly/Microsoft Learn — [AJUSTAR-LUEGO] del pack: vacío hasta
          // que el dueño entregue los links de verificación
          verificacion: z.string().default(""),
          icono: z.enum(ICONOS_FORMACION).default("insignia"),
          logo: z.string().regex(ARCHIVO_LOGO).optional(),
          logoAlto: z
            .number()
            .int()
            .min(LOGO_ALTO_MIN)
            .max(LOGO_ALTO_MAX)
            .default(LOGO_ALTO),
        })
        .refine((c) => c.estado === "en curso" || c.fecha.trim().length > 0, {
          message:
            "una certificación obtenida lleva fecha; solo «en curso» puede ir sin ella",
          path: ["fecha"],
        }),
    )
    .default([]),
  skills: z
    .array(
      z.object({
        // El ancla de la tarjeta en la HOME (`#skills-<id>`), igual en los dos
        // idiomas: una cita del chat aterriza en la tarjeta, no en la sección.
        id: z
          .string()
          .regex(/^[a-z0-9-]+$/, "id en minúsculas, cifras y guiones"),
        grupo: z.string().min(1),
        items: z.array(z.string().min(1)).min(1),
      }),
    )
    .default([]),
});

export type Cv = z.infer<typeof cvSchema>;

// Estados honestos del showcase (content pack §9): en producción = URL viva +
// repo público · en construcción = repo con commits reales · en exploración =
// objetivo declarado sin fechas prometidas.
export const appEstados = [
  "en-produccion",
  "en-construccion",
  "en-exploracion",
] as const;

const localizedText = z.object({
  es: z.string().min(1),
  en: z.string().min(1),
});

// Slug kebab-case reutilizable (id de app y de feature del roadmap). El mismo
// alfabeto que valida la BD de votación (RPC emitir_voto) — coherencia borde↔BD.
const slug = z
  .string()
  .min(1)
  .max(60)
  .regex(/^[a-z0-9-]+$/, "must be a kebab-case slug");

// Feature del roadmap votable (S4). El par (app.id, feature.id) es la clave del
// voto; por eso `id` es un slug estable — cambiarlo reinicia su conteo.
export const roadmapFeatureSchema = z
  .object({
    id: slug,
    titulo: localizedText,
    descripcion: localizedText,
  })
  .strict();

export const appsSchema = z
  .object({
    apps: z
      .array(
        z
          .object({
            id: slug,
            estado: z.enum(appEstados),
            nombre: localizedText,
            descripcion: localizedText,
            // Evidencia pública de la card (repo, demo): etiqueta universal (p. ej. "GitHub")
            enlaces: z
              .array(
                z
                  .object({
                    etiqueta: z.string().min(1),
                    url: z.string().url(),
                  })
                  .strict(),
              )
              .default([]),
            // El bloque `brochure` (S4) se retiró en el S28: el brochure de cada app sale
            // de su export y el de la casa de `content/vitrina/casa/`. El esquema es
            // estricto: un YAML que aún lo traiga rompe el build nombrándolo.
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

export type Apps = z.infer<typeof appsSchema>;
export type AppCard = Apps["apps"][number];
export type RoadmapFeature = z.infer<typeof roadmapFeatureSchema>;

// Los frentes de la vitrina (post-S5, ADR-015): apps · agentes · investigaciones
// · tableros. `id` es la ruta /portafolio/<id>. Un frente «abierta» necesita
// PIEZAS REALES que enseñar: marcarlo abierto sin ellas publicaría una página
// que promete y no cumple, así que el build FALLA.
//
// S7: esa regla deja de decir «solo apps» y pasa a MEDIRSE por frente contra
// `content/<frente>/`. Por eso no vive en el esquema —que valida FORMA, y la
// forma no sabe qué hay en disco— sino en `parseVitrina`, que recibe la lista
// de frentes con piezas. Un frente nuevo abre solo, el día que le llegue su
// primera ficha; y ninguno puede abrir a mano.
export const categoriaEstados = ["abierta", "en-preparacion"] as const;

const categoriaVitrina = z
  .object({
    id: slug,
    estado: z.enum(categoriaEstados),
    nombre: localizedText,
    // Lo que se lee en su caja del portal: una frase.
    intro: localizedText,
    // El párrafo de su página.
    detalle: localizedText,
    // Solo las apps tienen lista de espera (decisión del dueño, 2026-09-13):
    // son el único frente con vocación comercial. Los agentes, las
    // investigaciones y los tableros se muestran para enseñar capacidades y
    // no se entregan, así que nadie tiene por qué pedir acceso. Con `true`, el
    // cierre de la página del frente enlaza a la lista de espera de las apps.
    listaDeEspera: z.boolean().default(false),
    // Lo que dice la página de un frente `en-preparacion` en lugar del texto genérico
    // de «este frente empieza» (2026-10-24): una pausa —las fichas se están rehaciendo
    // y vuelven— no es un frente que empieza. Opcional y por frente, en el YAML: el
    // código no sabe de investigaciones.
    enPreparacion: z
      .object({ titulo: localizedText, linea: localizedText })
      .strict()
      .optional(),
  })
  .strict();

export const vitrinaSchema = z
  .object({
    categorias: z
      .array(categoriaVitrina)
      .min(1)
      .superRefine((cs, ctx) => {
        const ids = cs.map((c) => c.id);
        for (const [i, id] of ids.entries()) {
          if (ids.indexOf(id) !== i)
            ctx.addIssue({
              code: "custom",
              path: [i, "id"],
              message: `frente repetido: «${id}»`,
            });
        }
        if (!ids.includes("apps"))
          ctx.addIssue({
            code: "custom",
            message:
              "falta el frente «apps»: sus piezas salen de content/vitrina/ y es el que ancla el portal",
          });
      }),
  })
  .strict();

export type Vitrina = z.infer<typeof vitrinaSchema>;
export type CategoriaVitrina = Vitrina["categorias"][number];

// Las constantes que también usa el navegador viven sin Zod en
// `contacto-constantes.ts`; se re-exportan para que haya una sola lista.
export {
  APP_OTRA,
  ETIQUETA_APP_OTRA,
  ETIQUETAS_MOTIVO,
  MOTIVOS,
  type Motivo,
} from "./contacto-constantes";

/**
 * Mensaje desde la hoja de vida (los dos formularios + el endpoint). `website`
 * es el honeypot. `motivo` (formulario general) solo admite la lista de arriba;
 * `app` (lista de espera de la vitrina) es un slug de `content/vitrina/` o
 * `APP_OTRA`, y lo comprueba el endpoint contra el manifiesto real —el schema
 * valida forma, y la forma no sabe qué apps hay en disco—. Un valor fuera de
 * las listas es un cliente que no es el formulario.
 */
export const solicitudSchema = z.object({
  nombre: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  motivo: z.enum(MOTIVOS).or(z.literal("")).default(""),
  app: z.string().trim().max(60).default(""),
  mensaje: z.string().trim().max(1000).default(""),
  website: z.literal("").default(""),
});

export type Solicitud = z.infer<typeof solicitudSchema>;

/** Parse con error legible — pensado para romper el build con diagnóstico claro. */
function parseOrThrow<T>(
  schema: z.ZodType<T>,
  data: unknown,
  source: string,
): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    throw new Error(`Contenido inválido en ${source}:\n${issues}`);
  }
  return result.data;
}

export function parseCv(data: unknown, source: string): Cv {
  const cv = parseOrThrow(cvSchema, data, source);
  // Un hito que apunta a un proyecto sin case study enlazaría a un 404.
  const conDetalle = new Set(
    cv.proyectos.filter((p) => p.casestudy).map((p) => p.slug),
  );
  const rotos = cv.trayectoria
    .filter((t) => t.proyecto && !conDetalle.has(t.proyecto))
    .map((t) => `${t.organizacion} → proyecto «${t.proyecto}»`);
  if (rotos.length > 0) {
    throw new Error(
      `Contenido inválido en ${source}: cada «proyecto:» de la trayectoria debe ser el slug de un proyecto CON casestudy. Rotos: ${rotos.join("; ")}`,
    );
  }
  return cv;
}

export function parseApps(data: unknown, source: string): Apps {
  return parseOrThrow(appsSchema, data, source);
}

/**
 * `frentesConPiezas` es lo que hay MEDIDO en el repo (ver
 * `lib/vitrina/piezas.ts` y `categorias.ts`). Es un parámetro y no un valor por
 * defecto a propósito: quien llame tiene que haber ido a mirar. Un default
 * silencioso sería justo la puerta que esta regla vino a cerrar.
 */
export function parseVitrina(
  data: unknown,
  source: string,
  frentesConPiezas: readonly string[],
): Vitrina {
  const vitrina = parseOrThrow(vitrinaSchema, data, source);
  const huerfanos = vitrina.categorias.filter(
    (c) => c.estado === "abierta" && !frentesConPiezas.includes(c.id),
  );
  if (huerfanos.length > 0) {
    throw new Error(
      `Contenido inválido en ${source}:\n` +
        huerfanos
          .map(
            (c) =>
              `  - ${c.id}: está marcada «abierta» y no tiene ni una pieza publicada. ` +
              `Un frente abierto sin piezas promete lo que no enseña — se abre el día que llegue su primera ficha, no antes.`,
          )
          .join("\n") +
        `\n  Frentes con piezas hoy: ${frentesConPiezas.length ? frentesConPiezas.join(", ") : "(ninguno)"}.`,
    );
  }
  return vitrina;
}
