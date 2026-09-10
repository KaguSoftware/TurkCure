import { describe, expect, it } from "vitest";
import {
  PDF_LOCALES,
  PDF_T,
  makePdfT,
  parsePdfLocale,
  type PdfLocale,
  type PdfStringKey,
} from "./strings";

describe("parsePdfLocale", () => {
  it("narrows anything to a supported locale, defaulting to English", () => {
    for (const raw of ["es", "ES", " es ", "es-ES", "es-MX"]) expect(parsePdfLocale(raw)).toBe("es");
    for (const raw of ["en", "en-GB", "fr", "tr", "", "  ", "xx-YY", null, undefined])
      expect(parsePdfLocale(raw)).toBe("en");
  });
});

describe("the dictionaries", () => {
  it("defines every key in every locale, non-empty", () => {
    // The Record<PdfStringKey, string> type already proves this at build time;
    // this spot-checks a representative slice in case an `as` cast ever slips
    // past it.
    const sample: PdfStringKey[] = [
      "cover.title",
      "section.patient",
      "row.totalPrice",
      "note.payment",
      "confirm.body",
      "fallback.block",
    ];
    for (const locale of PDF_LOCALES)
      for (const key of sample) expect(PDF_T[locale].t(key).length).toBeGreaterThan(0);
  });

  it("never renders a raw key, even for an unknown one", () => {
    const bogus = "row.doesNotExist" as PdfStringKey;
    for (const locale of PDF_LOCALES) expect(PDF_T[locale].t(bogus)).toBe("");
  });

  it("keeps WOF untranslated — it is an internal document code", () => {
    for (const locale of PDF_LOCALES) expect(PDF_T[locale].t("meta.wof")).toBe("WOF");
  });
});

describe("interpolation", () => {
  it("substitutes named placeholders", () => {
    expect(PDF_T.en.t("confirm.body", { company: "Turkcure" })).toContain("organized by Turkcure.");
    expect(PDF_T.es.t("confirm.body", { company: "Turkcure" })).toContain(
      "organizados por Turkcure."
    );
    expect(PDF_T.es.t("footer.page", { page: 2, total: 4 })).toBe("Página 2 de 4");
  });

  it("leaves a gap rather than a visible {placeholder} when a param is missing", () => {
    expect(PDF_T.en.t("footer.page", { page: 1 })).toBe("Page 1 of ");
  });
});

describe("pluralization", () => {
  it("uses the one/other forms English and Spanish share", () => {
    expect(PDF_T.en.plural("value.nights", 1)).toBe("1 night");
    expect(PDF_T.en.plural("value.nights", 2)).toBe("2 nights");
    // 0 is plural in both languages.
    expect(PDF_T.en.plural("value.nights", 0)).toBe("0 nights");
    expect(PDF_T.es.plural("value.nights", 1)).toBe("1 noche");
    expect(PDF_T.es.plural("value.nights", 3)).toBe("3 noches");
    expect(PDF_T.es.plural("value.nights", 0)).toBe("0 noches");
  });

  it("pluralizes the hospital-stay and treatment-count phrases", () => {
    expect(PDF_T.en.plural("value.hospitalStay", 1)).toBe("1 night accommodation included");
    expect(PDF_T.es.plural("value.hospitalStay", 2)).toBe("Alojamiento incluido: 2 noches");
    expect(PDF_T.es.plural("cover.treatments", 1)).toBe("1 tratamiento");
    expect(PDF_T.es.plural("cover.treatments", 3)).toBe("3 tratamientos");
  });
});

describe("numbers and money", () => {
  it("groups English exactly as the previous hardcoded en-US did", () => {
    expect(PDF_T.en.num(1500)).toBe("1,500");
    expect(PDF_T.en.num(1500.5)).toBe("1,500.5");
    expect(PDF_T.en.money(1000, "Euros")).toBe("1,000 Euros");
  });

  it("groups Spanish the Spanish way", () => {
    // Spanish sets CLDR minimumGroupingDigits=2, so four digits are NOT
    // grouped — this is correct es-ES typography, not a missing separator.
    expect(PDF_T.es.num(1500)).toBe("1500");
    expect(PDF_T.es.num(9999)).toBe("9999");
    // Grouping starts at five digits.
    expect(PDF_T.es.num(15000)).toBe("15.000");
    expect(PDF_T.es.num(123456.78)).toBe("123.456,78");
    // The decimal comma is the small-ICU canary: on a Node build without full
    // ICU, es-ES silently formats as en-US and this assertion catches it.
    expect(PDF_T.es.num(1500.5)).toBe("1500,5");
    expect(PDF_T.es.money(15000, "Euros")).toBe("15.000 Euros");
  });

  it("names EUR and passes other codes through in both locales", () => {
    for (const locale of PDF_LOCALES) {
      expect(PDF_T[locale].currencyWord("EUR")).toBe("Euros");
      expect(PDF_T[locale].currencyWord("USD")).toBe("USD");
      expect(PDF_T[locale].currencyWord("GBP")).toBe("GBP");
    }
  });
});

describe("makePdfT", () => {
  it("reports its own locale", () => {
    for (const locale of PDF_LOCALES) expect(makePdfT(locale as PdfLocale).locale).toBe(locale);
  });
});
