import { useTranslation } from "react-i18next";

interface LegalCheckboxesProps {
  acceptLegal: boolean;
  acceptMarketing: boolean;
  onLegalChange: (value: boolean) => void;
  onMarketingChange: (value: boolean) => void;
}

export function LegalCheckboxes({
  acceptLegal,
  acceptMarketing,
  onLegalChange,
  onMarketingChange,
}: LegalCheckboxesProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3 text-[13px] text-muted-foreground">
      <ConsentCheckbox checked={acceptLegal} onChange={onLegalChange}>
        {t("auth.legalIntro")}
        <LegalLink href="/legal/privacy">{t("auth.legalLinkPrivacy")}</LegalLink>
        {t("auth.legalComma")}
        <LegalLink href="/legal/terms">{t("auth.legalLinkTerms")}</LegalLink>
        {t("auth.legalAndGive")}
        <LegalLink href="/legal/consent">{t("auth.legalLinkConsent")}</LegalLink>
        {t("auth.legalTail")}
      </ConsentCheckbox>
      <ConsentCheckbox checked={acceptMarketing} onChange={onMarketingChange}>
        {t("auth.legalMarketingIntro")}
        <LegalLink href="/legal/consent-marketing">{t("auth.legalMarketingLink")}</LegalLink>
        {t("auth.legalMarketingTail")}
      </ConsentCheckbox>
    </div>
  );
}

function LegalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="whitespace-nowrap font-medium text-primary hover:underline"
    >
      {children}
    </a>
  );
}

interface ConsentProps {
  checked: boolean;
  onChange: (value: boolean) => void;
  children: React.ReactNode;
}

function ConsentCheckbox({ checked, onChange, children }: ConsentProps) {
  return (
    <label className="group flex cursor-pointer items-start gap-2.5">
      <span className="relative mt-[3px] flex h-[18px] w-[18px] shrink-0 items-center justify-center">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span className="h-[18px] w-[18px] rounded-[5px] border-2 border-border bg-background transition-colors peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40" />
        <svg
          viewBox="0 0 20 20"
          className="pointer-events-none absolute h-3 w-3 text-primary-foreground opacity-0 transition-opacity peer-checked:opacity-100"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="4 10 8.5 14.5 16 6.5" />
        </svg>
      </span>
      <span className="leading-[1.5] text-justify [text-align-last:left] hyphens-auto">
        {children}
      </span>
    </label>
  );
}
