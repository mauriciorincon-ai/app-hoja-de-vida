/**
 * Índice de conocimiento del chat (S3, ADR-010; canal «a fondo» S8, ADR-019) —
 * corre en cada build ANTES de `next build` (encadenado en package.json, patrón
 * del PDF ADR-008).
 *
 * Fuentes por locale: data/cv.{es,en}.yaml + data/apps.yaml +
 * data/a-fondo/<slug>.{es,en}.md (el corpus profundo, y el principal cuando
 * tiene documentos aprobados) + las fichas de la vitrina + las publicaciones de
 * «Métodos» (data/metodo/, un chunk por bloque).
 * Salida: public/chat-index.{es,en}.json — UN solo asset que sirve doble:
 * retrieval del RAG en el server (/api/chat) y búsqueda local del fallback
 * en el cliente (fetch lazy).
 *
 * Cada chunk lleva `ancla` (destino de la cita): sección de la HOME
 * ("#trayectoria") o página ("/proyectos/<slug>"); el cliente antepone
 * "/{locale}". Y desde 2026-09-23 lleva además `codigo` (de qué fuente salió:
 * `AF-NN` un documento a fondo, `CV` el YAML del CV, `APP` apps.yaml, `FT`
 * una ficha de la vitrina, `T1…T9` una publicación de «Métodos») y `destino` (el NOMBRE de a dónde lleva la cita,
 * derivado de las mismas fuentes que pintan cada destino). El chip enseña
 * «AF-09 · Vesting» en vez del título del fragmento.
 *
 * **EL DESTINO DE TODA CITA SE VERIFICA CONTRA EL SITIO REAL** (S8): el
 * catálogo de `scripts/destinos.mjs` se deriva de la HOME y de los datos, y el
 * build FALLA si un chunk apunta a algo que no existe. Nació de encontrar
 * `#apps` —muerto desde la revisión post-S7— vivo en dos sitios a la vez.
 *
 * La aduana del canal «a fondo» (frontmatter, ids duplicados, paridad ES/EN de
 * los aprobados, privacidad mecánica) vive en `scripts/a-fondo.mjs` y también
 * rompe el build, nombrando archivo y campo.
 *
 * HISTORIA RETIRADA (S8): `data/historia/historia.{es,en}.md` era un esqueleto
 * de 12 secciones sin una sola línea de prosa —las ~40 palabras por sección
 * eran la GUÍA, no el contenido, y el build lo imprimía en cada corrida:
 * «0 secciones de historia con contenido»—. Sus 12 secciones migraron a
 * `data/a-fondo/` conservando id, título, destino y guía palabra por palabra
 * (test de conservación). Declarado en el manual y en la guía de prueba.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { parse } from "yaml";
import { chunksDeAFondo, leerDocumentos, revisarAduana } from "./a-fondo.mjs";
import { aniosCumplidos } from "./anios.mjs";
import { contarPiezas } from "./contar-piezas.mjs";
import { correosPublicos } from "./correos.mjs";
import {
  catalogoDeDestinos,
  destinoExiste,
  nombreDeDestino,
  nombresDeDestinos,
} from "./destinos.mjs";
import { chunksDeFichas, leerFichas } from "./fichas-al-indice.mjs";
import {
  chunksDeMetodo,
  leerMetodo,
  problemasDeEvidencia,
} from "./metodo-al-indice.mjs";

const ROOT = process.cwd();
// Los tests pasan un directorio temporal como argv[2] (patrón del script del PDF)
const OUT_DIR = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(ROOT, "public");
const LOCALES = ["es", "en"];

const LABELS = {
  es: {
    perfil: "Perfil",
    trayectoria: "Trayectoria",
    estudios: "Estudios",
    logros: "Logros",
    certificaciones: "Certificaciones",
    enCurso: "en curso",
    skills: "Skills",
    contacto: "Contacto y enlaces",
    apps: "Apps del pipeline",
    aFondo: "A fondo",
  },
  en: {
    perfil: "Profile",
    trayectoria: "Career",
    estudios: "Education",
    logros: "Achievements",
    certificaciones: "Certifications",
    enCurso: "in progress",
    skills: "Skills",
    contacto: "Contact & links",
    apps: "Pipeline apps",
    aFondo: "In depth",
  },
};

function readYaml(fileName) {
  return parse(readFileSync(path.join(ROOT, "data", fileName), "utf8"));
}

/** Chunks de los YAML estructurados (hechos) + «a fondo» (narrativa). */
/** Verbos con que se pregunta por los estudios (el fragmento dice «Estudios», no «estudió»). */
const ALIAS_ESTUDIOS = {
  es: "estudió estudiar estudiado estudia estudié",
  en: "study studied studying studies",
};

