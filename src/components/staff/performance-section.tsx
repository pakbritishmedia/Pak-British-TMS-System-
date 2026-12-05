import { Card, CardHeader } from "@/components/ui/card";
import type { WeekStat } from "@/lib/data/staff";
import { PunctualityChart, TaskPerformanceChart } from "./performance-charts";

/** The two performance cards: task work, and punctuality with behaviour. */
export function PerformanceSection({ weeks, action }: { weeks: WeekStat[] | null; action?: React.ReactNode }) {
  if (!weeks) return null;
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader title="Task performance" description="Completed tasks per week, with on-time share and seniors' ratings." action={action} />
        <div className="p-5"><TaskPerformanceChart weeks={weeks} /></div>
      </Card>
      <Card>
        <CardHeader title="Punctuality and behaviour" description="Check-in times against working hours, and the daily behaviour rating." />
        <div className="p-5"><PunctualityChart weeks={weeks} /></div>
      </Card>
    </div>
  );
}
