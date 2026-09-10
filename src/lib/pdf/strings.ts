/**
 * Every user-facing string the PDFs print, per locale.
 *
 * ZERO IMPORTS ON PURPOSE, like company.ts: buildCaseDoc runs in the BROWSER
 * (the editor's reset/recovery rebuilds) and common.tsx reaches for node:fs to
 * register the fonts, so nothing client-reachable may pull from there. For the
 * same reason this must never gain "use client" — non-component exports of a
 * client module arrive in RSC as client-reference proxies, and PDF_LOCALES
 * .includes() would throw in a server page.
 *
 * This module also COLLAPSES the copy duplication between the generated PDF
 * (lib/pdf/case-doc.tsx) and the editor seed (lib/documents/buildCaseDoc.ts):
 * the two used to hold the same literals verbatim and were kept in step by
 * hand. They now read the same keys, so they cannot drift.
 *
 * Spanish copy is deliberately CONCISE. It runs 15–25% longer than English,
 * hyphenation is disabled globally and every table section renders with
 * wrap={false} (react-pdf silently CLIPS an over-tall one), so short labels are
 * what keeps Spanish inside the same geometry as English — no locale-dependent
 * styles, and the English pixel baseline untouched. Also avoid º/ª: those
 * codepoints are outside the set verified against the embedded fonts.
 */

export const PDF_LOCALES = ["en", "es"] as const;
export type PdfLocale = (typeof PDF_LOCALES)[number];

/** Each language names itself, as language pickers should. */
export const PDF_LOCALE_LABEL: Record<PdfLocale, string> = { en: "English", es: "Español" };

/**
 * English is the type source: `ES` below is a `Record<PdfStringKey, string>`,
 * so a forgotten Spanish key is a BUILD error rather than a blank on a
 * patient's document.
 *
 * Keys ending `_one`/`_other` are plural pairs, only ever read via `plural()`.
 */
const EN = {
  // ---- cover ----
  "cover.title": "Treatment & Reservation",
  "cover.titleAccent": "Confirmation",
  "cover.preparedFor": "Prepared for",
  "cover.treatmentFallback": "Treatment",
  "cover.treatments_one": "{count} treatment",
  "cover.treatments_other": "{count} treatments",
  // ---- page meta / chrome ----
  // "WOF" is an internal document code and stays untranslated in every locale.
  "meta.wof": "WOF",
  "meta.issued": "Issued",
  "meta.ref": "Ref",
  "doc.headerTitle": "Treatment & Reservation Confirmation",
  "footer.page": "Page {page} of {total}",
  "meta.cases_one": "{count} case",
  "meta.cases_other": "{count} cases",
  // ---- section titles ----
  "section.patient": "Patient Information",
  "section.travel": "Travel Information",
  "section.hotel": "Hotel Information",
  "section.hospital": "Hospital Information",
  "section.package": "Package Details",
  "section.payment": "Payment Information",
  "section.additional": "Additional Costs",
  // ---- patient rows ----
  "row.fullName": "Full name",
  "row.dob": "Date of birth",
  "row.gender": "Gender",
  "row.passport": "Passport number",
  "row.country": "Country",
  "row.phone": "Phone / WhatsApp",
  "row.email": "E-mail",
  "gender.female": "Female",
  "gender.male": "Male",
  // ---- travel rows ----
  "row.arrival": "Arrival date",
  "row.departure": "Departure date",
  "row.airport": "Airport",
  "row.airportPickup": "Airport pickup",
  // ---- hotel rows ----
  "row.hotelName": "Hotel name",
  "row.checkIn": "Check-in date",
  "row.checkOut": "Check-out date",
  "row.totalNights": "Total nights",
  "value.nights_one": "{count} night",
  "value.nights_other": "{count} nights",
  // ---- hospital rows ----
  "row.hospitalName": "Hospital name",
  "row.operationDate": "Operation date",
  "row.hospitalStay": "Hospital stay",
  "value.hospitalStay_one": "{count} night accommodation included",
  "value.hospitalStay_other": "{count} nights accommodation included",
  // ---- package ----
  "package.procedure": "Procedure: {op}",
  "package.procedureFallback": "Treatment package",
  "package.doctorConsultation": "Doctor consultation",
  "package.doctorConsultationWith": "Doctor consultation : {doctor}",
  "package.surgery": "Surgical procedure",
  "package.operatingRoom": "Hospital operating room costs",
  "package.hospitalNights_one": "{count} night hospital accommodation",
  "package.hospitalNights_other": "{count} night hospital accommodation",
  "package.hotelNights_one": "{count} nights hotel accommodation",
  "package.hotelNights_other": "{count} nights hotel accommodation",
  "package.medication": "Medication included",
  "package.translator": "English speaking medical translator",
  "package.transfers": "VIP Airport – Hotel – Hospital transfers",
  // ---- payment ----
  "row.totalPrice": "Total package price",
  "row.depositPaid": "Deposit paid",
  "row.balance": "Remaining balance",
  "note.payment":
    "Payment method: Cash / Bank Transfer / Card. Remaining balance is to be paid upon arrival in Istanbul before the procedure.",
  "note.additional":
    "Additional costs are quoted separately and are not included in the total package price above.",
  "currency.eur": "Euros",
  // ---- company card ----
  "row.coordinator": "Patient coordinator",
  "row.whatsapp": "WhatsApp",
  "row.website": "Website",
  "row.location": "Location",
  // ---- confirmation ----
  "confirm.title": "Confirmation",
  "confirm.body":
    "By confirming this document, the patient acknowledges the reservation and treatment plan organized by {company}.",
  "confirm.signature": "Patient Signature",
  "confirm.date": "Date",
  // ---- divider / fallbacks ----
  "divider.treatmentOf": "Treatment {index} of {total}",
  "instruction.preparedFor": "Prepared for {name}",
  "fallback.patient": "Patient",
  "fallback.block": "[Block could not be rendered]",
} as const;

