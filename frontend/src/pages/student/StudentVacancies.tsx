import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Briefcase, Search } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import type { Vacancy } from "@/types/api";

export default function StudentVacancies() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");

  const list = useQuery({
    queryKey: ["vacancies", query],
    queryFn: () =>
      api.get<Vacancy[]>(
        `/api/vacancies${query ? `?search=${encodeURIComponent(query)}` : ""}`,
      ),
  });

  return (
    <section className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <header>
        <h1 className="text-2xl font-semibold">{t("vacancies.feedTitle")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("vacancies.feedSubtitle")}</p>
      </header>

      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder={t("vacancies.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="pl-9"
        />
      </div>

      {list.isLoading && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
      {list.data && list.data.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <Briefcase className="h-10 w-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">{t("vacancies.feedEmpty")}</p>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {list.data?.map((v) => (
          <Link key={v.id} to={`/student/vacancies/${v.id}`} className="block">
            <Card className="h-full transition-colors hover:border-primary">
              <CardHeader>
                <CardTitle className="line-clamp-2">{v.title}</CardTitle>
                <p className="text-sm text-muted-foreground">{v.employer_name}</p>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="line-clamp-3 text-sm text-muted-foreground">
                  {v.description || v.tasks}
                </p>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  <Badge variant="secondary">{t(`vacancies.format.${v.format}`)}</Badge>
                  {v.paid && <Badge>{t("vacancies.paid")}</Badge>}
                  {v.places > 0 && (
                    <Badge variant="outline">
                      {v.places} {t("vacancies.places")}
                    </Badge>
                  )}
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </section>
  );
}
