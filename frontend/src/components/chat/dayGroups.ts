interface DayGroup<T> {
  date: string;
  label: string;
  items: T[];
}

interface HasCreatedAt {
  created_at: string;
}

export function groupByDay<T extends HasCreatedAt>(items: T[]): DayGroup<T>[] {
  const out: DayGroup<T>[] = [];
  for (const item of items) {
    const d = new Date(item.created_at);
    const key = d.toISOString().slice(0, 10);
    const last = out[out.length - 1];
    if (last?.date === key) {
      last.items.push(item);
      continue;
    }
    out.push({ date: key, label: formatDayLabel(d), items: [item] });
  }
  return out;
}

function formatDayLabel(d: Date): string {
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return "Сегодня";
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Вчера";
  return d.toLocaleDateString("ru", { day: "numeric", month: "long" });
}
