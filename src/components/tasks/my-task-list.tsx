"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn, formatDateTime, isPast } from "@/lib/utils";
import { PRIORITY_LABELS, PRIORITY_TONES, STATUS_LABELS, STATUS_TONES, type TaskPriority, type TaskStatus } from "@/lib/validation/tasks";
import { reorderMyTasks } from "@/server/actions/tasks";

export type MyTask = { id: string; title: string; status: TaskStatus; priority: TaskPriority; dueAt: string | null; company: string };

/** The employee's open tasks in their own priority order. Drag rows, or use the arrow buttons. */
export function MyTaskList({ tasks: initial }: { tasks: MyTask[] }) {
  const [tasks, setTasks] = useState(initial);
  const [dragging, setDragging] = useState<string>();
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState("");
  const [, startTransition] = useTransition();

  const save = (next: MyTask[], moved?: MyTask) => {
    const before = tasks;
    setTasks(next);
    setError(undefined);
    startTransition(async () => {
      const r = await reorderMyTasks(next.map((t) => t.id));
      if (!r.ok) {
        setTasks(before);
        setError(r.error);
      } else if (moved) setStatus(`${moved.title} moved to position ${next.indexOf(moved) + 1} of ${next.length}.`);
    });
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= tasks.length || from === to) return;
    const next = [...tasks];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    save(next, item);
  };

  return (
    <div>
      {error ? <p role="alert" className="mb-2 text-sm text-danger-600">Could not save the new order: {error}</p> : null}
      <p className="sr-only" aria-live="polite">{status}</p>
      <ol className="divide-y divide-line">
        {tasks.map((t, i) => {
          const overdue = isPast(t.dueAt);
          return (
            <li
              key={t.id}
              draggable
              onDragStart={(e) => {
                setDragging(t.id);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const from = tasks.findIndex((x) => x.id === dragging);
                if (from >= 0) move(from, i);
                setDragging(undefined);
              }}
              onDragEnd={() => setDragging(undefined)}
              className={cn("flex items-center gap-3 px-3 py-3 sm:px-5", dragging === t.id && "opacity-50")}
            >
              <GripVertical className="hidden size-4 shrink-0 cursor-grab text-ink-subtle sm:block" aria-hidden />
              <span className="w-6 shrink-0 text-center text-sm font-semibold text-ink-subtle">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <Link href={`/tasks/${t.id}`} className="block truncate font-medium text-ink hover:underline">{t.title}</Link>
                <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
                  <Badge tone={STATUS_TONES[t.status]}>{STATUS_LABELS[t.status]}</Badge>
                  <Badge tone={PRIORITY_TONES[t.priority]}>{PRIORITY_LABELS[t.priority]}</Badge>
                  <span className={overdue ? "font-medium text-danger-600" : undefined}>
                    {t.dueAt ? `${overdue ? "Overdue · " : "Due "}${formatDateTime(t.dueAt)}` : "No due date"}
                  </span>
                  <span>{t.company}</span>
                </span>
              </div>
              <div className="flex shrink-0 flex-col">
                <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} className="rounded p-1 text-ink-subtle hover:bg-canvas hover:text-ink disabled:opacity-30" aria-label={`Move ${t.title} up`}>
                  <ChevronUp className="size-4" aria-hidden />
                </button>
                <button type="button" onClick={() => move(i, i + 1)} disabled={i === tasks.length - 1} className="rounded p-1 text-ink-subtle hover:bg-canvas hover:text-ink disabled:opacity-30" aria-label={`Move ${t.title} down`}>
                  <ChevronDown className="size-4" aria-hidden />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
