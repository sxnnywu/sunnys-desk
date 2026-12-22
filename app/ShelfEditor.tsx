"use client";

import { Fragment, useEffect, useId, useRef, useState } from "react";
import {
  BookOpen,
  CalendarCheck2,
  Check,
  ChevronDown,
  Link2,
  NotebookPen,
  Palette,
  Tags,
  Undo2,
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
  isShelfTopic,
  safeShelfUrl,
  illustrations,
  shelfStatuses,
  tagKey,
  transitionDates,
  type CreateInput,
  type Patch,
} from "../lib/shelf";
import { RabbitArt } from "./RabbitArt";
import { ShelfMedia, ShowSource } from "./ShelfMedia";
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
    "illustration",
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

export function shelfStatusLabel(
  category: Reading["category"],
  status: Reading["status"],
) {
  if (category === "Journal prompts") {
    if (status === "Saved") return "Unused";
    if (status === "Finished") return "Used";
  }
  if (category === "Rabbit holes") {
    if (status === "Saved") return "Unexplored";
    if (status === "Finished") return "Explored";
  }
  if (category === "Podcasts") {
    if (status === "Saved") return "Want to listen";
    if (status === "In progress") return "In rotation";
    if (status === "Finished") return "Previously listened";
  }
  return status;
}

function IllustrationPicker({
  draft,
  choose,
}: {
  draft: CreateInput;
  choose: (value: Reading["illustration"]) => void;
}) {
  return (
    <details className="shelf-editor-fold">
      <summary>
        <Palette size={15} /> Choose illustration <ChevronDown size={14} />
      </summary>
      <div
        className="shelf-editor-drawings"
        role="group"
        aria-label="Illustration"
      >
        {illustrations.map((name) => (
          <button
            type="button"
            key={name}
            aria-label={name}
            title={name}
            aria-pressed={draft.illustration === name}
            onClick={() => choose(name)}
          >
            <RabbitArt item={{ ...draft, illustration: name }} />
          </button>
        ))}
      </div>
      <button
        type="button"
        className="shelf-editor-auto"
        aria-pressed={!draft.illustration}
        onClick={() => choose(undefined)}
      >
        <Check size={14} /> Match by title or topic
      </button>
    </details>
  );
}