/**
 * Alias de SECCIONES del a fondo (S25): las palabras con que se pregunta por ellas y que ellas
 * no dicen. El alias va a TODOS los tramos de la sección (`~1`, `~2`…) y a ningún otro
 * fragmento. El contenido no se toca: aquí vive, igual que `ALIAS_ESTUDIOS`.
 *
 * · Privacidad del chat (fila B.2 de la pasada en vivo del 024): la sección «Qué datos guarda
 *   este chat…» (`rag-y-el-chat`) dice «stores»/«stored» y el visitante pregunta «What data do
 *   you keep about me?»; la recuperación es léxica y sin raíces. Solo el inglés lo necesita: en
 *   español la pregunta natural ya comparte «guarda». Un alias en las cuatro familias de
 *   privacidad llenaba el contexto de «Datos personales» (medido).
 * · La salida de Vesting (S25): el título anterior, que prometía un «por qué», llevaba la
 *   pregunta al fragmento; con el título del dueño («Cómo cerré mi etapa en Vesting…») «Why did he leave
 *   Vesting?» lo dejaba en el puesto 9 y el modelo contestaba con otras fuentes. El alias
 *   devuelve a ese fragmento las palabras con que se pregunta por la salida.
 */
const ALIAS_DE_SECCION = [
  {
    seccion: "a-fondo-rag-y-el-chat-que-datos-guarda-el-chat",
    alias: {
      en: "keep keeps kept hold holds held save saves saved retain retains",
    },
  },
  {
    seccion: "a-fondo-vesting-por-que-sali-y-el-puente",
    alias: {
      // Sin «motivo», «razón» ni «reason»: arrastraban la sección a «¿cuál fue el motivo para
      // elegir scikit-learn?» (medido). Con estas, las seis formulaciones de la salida van 1.ª.
      es: "salió salida dejó renunció",
      en: "leave left leaving departure quit resign",
    },
  },
];

/**
 * @param {{ cv: any, apps: any, aFondo: any[], locale: string,
 *   fichas?: { apps: any[], piezas: any[] } | null,
 *   metodo?: { piezas: any[], etiquetas: Record<string, any> } | null,
 *   nombres?: Map<string, string>, sitio?: string }} entrada
 */
