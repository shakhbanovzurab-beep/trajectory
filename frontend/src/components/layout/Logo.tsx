import { useTranslation } from "react-i18next";

interface LogoProps {
  className?: string;
  size?: "sm" | "md" | "lg";
}

const SIZE: Record<NonNullable<LogoProps["size"]>, string> = {
  sm: "text-base",
  md: "text-lg",
  lg: "text-2xl",
};

export default function Logo({ className = "", size = "md" }: LogoProps) {
  const { t } = useTranslation();
  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <span aria-hidden className="grid h-7 w-7 place-items-center rounded-md bg-primary text-primary-foreground">
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M2 13 L8 3 L14 13" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx="8" cy="3" r="1.5" fill="currentColor" />
        </svg>
      </span>
      <span className={`font-semibold ${SIZE[size]}`}>{t("brand.name")}</span>
    </div>
  );
}
