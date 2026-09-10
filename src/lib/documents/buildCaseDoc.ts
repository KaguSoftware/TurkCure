// Builds the initial editable document (Tiptap JSON) from a case.
//
// Mirrors the section order and copy of the generated PDF (`CaseBody` in
// src/lib/pdf/case-doc.tsx) exactly, so an untouched draft renders identically
// to the document staff already know. Free of both Tiptap and react-pdf
// imports, like blocks.ts.
//
// Every value is formatted HERE, once, and stored as a string — the editor is
// WYSIWYG, so staff see and edit the real values, never a placeholder token.

import type { PdfCompany } from "@/lib/pdf/theme";
import type { CaseDocData, PatientDocData } from "@/lib/pdf/case-doc";
import { PDF_T, type PdfLocale, type PdfT } from "@/lib/pdf/strings";
import {
  BLOCK,
  additionalCosts,
  companyCard,
  confirmationBlock,
  coverBlock,
  instructionBlock,
  packageBullets,
  paymentSummary,
  tableSection,
  type DocNode,
  type EditorDocJSON,
  type TRowItem,
} from "./blocks";

/** Matches `TRow`'s em-dash fallback for an empty value. */
const orDash = (v: string | null | undefined) => (v && String(v).trim() ? String(v) : "—");

/** dd.mm.yyyy, matching `fmtDate` in lib/pdf/common.tsx. */
function fmtDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

/**
 * Gender for the seed. Deliberately NOT identical to `fmtGender` in
 * common.tsx: that one maps only female/male and prints "—" for anything else,
 * while this title-cases whatever is stored. Unifying them would change the
 * English output for out-of-vocabulary values, so the known values go through
 * the dictionary (which is what gives Spanish "Mujer"/"Hombre") and the
 * title-case fallback is preserved as-is.
 */
const fmtGender = (g: string | null | undefined, t: PdfT) => {
  if (g === "female") return t.t("gender.female");
  if (g === "male") return t.t("gender.male");
  return g ? g.charAt(0).toUpperCase() + g.slice(1) : "—";
};

/**
 * Seeds the editable document for one case.
 *
 * Section numbering is computed in a single running counter rather than
 * hardcoded: Additional Costs is omitted when empty, which shifts the company
 * block from 7 to 8. Doing it in one place is what stops the two from drifting.
 *
 * `company` is the org's PdfCompany (strings only — colors never enter the
 * document JSON) and is REQUIRED so no call site can silently seed another
 * org's identity. This function runs client-side too (the editor's rebuild
 * paths), which is why the org branding arrives as data, never as an import.
 *
 * `locale` is the language the document is WRITTEN IN, and it is frozen here:
 * every string below is stored pre-formatted and nothing ever parses it back,
 * so there is no re-translating an existing document — only re-seeding it. It
 * is persisted in `case_documents.source_data.lang` so reset-to-template
 * reproduces the same language. Defaults to English so every existing caller
 * keeps today's output.
 */
