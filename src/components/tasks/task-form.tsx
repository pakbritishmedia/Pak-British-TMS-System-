"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldError, FieldHint, Input, Label } from "@/components/ui/field";
import { Select, Textarea } from "@/components/ui/select";
import type { CompanyOption } from "@/components/forms/invite-form";
import type { AssigneeOption } from "@/lib/data/tasks";
import { PRIORITY_LABELS, TASK_PRIORITIES, taskSchema, type TaskInput } from "@/lib/validation/tasks";
import { createTask, updateTask } from "@/server/actions/tasks";

export function TaskForm({
  companies,
  people,
  initial,
  taskId,
  cancelHref,
}: {
  companies: CompanyOption[];
  people: AssigneeOption[];
  initial?: TaskInput;
  taskId?: string;
  cancelHref: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const editing = Boolean(taskId);
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<TaskInput>({
    resolver: zodResolver(taskSchema),
    defaultValues: initial ?? { companyId: companies.length === 1 ? companies[0].id : "", priority: "medium", assignees: [] },
  });
  const companyId = useWatch({ control, name: "companyId" });
  const departmentId = useWatch({ control, name: "departmentId" });
  const assignees = useWatch({ control, name: "assignees" }) ?? [];
  const departments = companies.find((c) => c.id === companyId)?.departments ?? [];
  const eligible = people.filter((p) => p.companyId === companyId && (!departmentId || p.departmentId === departmentId));
  const eligibleIds = new Set(eligible.map((p) => p.id));
  const selected = assignees.filter((id) => eligibleIds.has(id));

  const toggle = (id: string) =>
    setValue("assignees", selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id], { shouldDirty: true });

  const aria = (name: keyof TaskInput) => ({
    id: name,
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={handleSubmit((values) =>
        startTransition(async () => {
          setError(undefined);
          const payload = { ...values, assignees: selected };
          if (taskId) {
            const r = await updateTask({ ...payload, taskId });
            if (!r.ok) return setError(r.error);
            router.push(`/tasks/${taskId}`);
          } else {
            const r = await createTask(payload);
            if (!r.ok) return setError(r.error);
            router.push(`/tasks/${r.data?.id}`);
          }
        }),
      )}
    >
      {error ? <Alert tone="danger" title={editing ? "Could not save the task" : "Could not create the task"}>{error}</Alert> : null}
      {!editing ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="companyId">Company</Label>
            <Select {...aria("companyId")} {...register("companyId", { onChange: () => setValue("departmentId", "") })}>
              <option value="">Choose a company</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <FieldError id="companyId-error" message={errors.companyId?.message} />
          </div>
          <div>
            <Label htmlFor="departmentId">Department (optional)</Label>
            <Select {...aria("departmentId")} {...register("departmentId")} disabled={!departments.length}>
              <option value="">Whole company</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          </div>
        </div>
      ) : null}
      <div>
        <Label htmlFor="title">Title</Label>
        <Input {...aria("title")} {...register("title")} maxLength={200} />
        <FieldError id="title-error" message={errors.title?.message} />
      </div>
      <div>
        <Label htmlFor="description">Description (optional)</Label>
        <Textarea {...aria("description")} {...register("description")} rows={5} maxLength={10000} />
        <FieldError id="description-error" message={errors.description?.message} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="priority">Priority</Label>
          <Select {...aria("priority")} {...register("priority")}>
            {TASK_PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>)}
          </Select>
        </div>
        <div>
          <Label htmlFor="dueAt">Due (optional)</Label>
          <Input type="datetime-local" {...aria("dueAt")} {...register("dueAt")} />
          {errors.dueAt ? <FieldError id="dueAt-error" message={errors.dueAt.message} /> : <FieldHint id="dueAt-hint">Pakistan time</FieldHint>}
        </div>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Assign to</legend>
        {!companyId ? (
          <p className="text-sm text-ink-subtle">Choose a company first.</p>
        ) : eligible.length === 0 ? (
          <p className="text-sm text-ink-subtle">No employees in this {departmentId ? "department" : "company"} yet.</p>
        ) : (
          <ul className="max-h-64 divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {eligible.map((p) => (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-canvas">
                  <input type="checkbox" className="size-4 accent-brand-600" checked={selected.includes(p.id)} onChange={() => toggle(p.id)} />
                  {p.name}
                </label>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1.5 text-xs text-ink-subtle">{selected.length} selected</p>
        <FieldError id="assignees-error" message={errors.assignees?.message} />
      </fieldset>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {editing ? "Save changes" : "Create task"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => router.push(cancelHref)} disabled={pending}>Cancel</Button>
      </div>
    </form>
  );
}