function RelatedItems({
  items,
  topics,
  live,
  open,
}: {
  items: Reading[];
  topics: Set<string>;
  live: boolean;
  open: (item: Reading) => void;
}) {
  const related = items.filter(
    (item) =>
      item.category !== "Rabbit holes" &&
      item.status !== "Archived" &&
      item.tags.some((tag) => isShelfTopic(tag) && topics.has(tagKey(tag))),
  );
  const types = new Set<Reading["category"]>();
  const picks = [];
  for (const item of related) {
    if (!types.has(item.category)) {
      types.add(item.category);
      picks.push(item);
      if (picks.length === 3) break;
    }
  }
  if (!picks.length) return null;
  return (
    <div className="shelf-editor-related">
      <h3>Related on your Shelf</h3>
      {picks.map((item) => {
        const Icon =
          item.category === "Books"
            ? BookOpen
            : item.category === "Journal prompts"
              ? NotebookPen
              : Link2;
        return (
          <button key={item.id} type="button" onClick={() => open(item)}>
            <span>
              {item.category === "Podcasts" ? (
                <ShelfMedia item={item} live={live} />
              ) : (
                <Icon size={21} />
              )}
            </span>
            <span>
              {item.title}
              <small>{item.category ?? "Shelf item"}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

type Props = {
  entry?: Reading;
  initial: CreateInput;
  tagNames: string[];
  focusNotes?: boolean;
  live?: boolean;
  related?: Reading[];
  openRelated?: (entry: Reading) => void;
  openTopic?: (name: string) => void;
  save: (changes: Patch) => void;
  remove?: () => void;
  close: () => void;
};

export function ShelfEditor({
  entry,
  initial,
  tagNames,
  focusNotes,
  live = false,
  related,
  openRelated,
  openTopic,
  save,
  remove,
  close,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const notes = useRef<HTMLTextAreaElement>(null);
  const tagInput = useRef<HTMLInputElement>(null);
  const suggestions = useId();
  const [expand, setExpand] = useState(false);
  const [usedOn, setUsedOn] = useState(entry?.finishedOn ?? TODAY);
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

  const prompt = draft.category === "Journal prompts";
  const rabbit = draft.category === "Rabbit holes";
  const compact =
    !!entry &&
    entry.category === draft.category &&
    !expand &&
    entry.status !== "Archived" &&
    (prompt || rabbit);
  const used = entry?.status === "Finished";
  const changedDate =
    compact && prompt && usedOn !== (entry?.finishedOn ?? TODAY);
  const dirty =
    changedDate || !!tag.trim() || !!Object.keys(edits(draft, original)).length;
  const allowed = shelfStatuses(draft.category);
  // Preserve older statuses on an incidental edit without offering them on new items.
  const statuses =
    entry &&
    entry.category === draft.category &&
    !allowed.includes(entry.status)
      ? [...allowed, entry.status]
      : allowed;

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
  function changeCategory(category: Reading["category"]) {
    const status = draft.status ?? "Saved";
    const allowed = shelfStatuses(category);
    change({
      category,
      ...(!allowed.includes(status)
        ? { status: "Saved", ...transitionDates(entry, "Saved", TODAY) }
        : {}),
      ...(category === "Rabbit holes" ? {} : { illustration: undefined }),
      // Do not send a private response when reclassifying a draft as a prompt.
      ...(category === "Journal prompts" ? { notes: entry?.notes } : {}),
    });
  }

  function changeStatus(status: Reading["status"]) {
    const next = transitionDates(entry, status, TODAY);
    // Retain dates the user corrected while editing this item.
    for (const key of dateKeys)
      if (draft[key] !== defaults[key]) next[key] = draft[key];
    if (prompt && status !== "Finished" && status !== "Archived")
      next.finishedOn = undefined;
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
    else if (dirty) setConfirm("discard");
    else close();
  }
  function submit(next = draft) {
    try {
      if (confirm === "delete") {
        remove?.();
        return;
      }
      const patch = edits(
        { ...next, tags: addTag() },
        { ...entry, ...transitionDates(entry, next.status ?? "Saved", TODAY) },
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
  function savePrompt(status: Reading["status"]) {
    submit({
      ...draft,
      status,
      ...transitionDates(entry, status, TODAY),
      finishedOn: status === "Finished" ? usedOn : undefined,
    });
  }

  const topicFields = (
    <div className="shelf-editor-group">
      <label htmlFor={suggestions + "-input"}>
        {prompt || rabbit || (!entry && draft.category) ? "Topics" : "Tags"}
      </label>
      <div className="shelf-editor-tags">
        {tags.map((name) => (
          <button
            key={name}
            type="button"
            aria-label={"Remove tag " + name}
            onClick={() => change({ tags: tags.filter((t) => t !== name) })}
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
          placeholder={
            prompt || rabbit || (!entry && draft.category)
              ? "Add a topic and press Enter"
              : "Add a tag and press Enter"
          }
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
  );
  const description =
    preview && draft.description ? (
      <div className="shelf-editor-group">
        <div className="ex-between">
          {compact ? "Links & notes" : "Description"}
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
        {compact ? "Links & notes" : "Description"}
        <textarea
          autoFocus={linked}
          rows={compact ? 3 : 2}
          maxLength={10000}
          placeholder={
            rabbit ? "Links or ideas to explore" : "Links or context"
          }
          value={draft.description ?? ""}
          onChange={(e) => change({ description: e.target.value || undefined })}
        />
      </label>
    );
  const noteField = (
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
  );
  const drawingPicker = rabbit && (
    <IllustrationPicker
      draft={draft}
      choose={(illustration) => change({ illustration })}
    />
  );
  const labels = (
    <div className="shelf-editor-topic-pills">
      {tags.filter(isShelfTopic).map((name) =>
        openTopic && !dirty ? (
          <button key={name} type="button" onClick={() => openTopic(name)}>
            {name}
          </button>
        ) : (
          <span key={name}>{name}</span>
        ),
      )}
    </div>
  );
  const dateOptions = dateKeys.filter((key) => {
    if (prompt)
      return (
        key === "savedOn" ||
        (key === "finishedOn" && draft.status === "Finished")
      );
    if (
      (rabbit || draft.category === "Videos") &&
      key === "startedOn" &&
      !draft.startedOn
    )
      return false;
    return true;
  });
  const headline = compact
    ? rabbit
      ? "Rabbit hole"
      : used
        ? "Used prompt"
        : "Journal prompt"
    : entry
      ? "Shelf item"
      : "Add to shelf";
  return (
    <dialog
      className="ex-dialog shelf-editor"
      data-compact={compact || undefined}
      data-unsaved="true"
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
              Delete <b>{entry?.title}</b> from your Shelf?
            </p>
          )}
          <div className="ex-save">
            <button className="ex-ghost" autoFocus onClick={cancel}>
              Keep editing
            </button>
            <button
              className="ex-btn"
              onClick={confirm === "delete" ? () => submit() : close}
            >
              {confirm === "delete" ? "Delete permanently" : "Discard edits"}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="shelf-editor-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (compact && prompt) savePrompt("Finished");
            else submit();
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
            <h2>{headline}</h2>
            {compact && (
              <button
                type="button"
                className="ex-text"
                onClick={() => {
                  if (changedDate)
                    change({ status: "Finished", finishedOn: usedOn });
                  setExpand(true);
                }}
              >
                <Pencil size={14} /> Edit details
              </button>
            )}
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
            {compact ? (
              <>
                {prompt ? (
                  <>
                    <div className="shelf-editor-prompt">
                      {labels}
                      <h3>{draft.title}</h3>
                    </div>
                    {draft.description && (
                      <Description text={draft.description} />
                    )}
                    <label className="shelf-editor-used">
                      Used on
                      <WhenField
                        title="Used on"
                        kind="date"
                        value={usedOn}
                        max={TODAY}
                        required
                        change={setUsedOn}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <div className="shelf-editor-hole">
                      <RabbitArt item={{ ...draft, tags: addTag() }} />
                      <div>
                        <h3>{draft.title}</h3>
                        {labels}
                      </div>
                    </div>
                    <div className="shelf-editor-group">
                      Status
                      <div
                        role="group"
                        aria-label="Status"
                        className="shelf-editor-flags"
                      >
                        {statuses
                          .filter((s) => s !== "Archived")
                          .map((s) => (
                            <button
                              key={s}
                              type="button"
                              aria-pressed={draft.status === s}
                              onClick={() => changeStatus(s)}
                            >
                              {shelfStatusLabel(draft.category, s)}
                            </button>
                          ))}
                      </div>
                    </div>
                    {description}
                    {(focusNotes || hasNotes(entry)) && noteField}
                  </>
                )}
                <details className="shelf-editor-fold">
                  <summary>
                    <Tags size={15} /> Edit topics <ChevronDown size={14} />
                  </summary>
                  {topicFields}
                  {prompt && (
                    <button
                      type="button"
                      className="ex-ghost"
                      onClick={() => submit()}
                    >
                      Save topics
                    </button>
                  )}
                </details>
                {drawingPicker}
                {rabbit && !dirty && related && openRelated && (
                  <RelatedItems
                    items={related}
                    topics={selected}
                    live={live}
                    open={openRelated}
                  />
                )}
              </>
            ) : (
              <>
                {entry?.category === "Podcasts" &&
                  draft.category === "Podcasts" && (
                    <div className="shelf-editor-show">
                      <span>
                        <ShelfMedia item={entry} live={live} />
                      </span>
                      <div>
                        <h3>{entry.title}</h3>
                        <ShowSource item={entry} live={live} />
                      </div>
                    </div>
                  )}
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
                <div
                  className="shelf-editor-meta"
                  data-simple={prompt || rabbit || undefined}
                >
                  <label>
                    Category
                    <select
                      value={draft.category ?? ""}
                      onChange={(e) =>
                        changeCategory(
                          (e.target.value || undefined) as Reading["category"],
                        )
                      }
                    >
                      <option value="">No category</option>
                      {categories.map((name) => (
                        <option key={name} value={name}>
                          {name === "Videos"
                            ? "YouTube / Videos"
                            : name === "Resources"
                              ? "Websites / Resources"
                              : name}
                        </option>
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
                        <option key={name} value={name}>
                          {shelfStatusLabel(draft.category, name)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!(prompt || rabbit) && (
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
                                  n <= (draft.rating ?? 0)
                                    ? "var(--accent)"
                                    : "none"
                                }
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
                {!(prompt || rabbit) && (
                  <div
                    className="shelf-editor-flags"
                    role="group"
                    aria-label="Flags"
                  >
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
                )}
                {topicFields}
                {drawingPicker}
                {!prompt && description}
                {!prompt && noteField}
                <div className="shelf-editor-dates">
                  {dateOptions.map((key) => {
                    const promptDate = prompt && key === "finishedOn";
                    const dateLabel = promptDate ? "Used on" : dates[key];
                    return (
                      <label key={key}>
                        {dateLabel}
                        <WhenField
                          kind="date"
                          title={dateLabel}
                          value={draft[key] ?? ""}
                          placeholder="Pick date"
                          max={promptDate ? TODAY : undefined}
                          required={
                            promptDate ||
                            (key === "savedOn" && !!defaults.savedOn)
                          }
                          clear={
                            promptDate ||
                            key === "savedOn" ||
                            (!entry && defaults[key])
                              ? undefined
                              : "Clear"
                          }
                          change={(value) =>
                            change({
                              [key]:
                                value || (entry ? undefined : defaults[key]),
                            })
                          }
                        />
                      </label>
                    );
                  })}
                </div>
              </>
            )}
          </div>
          <div className="shelf-editor-actions">
            {error && <p role="alert">{error}</p>}
            <div className="ex-save">
              {compact && prompt ? (
                <>
                  <button
                    type="button"
                    className="ex-text"
                    onClick={() =>
                      savePrompt(
                        used || entry.status === "Up next"
                          ? "Saved"
                          : "Up next",
                      )
                    }
                  >
                    {used && <Undo2 size={14} />}
                    {used
                      ? "Undo use"
                      : entry.status === "Up next"
                        ? "Back to jar"
                        : "Add to Up next"}
                  </button>
                  <button className="ex-btn" type="submit">
                    <CalendarCheck2 size={16} />
                    {used ? "Save date" : "Mark as used"}
                  </button>
                </>
              ) : (
                <>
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
                </>
              )}
            </div>
          </div>
        </form>
      )}
    </dialog>
  );
}