export function buildChunks({
  cv,
  apps,
  aFondo,
  locale,
  fichas = null,
  metodo = null,
  nombres = nombresDeDestinos(locale),
  // La URL del sitio pone el dominio del correo propio (regla 16: no vive en
  // el repo). Sin ella, el chat solo conoce el Gmail.
  sitio = process.env.NEXT_PUBLIC_SITE_URL,
}) {
  const L = LABELS[locale];
  const chunks = [];
  // «CV»: todo lo que sale de cv.{es,en}.yaml — el código le dice al dueño
  // que la frase citada se corrige ahí, no en un documento a fondo.
  const push = (id, titulo, texto, ancla, codigo = "CV", alias = "") => {
    const clean = String(texto).replace(/\s+/g, " ").trim();
    if (clean)
      chunks.push({
        id,
        codigo,
        titulo,
        texto: clean,
        ancla,
        // Las palabras con que se pregunta por este fragmento y él no dice (S24, OM-17).
        ...(alias ? { alias } : {}),
      });
  };

  const { identidad } = cv;
  push(
    "perfil",
    L.perfil,
    `${identidad.nombre} — ${identidad.eyebrow}. ${identidad.titular} ${identidad.resumen} ${identidad.perfil ?? ""}`,
    "#perfil",
  );
  push(
    "contacto",
    L.contacto,
    `${identidad.ubicacion}. Email: ${correosPublicos(identidad, sitio).join(" · ")}. ${cv.identidad.enlaces
      .map((e) => `${e.etiqueta}: ${e.url}`)
      .join(" · ")}`,
    "#contacto",
  );

  cv.trayectoria.forEach((hito, i) => {
    push(
      `trayectoria-${i}`,
      `${L.trayectoria} — ${hito.rol} · ${hito.organizacion}`,
      `${hito.periodo}: ${hito.rol}, ${hito.organizacion}. ${hito.descripcion} ${(hito.bullets ?? []).join(" ")}`,
      "#trayectoria",
    );
  });

  push(
    "logros",
    L.logros,
    cv.logros
      .map(
        (l) =>
          `${l.prefijo ?? ""}${l.desde ? aniosCumplidos(l.desde) : l.contar ? contarPiezas(l.contar, ROOT) : l.valor}${l.sufijo ?? ""} ${l.etiqueta}: ${l.descripcion}`,
      )
      .join(" · "),
    "#logros",
  );

  for (const p of cv.proyectos) {
    // Sin sección Proyectos en la HOME (post-S7), la cita de un proyecto
    // sin detalle cae en la trayectoria, que es donde vive su hito.
    const ancla = p.casestudy ? `/proyectos/${p.slug}` : "#trayectoria";
    push(
      `proyecto-${p.slug}`,
      p.nombre,
      `${p.resumen} ${(p.stack ?? []).join(", ")}`,
      ancla,
    );
    if (p.casestudy) {
      const c = p.casestudy;
      // Título diferenciado: las citas [n] del proyecto y de su case study
      // no deben salir con la misma etiqueta en los chips del chat.
      // Revisión 2026-09-24 (ADR-009 enmendado): el caso ya no son cuatro
      // listas. El fragmento principal lleva la tesis, el contexto, el reto,
      // las cifras, el impacto y la lección; cada capítulo va en su propio
      // fragmento —corto, con su título— para que una pregunta concreta
      // («¿cómo se validó el modelo?») encuentre el capítulo y no el caso entero.
      const cifras = (c.cifras ?? [])
        .map(
          (x) => `${x.prefijo ?? ""}${x.valor}${x.sufijo ?? ""} ${x.etiqueta}`,
        )
        .join(" · ");
      push(
        `casestudy-${p.slug}`,
        `${p.nombre} · case study`,
        `${c.titular ?? ""} ${c.contexto} ${c.reto} ${cifras}. ${c.impacto.join(" ")} ${c.leccion ?? ""}`,
        ancla,
      );
      (c.capitulos ?? []).forEach((cap, i) => {
        push(
          `casestudy-${p.slug}-${i + 1}`,
          `${p.nombre} · ${cap.titulo}`,
          cap.texto,
          ancla,
        );
      });
    }
  }

  push(
    "estudios",
    L.estudios,
    (cv.estudios ?? [])
      .map((e) => {
        const cuando = e.estado === "en curso" ? L.enCurso : e.periodo;
        return `${e.titulo}, ${e.institucion}${cuando ? ` (${cuando})` : ""}. ${e.nota ?? ""}`;
      })
      .join(" · "),
    "#estudios",
    "CV",
    // OM-17: «¿qué estudió Henry?» no traía «Estudios»: la recuperación es léxica y
    // sin raíces, y «estudió» no es «estudios». Sin el alias la pregunta se salvaba
    // por «Orígenes», que habla de por qué estudió ingeniería industrial.
    ALIAS_ESTUDIOS[locale],
  );

  push(
    "certificaciones",
    L.certificaciones,
    cv.certificaciones
      .map(
        (c) =>
          `${c.nombre} (${c.estado === "en curso" ? L.enCurso : c.fecha}). ${c.nota ?? ""}`,
      )
      .join(" · "),
    "#certificaciones",
  );

  // Un fragmento por grupo (2026-09-26). Con nueve grupos, uno solo pasaba de
  // 250 palabras y la cita caía en la sección entera. Así cada grupo cita SU
  // tarjeta (`#skills-<id>`), que es donde está la respuesta, y el chip dice
  // el nombre del grupo. (El banco de preguntas pasa con las dos formas: esto
  // es por la cita, no por la recuperación.)
  for (const g of cv.skills) {
    push(
      `skills-${g.id}`,
      `${L.skills} · ${g.grupo}`,
      `${g.grupo}: ${g.items.join(", ")}`,
      `#skills-${g.id}`,
    );
  }

  for (const app of apps.apps) {
    push(
      `app-${app.id}`,
      `${L.apps} — ${app.nombre[locale]}`,
      `${app.nombre[locale]} (${app.estado}): ${app.descripcion[locale]}`,
      // «#apps» murió en la revisión post-S7 (la sección se retiró y el roadmap
      // se fue a /portafolio/apps). Lo que la HOME enseña hoy es la vitrina.
      "#portafolio",
      "APP",
    );
  }

  // Solo los documentos APROBADOS entran al índice: un borrador es material de
  // trabajo del dueño, no evidencia que el chat pueda citar.
  chunks.push(...chunksDeAFondo(aFondo ?? [], L.aFondo));
  for (const { seccion, alias } of ALIAS_DE_SECCION) {
    if (!alias[locale]) continue;
    for (const c of chunks) {
      if (c.id === seccion || c.id.startsWith(`${seccion}~`))
        c.alias = alias[locale];
    }
  }
  // Las 32 piezas de la vitrina, con sus fichas (a fondo v2, D3): promesa,
  // cifras con procedencia, límites y «nunca», citando a la página de cada
  // pieza. El texto es el que mandó cada casa, en español, en los dos índices.
  if (fichas) chunks.push(...chunksDeFichas(fichas, locale));
  // «Métodos» (S10): cada publicación entra por bloques, con su ancla
  // `/metodos/<slug>#bloque-n` y el rótulo de su voz dentro del texto. Su código
  // es el id del tema (T2…): el chip dice «T2 · <la pieza>».
  if (metodo) chunks.push(...chunksDeMetodo(metodo, locale));
  // El NOMBRE del destino viaja en el chunk: es lo que el chip enseña. Un
  // destino sin nombre queda sin el campo, y el esquema del índice —y el gate
  // de main()— lo paran con su id.
  return chunks.map((c) => {
    const destino = nombreDeDestino(c.ancla, nombres);
    return destino === null ? c : { ...c, destino };
  });
}