export type PdfStringKey = keyof typeof EN;

/** Keys that come as `_one`/`_other` pairs, addressed by their shared stem. */
type PluralStem<K> = K extends `${infer S}_other` ? S : never;
export type PdfPluralKey = PluralStem<PdfStringKey>;

const ES: Record<PdfStringKey, string> = {
  "cover.title": "Tratamiento y Reserva",
  "cover.titleAccent": "Confirmación",
  "cover.preparedFor": "Preparado para",
  "cover.treatmentFallback": "Tratamiento",
  "cover.treatments_one": "{count} tratamiento",
  "cover.treatments_other": "{count} tratamientos",
  "meta.wof": "WOF",
  "meta.issued": "Emitido",
  "meta.ref": "Ref.",
  "doc.headerTitle": "Confirmación de Tratamiento y Reserva",
  "footer.page": "Página {page} de {total}",
  "meta.cases_one": "{count} caso",
  "meta.cases_other": "{count} casos",
  "section.patient": "Información del Paciente",
  "section.travel": "Información del Viaje",
  "section.hotel": "Información del Hotel",
  "section.hospital": "Información del Hospital",
  "section.package": "Detalles del Paquete",
  "section.payment": "Información de Pago",
  "section.additional": "Costes Adicionales",
  // Short forms on purpose — see the header note on the 36% label column.
  "row.fullName": "Nombre completo",
  "row.dob": "Fecha de nacimiento",
  "row.gender": "Sexo",
  "row.passport": "Pasaporte",
  "row.country": "País",
  "row.phone": "Teléfono / WhatsApp",
  "row.email": "Correo electrónico",
  "gender.female": "Mujer",
  "gender.male": "Hombre",
  "row.arrival": "Fecha de llegada",
  "row.departure": "Fecha de salida",
  "row.airport": "Aeropuerto",
  "row.airportPickup": "Recogida",
  "row.hotelName": "Nombre del hotel",
  "row.checkIn": "Fecha de entrada",
  "row.checkOut": "Fecha de salida",
  "row.totalNights": "Total de noches",
  "value.nights_one": "{count} noche",
  "value.nights_other": "{count} noches",
  "row.hospitalName": "Nombre del hospital",
  "row.operationDate": "Fecha de operación",
  "row.hospitalStay": "Estancia",
  "value.hospitalStay_one": "Alojamiento incluido: {count} noche",
  "value.hospitalStay_other": "Alojamiento incluido: {count} noches",
  "package.procedure": "Procedimiento: {op}",
  "package.procedureFallback": "Paquete de tratamiento",
  "package.doctorConsultation": "Consulta médica",
  "package.doctorConsultationWith": "Consulta médica: {doctor}",
  "package.surgery": "Procedimiento quirúrgico",
  "package.operatingRoom": "Costes de quirófano",
  "package.hospitalNights_one": "{count} noche de hospitalización",
  "package.hospitalNights_other": "{count} noches de hospitalización",
  "package.hotelNights_one": "{count} noche de hotel",
  "package.hotelNights_other": "{count} noches de hotel",
  "package.medication": "Medicación incluida",
  // The owner confirmed a Spanish-speaking patient gets a Spanish-speaking
  // translator, so this is a real difference in the promise, not a translation.
  "package.translator": "Traductor médico de habla hispana",
  "package.transfers": "Traslados VIP aeropuerto – hotel – hospital",
  "row.totalPrice": "Precio total",
  "row.depositPaid": "Depósito pagado",
  "row.balance": "Saldo pendiente",
  // Commas rather than the English slashes (idiomatic in Spanish) and "se
  // abona" over "se abonará" — measured, this keeps the note on ONE line with
  // real slack instead of 10pt, so it can't quietly become two and eat the
  // 20pt margin below it.
  "note.payment":
    "Forma de pago: efectivo, transferencia bancaria o tarjeta. El saldo pendiente se abona a la llegada a Estambul, antes del procedimiento.",
  "note.additional":
    "Los costes adicionales se presupuestan por separado y no están incluidos en el precio total del paquete indicado arriba.",
  "currency.eur": "Euros",
  "row.coordinator": "Coordinador",
  "row.whatsapp": "WhatsApp",
  "row.website": "Sitio web",
  "row.location": "Ubicación",
  "confirm.title": "Confirmación",
  "confirm.body":
    "Al confirmar este documento, el paciente acepta la reserva y el plan de tratamiento organizados por {company}.",
  "confirm.signature": "Firma del paciente",
  "confirm.date": "Fecha",
  "divider.treatmentOf": "Tratamiento {index} de {total}",
  "instruction.preparedFor": "Preparado para {name}",
  "fallback.patient": "Paciente",
  "fallback.block": "[No se pudo mostrar este bloque]",
};

