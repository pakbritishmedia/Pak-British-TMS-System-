"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, ImagePlus, Loader2, Plus, Trash2, X } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/field";
import { Textarea } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { Story } from "@/lib/validation/notes";
import { createStory, deleteStory } from "@/server/actions/stories";

const MAX_BYTES = 5 * 1024 * 1024;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const SLIDE_MS = 6000;

type Person = { userId: string; name: string; stories: Story[] };

const initialsOf = (name: string) => name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();

/** WhatsApp-style stories: one circle per person, tap to watch, "Your story" to post. */
export function StoriesRail({ stories, me, myName, canModerate }: { stories: Story[]; me: string; myName: string; canModerate: boolean }) {
  const people: Person[] = [];
  for (const s of stories) {
    const p = people.find((x) => x.userId === s.user_id);
    if (p) p.stories.push(s);
    else people.push({ userId: s.user_id, name: s.author, stories: [s] });
  }
  // Mine first, then the most recent poster first.
  people.sort((a, b) => (a.userId === me ? -1 : b.userId === me ? 1 : b.stories.at(-1)!.created_at.localeCompare(a.stories.at(-1)!.created_at)));
  const mine = people.find((p) => p.userId === me);
  const others = people.filter((p) => p.userId !== me);

  const [viewing, setViewing] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const order = mine ? [mine, ...others] : others;

  return (
    <section aria-label="Stories" className="mb-5 rounded-2xl border border-line bg-surface p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink">Stories</h2>
        <span className="text-xs text-ink-subtle">Disappear after 24 hours</span>
      </div>
      <ul className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-1">
        <li className="shrink-0">
          <button
            type="button"
            onClick={() => (mine ? setViewing(0) : setAdding(true))}
            className="flex w-16 flex-col items-center gap-1.5 text-center"
          >
            <span className={cn("relative flex size-16 items-center justify-center rounded-full p-[3px]", mine ? "bg-gradient-to-tr from-brand-600 to-gold-400" : "bg-line")}>
              <span className="flex size-full items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700 ring-2 ring-surface">{initialsOf(myName)}</span>
              {!mine ? (
                <span className="absolute -right-0.5 -bottom-0.5 flex size-6 items-center justify-center rounded-full bg-brand-600 text-white ring-2 ring-surface">
                  <Plus className="size-3.5" strokeWidth={3} aria-hidden />
                </span>
              ) : null}
            </span>
            <span className="w-full truncate text-xs text-ink">{mine ? "My story" : "Add story"}</span>
          </button>
        </li>
        {others.map((p) => (
          <li key={p.userId} className="shrink-0">
            <button type="button" onClick={() => setViewing(order.indexOf(p))} className="flex w-16 flex-col items-center gap-1.5 text-center">
              <span className="flex size-16 items-center justify-center rounded-full bg-gradient-to-tr from-brand-600 to-gold-400 p-[3px]">
                {p.stories.at(-1)?.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived private URL
                  <img src={p.stories.at(-1)!.image_url!} alt="" className="size-full rounded-full object-cover ring-2 ring-surface" />
                ) : (
                  <span className="flex size-full items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700 ring-2 ring-surface">{initialsOf(p.name)}</span>
                )}
              </span>
              <span className="w-full truncate text-xs text-ink">{p.name.split(" ")[0]}</span>
            </button>
          </li>
        ))}
        {!others.length ? <li className="self-center pl-1 text-sm text-ink-subtle">No stories from colleagues yet.</li> : null}
      </ul>

      {viewing !== null && order[viewing] ? (
        <StoryViewer
          people={order}
          start={viewing}
          me={me}
          canModerate={canModerate}
          onClose={() => setViewing(null)}
          onAdd={() => {
            setViewing(null);
            setAdding(true);
          }}
        />
      ) : null}
      {adding ? <AddStory me={me} onClose={() => setAdding(false)} /> : null}
    </section>
  );
}

