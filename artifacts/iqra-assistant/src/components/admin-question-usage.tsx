import { useGetAdminQuestionUsage } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const SOURCE_LABELS: Record<string, string> = {
  trial: "Free trial",
  daily: "Free daily",
  guest: "Visitors (no account)",
  pack: "Question packs",
  donor: "Past donors",
  admin: "Admins",
  voice: "Voice calls",
};

/** Questions asked this month, by how they were paid for, and the average answer cost over the last 24 hours. */
export function AdminQuestionUsage() {
  const { data } = useGetAdminQuestionUsage();
  if (!data) return null;
  const total = data.rows.reduce((sum, row) => sum + row.questions, 0);

  return (
    <Card data-testid="admin-question-usage">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">Questions this month ({data.month})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <span className="text-2xl font-bold tabular-nums">{total.toLocaleString()}</span>
          <span className="text-sm text-muted-foreground">
            {data.last24hAvgCostUsd == null
              ? "No answers in the last 24 hours"
              : `about $${data.last24hAvgCostUsd.toFixed(3)} per answer on average in the last 24 hours (${data.last24hAnswers.toLocaleString()} answers; the Anthropic bill is exact)`}
          </span>
        </div>
        {data.rows.length > 0 && (
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1 text-sm">
            {data.rows.map((row) => (
              <li key={`${row.source}-${row.tier}`} className="flex justify-between gap-4">
                <span className="text-muted-foreground">
                  {SOURCE_LABELS[row.source] ?? row.source} · {row.tier === "haiku" ? "Haiku" : "Sonnet"}
                </span>
                <span className="tabular-nums">{row.questions.toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
