import { NextResponse } from "next/server";
import React from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { createClient, getProfile } from "@/lib/supabase/server";
import { getOrganization } from "@/lib/data/org";
import { fmtDate, PdfHeader, PdfFooter, makePdfCtx, renderThemedPdf, withSafeLogo } from "@/lib/pdf/common";
import { orgToPdfTheme, DEFAULT_PDF_THEME } from "@/lib/pdf/theme";
import { parsePdfLocale } from "@/lib/pdf/strings";
import {
  loadCasesData,
  pdfFilenameHeaders,
  CaseCover,
  CaseDivider,
  PatientInfoSection,
  CaseBody,
  CompanySection,
  ConfirmationBlock,
} from "@/lib/pdf/case-doc";

export const runtime = "nodejs";

/** Renders slowly and is operator-triggered; cap it so a hand-edited URL can't tie up the renderer. */
const MAX_CASES = 20;

/**
 * Several of one patient's cases in a single document: a cover per case, then
 * one flowing body where the patient-level material (identity, company,
 * confirmation) is stated once and each case contributes its own numbered
 * sections (2.1, 3.1, …).
 *
 * A GET with a comma-separated `cases` param, so the download stays a plain
 * <a download> like the single-case route — no blob plumbing on the client.
 */
export async function GET(request: Request) {
  const profile = await getProfile();
  if (!profile || !profile.active) return new NextResponse("Unauthorized", { status: 401 });

  const raw = new URL(request.url).searchParams.get("cases") ?? "";
  // Dedupe: a repeated id would otherwise render the same case twice.
  const caseIds = [...new Set(raw.split(",").map((v) => v.trim()).filter(Boolean))];
  if (caseIds.length === 0) return new NextResponse("No cases selected", { status: 400 });
  if (caseIds.length > MAX_CASES)
    return new NextResponse(`Select at most ${MAX_CASES} cases`, { status: 400 });

  // Parsed once and shared by the data layer and the render context.
  const locale = parsePdfLocale(new URL(request.url).searchParams.get("lang"));

  const supabase = await createClient();
  // Returns null if any id is missing or the ids span more than one patient —
  // RLS gates access, but this is what stops a hand-crafted URL splicing two
  // patients' cases under a single "Prepared for" name.
  const [loaded, org] = await Promise.all([
    loadCasesData(supabase, caseIds, locale),
    getOrganization(profile.org_id),
  ]);
  // Route handlers bypass the app layout's suspension redirect — enforce the
  // org lockout here too.
  if (org && !org.active) return new NextResponse("Unauthorized", { status: 401 });
  if (!loaded) return new NextResponse("Not found", { status: 404 });
  const { cases, patient, imageUrls } = loaded;

  const ctx = makePdfCtx(
    await withSafeLogo(org ? orgToPdfTheme(org) : DEFAULT_PDF_THEME),
    locale
  );
  const s = ctx.styles;
  const t = ctx.t;
  const issued = fmtDate(new Date().toISOString());

  const doc = (
    <Document title={`${org?.name ?? "TurkCure"} — ${patient.full_name}`}>
      {/* One cover for the whole document, listing every treatment it covers. */}
      <CaseCover data={cases[0]} others={cases.slice(1)} patientName={patient.full_name} />

      <Page size="A4" style={s.page}>
        <PdfHeader
          accent="gold"
          title={<Text style={s.docTitle}>{t.t("doc.headerTitle")}</Text>}
          meta={`${t.t("meta.wof")}  ·  ${t.t("meta.issued")} ${issued}  ·  ${t.plural("meta.cases", cases.length)}`}
        />

        <PatientInfoSection patient={patient} number={1} />

        {cases.map((c, i) => (
          <View key={c.caseId}>
            {/* Each treatment starts on its own page behind a loud header — with
                a single cover, this is what separates one case from the next. */}
            <CaseDivider data={c} index={i + 1} total={cases.length} breakBefore />
            <CaseBody data={c} imageUrls={imageUrls} sectionPrefix={i + 2} />
          </View>
        ))}

        <CompanySection patient={patient} number={cases.length + 2} />
        <ConfirmationBlock />

        <PdfFooter />
      </Page>
    </Document>
  );

  try {
    const buffer = await renderThemedPdf(ctx, doc);
    return new NextResponse(new Uint8Array(buffer), {
      headers: pdfFilenameHeaders(patient.full_name),
    });
  } catch (e) {
    console.error("Combined PDF render failed", e);
    return new NextResponse("Failed to generate PDF", { status: 500 });
  }
}