const DICT: Record<PdfLocale, Record<PdfStringKey, string>> = { en: EN, es: ES };

export type TParams = Record<string, string | number>;

export interface PdfT {
  readonly locale: PdfLocale;
  /** Interpolates {placeholders}. An unknown key falls back to English. */
  t(key: PdfStringKey, params?: TParams): string;
  /** Picks `${key}_one` / `${key}_other` on count, injected as {count}. */
  plural(key: PdfPluralKey, count: number, params?: TParams): string;
  /** Grouped number: en "1,500.5", es "1.500,5". */
  num(value: number): string;
  /** "1.500 Euros" — grouping plus an already-localized currency word. */
  money(value: number, currencyWord: string): string;
  /** "EUR" → "Euros"; any other code prints as its code, in both locales. */
  currencyWord(code: string): string;
}

function interpolate(template: string, params?: TParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = params[name];
    // A literal "{count}" on a patient's document is a visible bug; a gap is a
    // quiet one. Neither should happen — the tests cover every parameterized key.
    return value === undefined ? "" : String(value);
  });
}

export function makePdfT(locale: PdfLocale): PdfT {
  const table = DICT[locale];
  const numberLocale = locale === "es" ? "es-ES" : "en-US";
  const t = (key: PdfStringKey, params?: TParams) =>
    // Never render a raw key into a patient-facing document.
    interpolate(table[key] ?? EN[key] ?? "", params);
  return {
    locale,
    t,
    plural(key, count, params) {
      // CLDR one/other, which English and Spanish share (0 is plural in both:
      // "0 noches"). A language with more plural categories needs a real
      // selector here, not another branch.
      const form = `${key}_${count === 1 ? "one" : "other"}` as PdfStringKey;
      return t(form, { count, ...params });
    },
    num(value) {
      // Note for anyone who thinks this looks broken: Spanish sets CLDR
      // minimumGroupingDigits=2, so four-digit integers are deliberately NOT
      // grouped — 1500 prints "1500" but 15000 prints "15.000". That is correct
      // es-ES typography, and most package prices land in that ungrouped band.
      // The decimal separator (1500,5) is what always differs.
      return value.toLocaleString(numberLocale);
    },
    money(value, currencyWord) {
      return `${value.toLocaleString(numberLocale)} ${currencyWord}`;
    },
    currencyWord(code) {
      return code === "EUR" ? t("currency.eur") : code;
    },
  };
}

/** Memoized instances — identity is stable, so they can key caches. */
export const PDF_T: Record<PdfLocale, PdfT> = { en: makePdfT("en"), es: makePdfT("es") };

/**
 * Narrows anything at all to a supported locale. Accepts "es", "ES", "es-ES",
 * "es-MX"; everything else becomes English. Never throws and never rejects —
 * a bad ?lang= must not 500 a patient's document.
 */
export function parsePdfLocale(raw: string | null | undefined): PdfLocale {
  const base = String(raw ?? "")
    .trim()
    .toLowerCase()
    .split("-")[0];
  return (PDF_LOCALES as readonly string[]).includes(base) ? (base as PdfLocale) : "en";
}
