"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PopoverLayer, isInsidePopover } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PDF_LOCALES, PDF_LOCALE_LABEL, parsePdfLocale, type PdfLocale } from "@/lib/pdf/strings";

const STORAGE_KEY = "tc:pdf-lang";

/**
 * The language the next PDF download should print in.
 *
 * Remembered per browser: a clinic that mostly serves one language should not
 * re-pick it on every download. Adopted in a mount effect — these views are
 * SSR'd, so reading storage during the first render would mismatch hydration
 * (same reason as the dashboard period).
 */
export function usePdfLanguage(): [PdfLocale, (l: PdfLocale) => void] {
  const [lang, setLang] = React.useState<PdfLocale>("en");
  React.useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) setLang(parsePdfLocale(stored));
    } catch {
      // storage unavailable — English for this visit
    }
  }, []);
  const pick = React.useCallback((next: PdfLocale) => {
    setLang(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore — the choice still applies to this download
    }
  }, []);
  return [lang, pick];
}

/** `?lang=` for a download URL. Empty for English, so every English URL in the
 *  app stays exactly what it was before this feature existed. */
export function pdfLangQuery(lang: PdfLocale, separator: "?" | "&" = "?"): string {
  return lang === "en" ? "" : `${separator}lang=${lang}`;
}

/**
 * Download button with a language caret: one click downloads in the current
 * language, the caret switches it. A split control rather than a dialog so the
 * common case stays a single click on a plain `<a download>`.
 */
export function PdfDownloadSplit({
  href,
  lang,
  onLangChange,
  children,
  variant = "secondary",
}: {
  /** URL without a lang param — the caller appends `pdfLangQuery`. */
  href: (lang: PdfLocale) => string;
  lang: PdfLocale;
  onLangChange: (l: PdfLocale) => void;
  children: React.ReactNode;
  variant?: "primary" | "secondary";
}) {
  const [open, setOpen] = React.useState(false);
  const anchorRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      const target = e.target as Node;
      if (anchorRef.current?.contains(target)) return;
      if (isInsidePopover(target, anchorRef.current)) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={anchorRef} className="relative inline-flex">
      <a href={href(lang)} download className="inline-flex">
        <Button variant={variant} className="rounded-r-none">
          {children}
          {lang !== "en" && (
            <span className="text-xs opacity-70">· {PDF_LOCALE_LABEL[lang]}</span>
          )}
        </Button>
      </a>
      <Button
        variant={variant}
        aria-label="PDF language"
        aria-haspopup="listbox"
        aria-expanded={open}
        className="rounded-l-none border-l border-border px-2"
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronDown className="size-4" />
      </Button>
      {open && (
        <PopoverLayer anchorRef={anchorRef} className="min-w-40 p-1">
          <ul role="listbox">
            {PDF_LOCALES.map((l) => (
              <li key={l}>
                <button
                  type="button"
                  role="option"
                  aria-selected={l === lang}
                  onClick={() => {
                    onLangChange(l);
                    setOpen(false);
                  }}
                  className={cn(
                    "w-full cursor-pointer rounded-md px-3 py-2 text-left text-sm hover:bg-surface-hover",
                    l === lang && "font-medium text-primary"
                  )}
                >
                  {PDF_LOCALE_LABEL[l]}
                </button>
              </li>
            ))}
          </ul>
        </PopoverLayer>
      )}
    </div>
  );
}
