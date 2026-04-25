import { Link } from "react-router-dom";

import Logo from "@/components/layout/Logo";

interface BrandHeaderProps {
  subtitle?: string;
  size?: "md" | "lg" | "xl";
}

export function BrandHeader({ subtitle, size = "lg" }: BrandHeaderProps) {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <Link to="/" aria-label="Траектория">
        <Logo size={size} className="text-foreground" />
      </Link>
      {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
    </div>
  );
}
