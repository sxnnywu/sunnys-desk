"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import {
  Check,
  Heart,
  Lightbulb,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Star,
  StickyNote,
  Trash2,
  X,
} from "lucide-react";
import type { Reading } from "../lib/extrasData";
import { TODAY } from "../lib/planner";
import {
  categories,
  cleanTag,
  flags,
  hasNotes,
  safeShelfUrl,
  statuses,
  tagKey,
  transitionDates,
  type CreateInput,
  type Patch,
} from "../lib/shelf";
import WhenField from "./WhenField";
import "./shelf-editor.css";

export const flagLabels = {
  favourite: "Favourite",
  revisit: "Revisit",
  pinned: "Pinned",
  contentInspiration: "Content inspiration",
  hasNotes: "Has notes",
};
const flagIcons = {
  favourite: Heart,
  revisit: RotateCcw,
  pinned: Pin,
  contentInspiration: Lightbulb,
  hasNotes: StickyNote,
};

export function FlagIcon({
  flag,
  size = 15,
}: {
  flag: keyof typeof flagLabels;
  size?: number;
}) {
  const Icon = flagIcons[flag];
  return <Icon size={size} aria-hidden />;
}

// Only make validated web addresses clickable. Keep adjacent punctuation
// outside the link without breaking paths such as /wiki/Flow_(psychology).
export function Description({ text }: { text: string }) {
  return (
    <span className="shelf-editor-description">
      {text.split(/(\bhttps?:\/\/[^\s<>"“”]+)/gi).map((part, index) => {
        if (index % 2 === 0) return part;
        let link = part.replace(/[.,!?;:'’]+$/u, "");
        let extra = link.split(")").length - link.split("(").length;
        while (extra > 0 && link.endsWith(")")) {
          link = link.slice(0, -1);
          extra--;
        }
        const href = safeShelfUrl(link);
        return href ? (
          <Fragment key={index}>
            <a href={href} target="_blank" rel="noopener noreferrer">
              {link}
            </a>
            {part.slice(link.length)}
          </Fragment>
        ) : (
          part
        );
      })}
    </span>
  );
}

const dates = {
  savedOn: "Date saved",
  startedOn: "Date started",
  finishedOn: "Date finished",
} as const;
const dateKeys = Object.keys(dates) as Array<keyof typeof dates>;

// Diff only editable fields. Omitting untouched dates lets the same status
// transitions run for a dashboard edit as for a partial MCP update.
function edits(draft: CreateInput, original: Partial<CreateInput>): Patch {
  const fields = [
    "title",
    "category",
    "status",
    "description",
    "notes",
    "rating",
    ...dateKeys,
  ] as const;
  const patch: Patch = Object.fromEntries(
    fields
      .filter((key) => draft[key] !== original[key])
      .map((key) => [key, draft[key] ?? null]),
  );
  for (const flag of flags) {
    if (!!draft[flag] !== !!original[flag]) patch[flag] = !!draft[flag];
  }
  if (JSON.stringify(draft.tags ?? []) !== JSON.stringify(original.tags ?? []))
    patch.tags = draft.tags ?? [];
  return patch;
}

type Props = {
  entry?: Reading;
  initial: CreateInput;
  tagNames: string[];
  focusNotes?: boolean;
  save: (changes: Patch) => void;
  remove?: () => void;
  close: () => void;
};

export function ShelfEditor({
  entry,
  initial,
  tagNames,
  focusNotes,
  save,
  remove,
  close,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const notes = useRef<HTMLTextAreaElement>(null);
  const tagInput = useRef<HTMLInputElement>(null);
  const suggestions = useId();
  const original = entry ?? {
    ...transitionDates(undefined, initial.status ?? "Saved", TODAY),
    ...initial,
    status: initial.status ?? "Saved",
  };
  const [draft, setDraft] = useState<CreateInput>(original);
  const defaults = transitionDates(entry, draft.status ?? "Saved", TODAY);
  const [tag, setTag] = useState("");
  const linked = /\bhttps?:\/\//i.test(entry?.description ?? "");
  const [preview, setPreview] = useState(linked);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<"delete" | "discard">();

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    if (focusNotes && notes.current) {
      const field = notes.current;
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
      field.scrollTop = field.scrollHeight;
    } else if (!entry?.id) title.current?.focus();
    return () => el.close();
  }, [focusNotes, entry?.id]);

  function change(next: Partial<CreateInput>) {
    setError("");
    setDraft((old) => ({ ...old, ...next }));
  }
  function changeStatus(status: Reading["status"]) {
    const next = transitionDates(entry, status, TODAY);
    // Retain dates the user corrected while editing this item.
    for (const key of dateKeys)
      if (draft[key] !== defaults[key]) next[key] = draft[key];
    change({ status, ...next });
  }

  const tags = draft.tags ?? [];
  const selected = new Set(tags.map(tagKey));
  function addTag() {
    const key = tagKey(tag);
    if (!key || selected.has(key)) return tags;
    const match = tagNames.find((name) => tagKey(name) === key);
    return [...tags, match ?? cleanTag(tag)];
  }
  function commitTag() {
    change({ tags: addTag() });
    setTag("");
    tagInput.current?.focus();
  }
  function cancel() {
    if (confirm) setConfirm(undefined);
    else if (tag.trim() || Object.keys(edits(draft, original)).length)
      setConfirm("discard");
    else close();
  }
  function submit() {
    try {
      if (confirm === "delete") {
        remove?.();
        return;
      }
      const patch = edits(
        { ...draft, tags: addTag() },
        { ...entry, ...defaults },
      );
      if (!Object.keys(patch).length) return close();
      save(patch);
    } catch (err) {
      setConfirm(undefined);
      setError(
        err instanceof RangeError
          ? err.message
          : "Couldn’t update the Shelf. Please try again.",
      );
    }
  }

  return (
    <dialog
      className="ex-dialog shelf-editor"
      aria-label="Shelf item"
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      {confirm ? (
        <div className="ex-form shelf-editor-confirm">
          <h2>
            {confirm === "delete" ? "Delete this item?" : "Discard your edits?"}
          </h2>
          {confirm === "delete" && (
            <p>
              Deleting <b>{entry?.title}</b> also removes its notes.
            </p>
          )}
          <div className="ex-save">
            <button className="ex-ghost" autoFocus onClick={cancel}>
              Keep editing
            </button>
            <button
              className="ex-btn"
              onClick={confirm === "delete" ? submit : close}
            >
              {confirm === "delete" ? "Delete permanently" : "Discard edits"}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="shelf-editor-form"
          data-unsaved="true"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              (event.metaKey || event.ctrlKey) &&
              !event.defaultPrevented &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              event.currentTarget.requestSubmit();
            }
          }}
        >
          <div className="ex-between">
            <h2>{entry ? "Shelf item" : "Add to shelf"}</h2>
            <button
              className="ex-close"
              type="button"
              onClick={cancel}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
          <div className="ex-form shelf-editor-fields">
            <label>
              Title
              <input
                ref={title}
                required
                maxLength={240}
                placeholder="Title or idea"
                value={draft.title}
                onChange={(e) => change({ title: e.target.value })}
              />
            </label>
            <div className="shelf-editor-meta">
              <label>
                Category
                <select
                  value={draft.category ?? ""}
                  onChange={(e) =>
                    change({
                      category: (e.target.value ||
                        undefined) as Reading["category"],
                    })
                  }
                >
                  <option value="">No category</option>
                  {categories.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              <label>
                Status
                <select
                  value={draft.status ?? "Saved"}
                  onChange={(e) =>
                    changeStatus(e.target.value as Reading["status"])
                  }
                >
                  {statuses.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              <div
                className="shelf-editor-rating"
                role="group"
                aria-label="Rating"
              >
                Rating
                <div>
                  {[1, 2, 3, 4, 5].map((n) => {
                    const label =
                      n === 1 ? "Rate 1 star" : "Rate " + n + " stars";
                    const active = draft.rating === n;
                    return (
                      <button
                        key={n}
                        type="button"
                        title={active ? "Clear rating" : label}
                        aria-label={label}
                        aria-pressed={active}
                        onClick={() =>
                          change({ rating: active ? undefined : n })
                        }
                      >
                        <Star
                          size={18}
                          fill={
                            n <= (draft.rating ?? 0) ? "var(--accent)" : "none"
                          }
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="shelf-editor-flags" role="group" aria-label="Flags">
              {flags.map((flag) => (
                <button
                  type="button"
                  key={flag}
                  aria-pressed={!!draft[flag]}
                  onClick={() => change({ [flag]: !draft[flag] })}
                >
                  <FlagIcon flag={flag} /> {flagLabels[flag]}
                </button>
              ))}
            </div>
            <div className="shelf-editor-group">
              <label htmlFor={suggestions + "-input"}>Tags</label>
              <div className="shelf-editor-tags">
                {tags.map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-label={"Remove tag " + name}
                    onClick={() =>
                      change({ tags: tags.filter((t) => t !== name) })
                    }
                  >
                    {name} <X size={13} />
                  </button>
                ))}
                <input
                  id={suggestions + "-input"}
                  ref={tagInput}
                  type="text"
                  list={suggestions}
                  value={tag}
                  maxLength={80}
                  placeholder="Add a tag and press Enter"
                  autoComplete="off"
                  onChange={(e) => setTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      commitTag();
                    }
                  }}
                />
                <datalist id={suggestions}>
                  {tagNames
                    .filter((name) => !selected.has(tagKey(name)))
                    .map((name) => (
                      <option key={name} value={name} />
                    ))}
                </datalist>
                {tag.trim() && (
                  <button
                    className="ex-close"
                    type="button"
                    aria-label="Add tag"
                    onClick={commitTag}
                  >
                    <Plus size={16} />
                  </button>
                )}
              </div>
            </div>
            {preview && draft.description ? (
              <div className="shelf-editor-group">
                <div className="ex-between">
                  Description
                  <button
                    type="button"
                    className="ex-text"
                    aria-label="Edit description"
                    onClick={() => setPreview(false)}
                  >
                    <Pencil size={14} /> Edit
                  </button>
                </div>
                <Description text={draft.description} />
              </div>
            ) : (
              <label>
                Description
                <textarea
                  autoFocus={linked}
                  rows={2}
                  maxLength={10000}
                  placeholder="Links, episode details or context"
                  value={draft.description ?? ""}
                  onChange={(e) =>
                    change({ description: e.target.value || undefined })
                  }
                />
              </label>
            )}
            <label className="shelf-editor-notes">
              <span>
                Notes{" "}
                {hasNotes(draft) && (
                  <span aria-hidden title={flagLabels.hasNotes}>
                    <FlagIcon flag="hasNotes" size={14} />
                  </span>
                )}
              </span>
              <textarea
                ref={notes}
                rows={6}
                maxLength={50000}
                placeholder="Thoughts, highlights and takeaways"
                value={draft.notes ?? ""}
                onChange={(e) => change({ notes: e.target.value || undefined })}
              />
            </label>
            <div className="shelf-editor-dates">
              {dateKeys.map((key) => (
                <label key={key}>
                  {dates[key]}
                  <WhenField
                    kind="date"
                    title={dates[key]}
                    value={draft[key] ?? ""}
                    placeholder="Pick date"
                    required={key === "savedOn" && !!defaults.savedOn}
                    clear={
                      key === "savedOn" || (!entry && defaults[key])
                        ? undefined
                        : "Clear"
                    }
                    change={(value) =>
                      change({
                        [key]: value || (entry ? undefined : defaults[key]),
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </div>
          <div className="shelf-editor-actions">
            {error && <p role="alert">{error}</p>}
            <div className="ex-save">
              {entry && remove && (
                <button
                  className="ex-close"
                  type="button"
                  aria-label="Delete item"
                  title="Delete item"
                  onClick={() => setConfirm("delete")}
                >
                  <Trash2 size={17} />
                </button>
              )}
              <button type="button" className="ex-ghost" onClick={cancel}>
                Cancel
              </button>
              <button type="submit" className="ex-btn">
                <Check size={16} /> {entry ? "Save changes" : "Save item"}
              </button>
            </div>
          </div>
        </form>
      )}
    </dialog>
  );
}