function StoryViewer({
  people,
  start,
  me,
  canModerate,
  onClose,
  onAdd,
}: {
  people: Person[];
  start: number;
  me: string;
  canModerate: boolean;
  onClose: () => void;
  onAdd: () => void;
}) {
  const router = useRouter();
  const [pos, setPos] = useState({ person: start, story: 0 });
  const [paused, setPaused] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const person = people[pos.person];
  const story = person?.stories[pos.story];

  const next = useCallback(() => {
    setPos((p) => {
      if (p.story + 1 < people[p.person].stories.length) return { person: p.person, story: p.story + 1 };
      if (p.person + 1 < people.length) return { person: p.person + 1, story: 0 };
      onClose();
      return p;
    });
  }, [people, onClose]);
  const prev = () =>
    setPos((p) => (p.story > 0 ? { person: p.person, story: p.story - 1 } : p.person > 0 ? { person: p.person - 1, story: 0 } : p));

  useEffect(() => {
    if (paused) return;
    const t = window.setTimeout(next, SLIDE_MS);
    return () => window.clearTimeout(t);
  }, [pos, paused, next]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!person || !story) return null;
  const canDelete = story.user_id === me || canModerate;

  return (
    <div role="dialog" aria-modal="true" aria-label={`${person.name}'s story`} className="fixed inset-0 z-[60] flex items-center justify-center bg-black">
      <div className="relative flex h-full w-full max-w-md flex-col">
        <div className="flex gap-1 px-3 pt-3" aria-hidden>
          {person.stories.map((s, i) => (
            <span key={s.id} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/30">
              <span
                className={cn("block h-full bg-white", i < pos.story ? "w-full" : i === pos.story ? (paused ? "w-1/2" : "story-progress") : "w-0")}
                style={i === pos.story && !paused ? { animationDuration: `${SLIDE_MS}ms` } : undefined}
                key={`${pos.person}-${pos.story}-${paused}`}
              />
            </span>
          ))}
        </div>
        <div className="flex items-center gap-3 px-4 py-3 text-white">
          <span className="flex size-9 items-center justify-center rounded-full bg-white/15 text-xs font-semibold">{initialsOf(person.name)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{story.user_id === me ? "My story" : person.name}</p>
            <p className="text-xs text-white/70">{story.ago}</p>
          </div>
          {story.user_id === me ? (
            <button type="button" onClick={onAdd} className="rounded-full p-2 hover:bg-white/10" aria-label="Add another story">
              <Plus className="size-5" aria-hidden />
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  setPaused(true);
                  const r = await deleteStory(story.id);
                  if (!r.ok) return setError(r.error);
                  onClose();
                  router.refresh();
                })
              }
              className="rounded-full p-2 hover:bg-white/10"
              aria-label="Remove this story"
            >
              {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Trash2 className="size-5" aria-hidden />}
            </button>
          ) : null}
          <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-white/10" aria-label="Close">
            <X className="size-5" aria-hidden />
          </button>
        </div>

        <div
          className="relative flex flex-1 items-center justify-center overflow-hidden"
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => setPaused(false)}
          onPointerLeave={() => setPaused(false)}
        >
          {story.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived private URL
            <img src={story.image_url} alt={story.caption ?? `Photo from ${person.name}`} className="max-h-full w-full object-contain" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-700 via-brand-600 to-gold-500 p-8">
              <p className="text-center text-2xl font-semibold leading-snug whitespace-pre-line text-white">{story.caption}</p>
            </div>
          )}
          <button type="button" onClick={prev} className="absolute inset-y-0 left-0 w-1/3" aria-label="Previous story">
            <ChevronLeft className="ml-2 hidden size-7 text-white/70 sm:block" aria-hidden />
          </button>
          <button type="button" onClick={next} className="absolute inset-y-0 right-0 flex w-1/3 items-center justify-end" aria-label="Next story">
            <ChevronRight className="mr-2 hidden size-7 text-white/70 sm:block" aria-hidden />
          </button>
        </div>
        {story.image_url && story.caption ? (
          <p className="bg-black/60 px-5 py-4 text-center text-[15px] whitespace-pre-line text-white">{story.caption}</p>
        ) : null}
        {error ? <div className="p-3"><Alert tone="danger">{error}</Alert></div> : null}
      </div>
    </div>
  );
}

function AddStory({ me, onClose }: { me: string; onClose: () => void }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string>();
  const [caption, setCaption] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const pick = (f: File | undefined) => {
    setError(undefined);
    if (!f) return;
    if (!EXT[f.type]) return setError("Choose a JPG, PNG, WebP or GIF photo.");
    if (f.size > MAX_BYTES) return setError("Choose a photo under 5 MB.");
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const post = () =>
    startTransition(async () => {
      setError(undefined);
      if (!file && !caption.trim()) return setError("Add a photo or write something.");
      let imagePath = "";
      if (file) {
        imagePath = `${me}/${crypto.randomUUID()}.${EXT[file.type]}`;
        const { error: upErr } = await createClient().storage.from("status-stories").upload(imagePath, file, { contentType: file.type, upsert: false });
        if (upErr) return setError("The photo could not be uploaded. Check your connection and try again.");
      }
      const r = await createStory({ caption, imagePath });
      if (!r.ok) return setError(r.error);
      onClose();
      router.refresh();
    });

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="add-story-title" className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 sm:items-center">
      <div className="w-full max-w-md rounded-t-3xl bg-surface p-5 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="add-story-title" className="text-base font-semibold text-ink">New story</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-ink-muted hover:bg-canvas" aria-label="Close">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} aria-label="Choose a photo" />
        {preview ? (
          <div className="relative mb-4 overflow-hidden rounded-2xl bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
            <img src={preview} alt="Selected photo" className="max-h-72 w-full object-contain" />
            <button
              type="button"
              onClick={() => {
                setFile(null);
                setPreview(undefined);
              }}
              className="absolute top-2 right-2 rounded-full bg-black/60 p-1.5 text-white"
              aria-label="Remove photo"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="mb-4 flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-line px-4 py-8 text-ink-muted hover:border-brand-600 hover:text-brand-700"
          >
            <ImagePlus className="size-8" aria-hidden />
            <span className="text-sm font-medium">Add a photo</span>
            <span className="text-xs text-ink-subtle">Optional · up to 5 MB</span>
          </button>
        )}
        <Label htmlFor="story-caption">{preview ? "Caption (optional)" : "What's happening?"}</Label>
        <Textarea id="story-caption" rows={3} maxLength={500} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="e.g. Setting up our stall at the education expo" />
        <p className="mt-1.5 text-xs text-ink-subtle">Your colleagues and the Super Admin can see it for 24 hours.</p>
        {error ? <div className="mt-3"><Alert tone="danger">{error}</Alert></div> : null}
        <Button type="button" onClick={post} disabled={pending} className="mt-4 w-full">
          {pending ? "Posting…" : "Post story"}
        </Button>
      </div>
    </div>
  );
}