export function buildCaseDoc(
  data: CaseDocData,
  patient: PatientDocData,
  company: PdfCompany,
  locale: PdfLocale = "en"
): EditorDocJSON {
  const t = PDF_T[locale];
  // `data.currency` is already the localized currency word (buildCaseData).
  const money = (v: number) => t.money(v, data.currency);
  const issued = fmtDate(new Date().toISOString());

  let section = 0;
  const n = () => String(++section);

  const content: DocNode[] = [];

  content.push(
    coverBlock({
      title: t.t("cover.title"),
      titleAccent: t.t("cover.titleAccent"),
      tagline: company.tagline,
      preparedForLabel: t.t("cover.preparedFor"),
      patientName: patient.full_name,
      treatments: data.op ? [data.op] : [],
      line1: data.coverLine1,
      line2: data.coverLine2,
      footer:
        `${t.t("meta.ref")} ${data.ref}   ·   ${t.t("meta.issued")} ${issued}` +
        (company.website ? `   ·   ${company.website}` : ""),
    })
  );

  const patientRows: TRowItem[] = [
    { label: t.t("row.fullName"), value: orDash(patient.full_name) },
    { label: t.t("row.dob"), value: fmtDate(patient.date_of_birth) },
    { label: t.t("row.gender"), value: fmtGender(patient.gender, t) },
    { label: t.t("row.passport"), value: orDash(patient.passport_number) },
    { label: t.t("row.country"), value: orDash(patient.country) },
    { label: t.t("row.phone"), value: orDash(patient.phone) },
    { label: t.t("row.email"), value: orDash(patient.email) },
  ];
  content.push(tableSection(n(), t.t("section.patient"), patientRows));

  content.push(
    tableSection(n(), t.t("section.travel"), [
      { label: t.t("row.arrival"), value: fmtDate(data.arrival_date) },
      { label: t.t("row.departure"), value: fmtDate(data.departure_date) },
      { label: t.t("row.airport"), value: orDash(data.airport) },
      { label: t.t("row.airportPickup"), value: orDash(data.airport_pickup) },
    ])
  );

  // The hotel is booked for the whole stay (arrival → departure); hospital
  // nights overlap it and are reported separately below, not deducted.
  content.push(
    tableSection(n(), t.t("section.hotel"), [
      { label: t.t("row.hotelName"), value: orDash(data.hotel) },
      { label: t.t("row.checkIn"), value: fmtDate(data.arrival_date) },
      { label: t.t("row.checkOut"), value: fmtDate(data.departure_date) },
      {
        label: t.t("row.totalNights"),
        value: data.totalNights ? t.plural("value.nights", data.totalNights) : "—",
      },
    ])
  );

  content.push(
    tableSection(n(), t.t("section.hospital"), [
      { label: t.t("row.hospitalName"), value: orDash(data.hospital) },
      { label: t.t("row.operationDate"), value: fmtDate(data.surgery_date) },
      {
        label: t.t("row.hospitalStay"),
        value: data.hospitalNights
          ? t.plural("value.hospitalStay", data.hospitalNights)
          : "—",
      },
    ])
  );

  content.push(
    packageBullets({
      number: n(),
      title: t.t("section.package"),
      procedure: data.op || t.t("package.procedureFallback"),
      bullets: data.packageBullets,
    })
  );

  content.push(
    paymentSummary({
      number: n(),
      title: t.t("section.payment"),
      rows: [
        { label: t.t("row.totalPrice"), value: money(data.total) },
        // Preformatted in buildCaseData so it can't drift from the PDF: shows
        // the original currency when a deposit was paid off-currency.
        { label: t.t("row.depositPaid"), value: data.depositDisplay },
      ],
      balanceLabel: t.t("row.balance"),
      balanceValue: money(Math.max(data.total - data.deposit, 0)),
      note: t.t("note.payment"),
    })
  );

  // Extras quoted alongside the package but settled separately (0020). Omitted
  // entirely when empty, and never folded into the total above.
  if (data.additionalCosts.length > 0) {
    content.push(
      additionalCosts({
        number: n(),
        title: t.t("section.additional"),
        rows: data.additionalCosts.map((c) => ({
          title: c.title || "—",
          amount: money(c.amount),
        })),
        note: t.t("note.additional"),
      })
    );
  }

  for (const ins of data.instructions) {
    content.push(
      instructionBlock({
        title: ins.title,
        bodyMd: ins.body_md,
        // Signed URLs are resolved by the caller and expire; the editor shows
        // them, and a re-seed refreshes them.
        imageUrls: [],
      })
    );
  }

  content.push(
    companyCard(n(), company.name, [
      { label: t.t("row.coordinator"), value: orDash(patient.coordinator) },
      { label: t.t("row.whatsapp"), value: company.whatsapp },
      { label: t.t("row.website"), value: company.website },
      { label: t.t("row.location"), value: company.location },
    ])
  );

  content.push(
    confirmationBlock({
      title: t.t("confirm.title"),
      body: t.t("confirm.body", { company: company.name }),
      signers: [t.t("confirm.signature"), t.t("confirm.date")],
    })
  );

  return { type: BLOCK.doc, content };
}