/** Un problema de aduana rompe el build nombrando archivo y campo. */
function detener(titulo, problemas) {
  console.error(`\u2716 ${titulo} — el build se detiene:`);
  for (const p of problemas) console.error(`  - ${p}`);
  process.exit(1);
}

function main() {
  const apps = readYaml("apps.yaml");
  const fichas = leerFichas();
  // Las publicaciones de «Métodos» pasan por el esquema Zod ANTES de armar ningún fragmento: este script
  // corre antes de `next build`, y un campo mal escrito no debe llegar como un TypeError.
  let metodo;
  try {
    metodo = leerMetodo();
  } catch (e) {
    detener("«Métodos» (data/metodo/)", [e.message]);
  }
  const catalogo = catalogoDeDestinos();
  const enlacesRotos = problemasDeEvidencia(metodo.piezas, (d) =>
    destinoExiste(d, catalogo),
  );
  if (enlacesRotos.length > 0)
    detener("«Métodos»: enlaces de la evidencia", enlacesRotos);

  // --- ADUANA DEL CANAL «A FONDO» -----------------------------------------
  const docs = {};
  const crudos = new Map();
  for (const locale of LOCALES) {
    docs[locale] = leerDocumentos(locale);
    for (const doc of docs[locale]) {
      crudos.set(
        doc.archivo,
        readFileSync(path.join(ROOT, doc.archivo), "utf8"),
      );
    }
  }

  // UNA sola aduana, la que los tests ejercen. Nació duplicada —`revisarAduana`
  // en el motor y esta misma lógica escrita a mano aquí—, y eso son dos
  // originales que divergen: el probado no era el que corría (lo encontró la
  // auditoría del cierre).
  const problemas = revisarAduana({
    docsEs: docs.es,
    docsEn: docs.en,
    crudos,
    catalogo,
  });
  if (problemas.length > 0) detener("Aduana del canal «a fondo»", problemas);

  mkdirSync(OUT_DIR, { recursive: true });
  for (const locale of LOCALES) {
    const cv = readYaml(`cv.${locale}.yaml`);
    const chunks = buildChunks({
      cv,
      apps,
      aFondo: docs[locale],
      locale,
      fichas,
      metodo,
    });

    // --- EL DESTINO DE TODA CITA EXISTE ------------------------------------
    // Vale para TODOS los chunks, no solo para los del canal nuevo: el `#apps`
    // muerto vivía en los chunks de las apps, que salen de un YAML.
    const rotos = chunks
      .filter((c) => !destinoExiste(c.ancla, catalogo))
      .map(
        (c) =>
          `chat-index.${locale}.json · chunk "${c.id}" apunta a «${c.ancla}», que no existe en el sitio.`,
      );
    if (rotos.length > 0) detener("Destinos de cita inexistentes", rotos);

    // --- Y TODO DESTINO TIENE NOMBRE ---------------------------------------
    // El chip dice a dónde lleva la cita («Vesting», «Skills»). El nombre se
    // deriva de las fuentes que pintan cada destino; un destino que existe
    // pero no tiene nombre (una sección nueva de la HOME sin etiqueta en el
    // menú, por ejemplo) pararía aquí, no en la pantalla del visitante.
    const porDestino = new Map();
    for (const c of chunks.filter((c) => c.destino === undefined)) {
      porDestino.set(c.ancla, [...(porDestino.get(c.ancla) ?? []), c.id]);
    }
    const sinNombre = [...porDestino].map(
      ([ancla, ids]) =>
        `chat-index.${locale}.json · «${ancla}» existe pero no tiene nombre para el chip ` +
        `(${ids.length} chunk${ids.length === 1 ? "" : "s"}, p. ej. "${ids[0]}"). Dale etiqueta ` +
        `en messages/${locale}.json (nav.*) o en los datos que lo pintan.`,
    );
    if (sinNombre.length > 0) detener("Destinos de cita sin nombre", sinNombre);

    const index = { version: 1, locale, chunks };
    const outFile = path.join(OUT_DIR, `chat-index.${locale}.json`);
    writeFileSync(outFile, JSON.stringify(index), "utf8");

    const aprobados = docs[locale].filter(
      (d) => d.estado === "aprobado",
    ).length;
    console.log(
      `\u2713 chat-index.${locale}.json — ${chunks.length} chunks (` +
        `${aprobados} de ${docs[locale].length} documentos «a fondo» aprobados e indexados)`,
    );
  }
}

// Ejecutable directo (build) e importable (tests unit del builder).
if (
  process.argv[1] &&
  import.meta.url.endsWith(path.basename(process.argv[1]))
) {
  main();
}
