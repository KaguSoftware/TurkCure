import { notFound } from "next/navigation";
import { createClient, requireProfile } from "@/lib/supabase/server";
import { getOrganization } from "@/lib/data/org";
import { loadCaseData } from "@/lib/pdf/case-doc";
import { buildCaseDoc } from "@/lib/documents/buildCaseDoc";
import { getCaseDocument } from "@/lib/actions/case-documents";
import { DocumentEditorPage } from "@/components/documents/DocumentEditorPage";
import { orgToPdfTheme, orgToDocVars, DEFAULT_PDF_THEME } from "@/lib/pdf/theme";
import { parsePdfLocale } from "@/lib/pdf/strings";
import type { EditorDocJSON } from "@/lib/documents/blocks";

export default async function CaseDocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; caseId: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const { id, caseId } = await params;
  const profile = await requireProfile();
  const supabase = await createClient();

  const stored = await getCaseDocument(caseId);
  // A stored document's own language wins over ?lang=: buildCaseDoc freezes
  // pre-formatted strings into `content` and nothing parses them back, so every
  // rebuild path must reproduce the language the document was written in. The
  // URL only chooses the language for a document that does not exist yet.
  const storedLang = (stored?.source_data as { lang?: string } | null | undefined)?.lang;
  const locale = parsePdfLocale(storedLang ?? (await searchParams).lang);

  // The case data doubles as the seed for a new document and as the frozen
  // snapshot "reset to template" rebuilds from. The org rides along so the
  // seed and the client-side rebuilds carry this org's identity.
  const [loaded, org] = await Promise.all([
    loadCaseData(supabase, caseId, locale),
    getOrganization(profile.org_id),
  ]);
  if (!loaded) notFound();
  const { case: caseData, patient } = loaded;

  const theme = org ? orgToPdfTheme(org) : DEFAULT_PDF_THEME;
  const initialDoc =
    (stored?.content as EditorDocJSON | undefined) ??
    buildCaseDoc(caseData, patient, theme.company, locale);

  return (
    <DocumentEditorPage
      patientId={id}
      patientName={patient.full_name}
      caseId={caseId}
      initialDoc={initialDoc}
      // `lang` is written into source_data on the first insert (the action only
      // writes it then), which is what makes reset-to-template reproduce this
      // language rather than silently reverting to English.
      sourceData={{ case: caseData, patient, company: theme.company, lang: locale }}
      docVars={orgToDocVars(theme)}
      status={stored?.status ?? "draft"}
      isAdmin={profile.role === "admin"}
    />
  );
}
