import { Briefcase, Clock, ExternalLink, MapPin } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";

const VACANCY_TAG = "__VACANCY__";
const FILE_TAG = "__FILE__";

interface InlineVacancyData {
  vacancy_id: number;
  title: string;
  company?: string;
  area?: string;
  period?: string;
}

interface InlineFileData {
  url: string;
  name: string;
  size?: number;
}

export function decodeVacancy(body: string): InlineVacancyData | null {
  if (!body.startsWith(VACANCY_TAG)) return null;
  try {
    return JSON.parse(body.slice(VACANCY_TAG.length)) as InlineVacancyData;
  } catch {
    return null;
  }
}

export function decodeFile(body: string): InlineFileData | null {
  if (!body.startsWith(FILE_TAG)) return null;
  try {
    return JSON.parse(body.slice(FILE_TAG.length)) as InlineFileData;
  } catch {
    return null;
  }
}

interface VacancyCardProps {
  data: InlineVacancyData;
}

export function VacancyCard({ data }: VacancyCardProps) {
  const { t } = useTranslation();
  return (
    <div className="mt-1 w-72 max-w-full rounded-xl border border-border bg-background/60 p-3">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
          <Briefcase className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-semibold leading-tight">{data.title}</p>
          {data.company && (
            <p className="truncate text-xs text-muted-foreground">{data.company}</p>
          )}
          <div className="mt-1.5 flex items-center gap-3 text-[11px] text-muted-foreground">
            {data.area && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                {data.area}
              </span>
            )}
            {data.period && (
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" />
                {data.period}
              </span>
            )}
          </div>
        </div>
      </div>
      <Button asChild variant="outline" size="sm" className="mt-3 w-full">
        <Link to={`/student/vacancies/${data.vacancy_id}`}>
          <ExternalLink className="mr-2 h-3.5 w-3.5" />
          {t("chat.openVacancy")}
        </Link>
      </Button>
    </div>
  );
}

interface FileCardProps {
  data: InlineFileData;
}

function formatSize(bytes?: number): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function FileCard({ data }: FileCardProps) {
  return (
    <a
      href={data.url}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-1 inline-flex w-72 max-w-full items-center gap-3 rounded-xl border border-border bg-background/60 p-3 transition-colors hover:bg-accent/40"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary text-secondary-foreground">
        📄
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{data.name}</span>
        <span className="block text-xs text-muted-foreground">{formatSize(data.size)}</span>
      </span>
    </a>
  );
}
