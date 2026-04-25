import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import type { VacancyRecommendation } from "@/types/api";

const QUERY_KEY = ["me", "recommendations"];

export function RecommendationsPanel() {
  const { t } = useTranslation();
  const list = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => api.get<VacancyRecommendation[]>("/api/me/recommendations?limit=5"),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" />
          {t("recommendations.title")}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{t("recommendations.subtitle")}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {list.isLoading && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
        {list.data && list.data.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("recommendations.empty")}</p>
        )}
        {list.data?.map((rec) => (
          <Link
            key={rec.vacancy.id}
            to={`/student/vacancies/${rec.vacancy.id}`}
            className="block rounded-md border border-border p-3 transition-colors hover:border-primary"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{rec.vacancy.title}</p>
                <p className="text-xs text-muted-foreground">{rec.vacancy.employer_name}</p>
              </div>
              <ScoreBadge value={rec.score} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {rec.components.skills > 0 && (
                <Badge variant="secondary" className="text-[10px]">
                  {t("recommendations.skills")}: {Math.round(rec.components.skills * 100)}%
                </Badge>
              )}
              {rec.components.direction > 0 && (
                <Badge variant="secondary" className="text-[10px]">
                  {t("recommendations.direction")}
                </Badge>
              )}
              {rec.components.course > 0 && (
                <Badge variant="secondary" className="text-[10px]">
                  {t("recommendations.course")}
                </Badge>
              )}
            </div>
          </Link>
        ))}
        {list.data && list.data.length > 0 && (
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link to="/student/vacancies">{t("recommendations.viewAll")}</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function ScoreBadge({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const variant: "default" | "secondary" = pct >= 50 ? "default" : "secondary";
  return (
    <Badge variant={variant} className="shrink-0 text-[11px]">
      {pct}%
    </Badge>
  );
}
