import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Download, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppStore } from "@/lib/store";
import type { FileItem } from "@/types/api";

const QUERY_KEY = ["me", "files"];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function listFiles(token: string | null): Promise<FileItem[]> {
  const response = await fetch("/api/me/files", {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error("Не удалось загрузить список файлов");
  return response.json();
}

async function uploadFile(token: string | null, file: File): Promise<FileItem> {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch("/api/me/files/upload", {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data?.detail || "Ошибка загрузки");
  }
  return response.json();
}

async function deleteFile(token: string | null, key: string): Promise<void> {
  const response = await fetch(`/api/me/files/${encodeURIComponent(key)}`, {
    method: "DELETE",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error("Не удалось удалить файл");
}

export function FilesPanel() {
  const { t } = useTranslation();
  const accessToken = useAppStore((s) => s.accessToken);
  const inputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);

  const filesQuery = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => listFiles(accessToken),
    enabled: !!accessToken,
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => uploadFile(accessToken, file),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      toast.success(t("files.uploaded"));
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (key: string) => deleteFile(accessToken, key),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setPending(true);
    try {
      for (const file of Array.from(files)) {
        await uploadMutation.mutateAsync(file);
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>{t("files.title")}</CardTitle>
        <Button
          size="sm"
          onClick={() => inputRef.current?.click()}
          disabled={pending || uploadMutation.isPending}
        >
          <Upload className="mr-2 h-4 w-4" />
          {t("files.upload")}
        </Button>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
      </CardHeader>
      <CardContent>
        {filesQuery.isLoading && <p className="text-sm text-muted-foreground">{t("common.loading")}</p>}
        {filesQuery.isError && (
          <p className="text-sm text-destructive">{(filesQuery.error as Error).message}</p>
        )}
        {filesQuery.data && filesQuery.data.length === 0 && (
          <p className="text-sm text-muted-foreground">{t("files.empty")}</p>
        )}
        {filesQuery.data && filesQuery.data.length > 0 && (
          <ul className="divide-y divide-border">
            {filesQuery.data.map((file) => {
              const filename = file.key.split("/").pop() ?? file.key;
              return (
                <li key={file.key} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{filename}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatBytes(file.size)} ·{" "}
                      {new Date(file.last_modified).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button asChild variant="ghost" size="icon" title={t("files.download")}>
                      <a href={file.url} target="_blank" rel="noopener noreferrer">
                        <Download className="h-4 w-4" />
                      </a>
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteMutation.mutate(file.key)}
                      title={t("files.delete")}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
