import { AnyPortalShell, requirePortalUser } from "@/components/shell/any-portal-shell";
import { PageHeader } from "@/components/shell/portal-shell";
import { PerformanceSection } from "@/components/staff/performance-section";
import { Stars } from "@/components/staff/star-rating";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Label } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { loadPerformance, loadSettings, peopleOptions } from "@/lib/data/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export const metadata = { title: "Performance" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RANGES = [4, 8, 12, 26];

export default async function PerformancePage({ searchParams }: PageProps<"/performance">) {
  const { ctx, role } = await requirePortalUser();
  const sp = await searchParams;
  const requested = typeof sp.user === "string" && UUID.test(sp.user) ? sp.user : ctx.userId;
  const weeksParam = Number(sp.weeks);
  const weeks = RANGES.includes(weeksParam) ? weeksParam : 8;
  const supabase = await createClient();
  const isManager = role !== "employee";
  const [settings, people] = await Promise.all([loadSettings(supabase), isManager ? peopleOptions(supabase) : Promise.resolve([])]);
  const self = requested === ctx.userId;
  const hiddenForSelf = self && !isManager && settings && !settings.employees_see_performance;

  const [stats, person, rated] = await Promise.all([
    hiddenForSelf ? Promise.resolve(null) : loadPerformance(supabase, requested, weeks),
    supabase.from("profiles").select("full_name, email").eq("id", requested).maybeSingle(),
    hiddenForSelf
      ? Promise.resolve({ data: [] })
      : supabase
          .from("task_assignees")
          .select("tasks!inner(id, title, rating, rating_note, rated_at, completed_at, due_at)")
          .eq("user_id", requested)
          .not("tasks.rating", "is", null)
          .order("rated_at", { ascending: false, referencedTable: "tasks" })
          .limit(10),
  ]);
  const name = person.data?.full_name || person.data?.email || "This person";
  const ratedTasks = ((rated.data ?? []) as unknown as { tasks: { id: string; title: string; rating: number; rating_note: string | null; rated_at: string } }[])
    .map((r) => r.tasks)
    .sort((a, b) => b.rated_at.localeCompare(a.rated_at));

  return (
    <AnyPortalShell ctx={ctx} role={role}>
      <PageHeader
        title={self ? "My performance" : `${name}: performance`}
        description="Task results and seniors' ratings, check-in punctuality and daily behaviour, week by week."
      />
      <form className="mb-6 flex flex-wrap items-end gap-3" method="get">
        {isManager ? (
          <div className="w-72">
            <Label htmlFor="perf-user">Person</Label>
            <Select id="perf-user" name="user" defaultValue={requested}>
              <option value={ctx.userId}>Me ({ctx.fullName})</option>
              {people.filter((p) => p.id !== ctx.userId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </div>
        ) : null}
        <div className="w-40">
          <Label htmlFor="perf-weeks">Period</Label>
          <Select id="perf-weeks" name="weeks" defaultValue={String(weeks)}>
            {RANGES.map((w) => <option key={w} value={w}>Last {w} weeks</option>)}
          </Select>
        </div>
        <Button type="submit" variant="secondary">Show</Button>
      </form>
      {hiddenForSelf ? (
        <Alert tone="info" title="Performance is shared by your senior">Your admin has turned off self-service performance views.</Alert>
      ) : stats ? (
        <>
          <PerformanceSection weeks={stats} />
          <Card className="mt-6">
            <CardHeader title="Latest rated tasks" />
            {ratedTasks.length === 0 ? (
              <EmptyState title="No rated tasks yet">Ratings appear when a senior approves a completed task.</EmptyState>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {ratedTasks.map((t) => (
                  <li key={t.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <span>
                      <a href={`/tasks/${t.id}`} className="font-medium text-ink hover:underline">{t.title}</a>
                      {t.rating_note ? <span className="block text-ink-muted">“{t.rating_note}”</span> : null}
                    </span>
                    <span className="flex items-center gap-3 text-xs text-ink-subtle">
                      <Stars value={t.rating} /> {formatDateTime(t.rated_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : (
        <Alert tone="danger" title="Not available">You cannot view this person&apos;s performance.</Alert>
      )}
    </AnyPortalShell>
  );
}
