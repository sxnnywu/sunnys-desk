import { z } from "zod";

// Links are opened by the owner. Neither saving nor suggesting fetches them.
export function safeShelfUrl(value?: string): string | undefined {
  if (typeof value !== "string") return;
  const href = value.trim();
  if (
    href.length > 2048 ||
    !/^https?:\/\/[^/\\]/i.test(href) ||
    /[\p{Cc}\\]/u.test(href)
  )
    return;
  try {
    const url = new URL(href);
    if (!url.username && !url.password && url.href.length <= 2048)
      return url.href;
  } catch {
    return;
  }
}

// Only the video ID may be used to build a thumbnail URL. Never use the
// supplied host, query or path as a fetch target.
export function youtubeId(url: URL): string | undefined {
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port
  )
    return;
  const host = url.hostname;
  const path = url.pathname.replace(/\/$/, "");
  let id: string | null | undefined;
  if (host === "youtu.be" || host === "www.youtu.be") {
    id = path.slice(1);
  } else if (/^(?:(?:www|m|music)\.)?youtube\.com$/.test(host)) {
    id =
      path === "/watch"
        ? url.searchParams.get("v")
        : path.match(/^\/(?:shorts|live|embed)\/([^/]+)$/)?.[1];
  } else if (/^(?:www\.)?youtube-nocookie\.com$/.test(host)) {
    id = path.match(/^\/embed\/([^/]+)$/)?.[1];
  }
  if (id && /^[\w-]{11}$/.test(id)) return id;
}

export function videoCategory(link?: string): "Videos" | undefined {
  const href = safeShelfUrl(link);
  return href && youtubeId(new URL(href)) ? "Videos" : undefined;
}

export function shelfTitle(title?: string, url?: string) {
  if (title?.trim()) return title.trim();
  const href = safeShelfUrl(url);
  return href ? new URL(href).hostname.replace(/^www\./, "").slice(0, 240) : "";
}

export function shelfCaptureError(text: string) {
  if (safeShelfUrl(text)) return;
  if (/^(?:https?:|javascript:|file:|data:|[a-z]+:\/\/|\/\/)/i.test(text))
    return "Use an http or https link without sign-in details.";
  if (text.length > 240) return "Choose a title of 240 characters or less.";
}

export const categories = [
  "Books",
  "Articles",
  "Podcasts",
  "Videos",
  "Film & TV",
  "Courses",
  "Resources",
  "Ideas",
  "Journal prompts",
  "Rabbit holes",
] as const;
export const shelfSections = [
  "Books",
  "Podcasts",
  "Journal prompts",
  "Rabbit holes",
  "Resources",
] as const;
export const illustrations = [
  "Café",
  "Moon",
  "Music",
  "Street",
  "Letters",
  "Seedling",
  "Lamp",
  "Books",
  "Type",
  "Magnifier",
  "Globe",
  "Lightbulb",
  "Scales",
  "Atom",
  "Chart",
  "Brain",
] as const;
export const statuses = [
  "Saved",
  "Up next",
  "In progress",
  "Paused",
  "Finished",
  "Dropped",
  "Archived",
] as const;
export const flags = [
  "favourite",
  "revisit",
  "pinned",
  "contentInspiration",
] as const;

export function hasNotes(item: Pick<Reading, "notes">) {
  return /[^\s\p{Cc}\p{Cf}]/u.test(item.notes ?? "");
}

export const cleanTag = (name: string) =>
  name.normalize("NFKC").trim().replace(/\s+/gu, " ");
export const tagKey = (name: string) => cleanTag(name).toLowerCase();

const promptLabel = /^journal[ _-]?prompts?$/;
const rabbitLabel = /^rabbit[ _-]?holes?$/;
// Keep imported workflow labels searchable in All media without letting
// a reading list or priority outweigh the subjects in the topic browser.
export function isShelfTopic(name: string) {
  const key = tagKey(name);
  return (
    !promptLabel.test(key) &&
    !rabbitLabel.test(key) &&
    !/^(?:tbr|to be read|(?:low|medium|high) priority)$/.test(key)
  );
}

// Some early imports have only a format tag. Give those questions an
// editable subject on conversion, never overriding or restoring a user's
// choice. No saved links, descriptions or journal text leave the desk.
const legacySubjects: [string, RegExp][] = [
  [
    "History & Society",
    /\b(histor\w+|ancient|civilization\w*|empires?|dynast\w+|century|ages?|silk|printing|religion\w*|politic\w*|geopolitic\w*|cultur\w*|govern\w*|power|societ\w*|social|democra\w*)\b/i,
  ],
  [
    "Business & Strategy",
    /\b(econom\w+|incentives?|monetary|markets?|capital\w*|costs?|trade|financ\w+|monopol\w*|margin\w*|regulat\w+|supply|demand|invest\w*|wealth|business|strategy|principal|commons|resource\w*|pareto|gresham|goodhart)\b/i,
  ],
  [
    "Science & Technology",
    /\b(scien\w*|technolog\w*|systems?|feedback|physics|quantum|energy|time|tectonic\w*|entropy|evolution\w*|biolog\w*|\w*genetic\w*|genes?|crispr|cryptograph\w*|immun\w*|earth|space|particles?|string|waves?|frequency|cymatics|data|comput\w*|ai|llms?|language|blockchain|semiconductors?|networks?|trilateration|bayes\w*|regression|theorem\w*|probabilit\w*|statistics)\b/i,
  ],
  [
    "Psychology & Self-Development",
    /\b(psycholog\w*|cogniti\w*|bias\w*|communicat\w*|neuro\w*|ego|mind\w*|motivat\w*|decision\w*|emotion\w*|self|desire|habit\w*|memory|status|behaviou?r\w*|perception|attent\w*|effects?|fear|confidence|anxiety|attachment|stress|fatigue|fallac\w*)\b/i,
  ],
  [
    "Philosophy",
    /\b(ethic\w*|logic\w*|reasoning|philosoph\w*|moral\w*|meaning|virtue|truth|beliefs?|exist\w*|paradox\w*|razor|knowledge|stoic\w*)\b/i,
  ],
  [
    "Creativity",
    /\b(creativ\w*|art|artist\w*|music\w*|design\w*|writ\w*|story\w*|photograph\w*|color|architect\w*)\b/i,
  ],
  [
    "Mental models",
    /\b(laws?|principle\w*|thinking|models?|inversion|circle|context|patterns?|order|problem\w*|theor\w+|rules?|territory|fence|safety|curse|heuristic\w*)\b/i,
  ],
];

const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((s) => !/\p{Cc}/u.test(s), "Use one line.");
const tag = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine(
    (s) => !/\p{Cc}/u.test(cleanTag(s)),
    "Use a tag without control characters.",
  );
const tags = z
  .array(tag)
  .max(100)
  .describe(
    "Shared Shelf topics. Reuse matching tag names and include all relevant topics.",
  );
const date = z.iso.date().describe("Local date (YYYY-MM-DD).");
const rating = z.int().min(1).max(5);
const position = z
  .int()
  .min(1)
  .describe("One-based position in Up next. Move to 1 for first.");
const category = z
  .enum(categories)
  .describe(
    "Use Videos for YouTube and Resources for websites. Articles and Courses have their own categories in the Resources section.",
  );
const status = z
  .enum(statuses)
  .describe(
    "In progress means a podcast is in rotation. Journal prompts and Videos skip In progress and Paused. Rabbit holes allow Saved, Finished or Archived.",
  );
const illustration = z
  .enum(illustrations)
  .describe("Optional Rabbit holes illustration. Omit for automatic matching.");
const notes = z.string().max(50_000);
const description = z
  .string()
  .max(10_000)
  .describe("Item details and any HTTP(S) links.");

export const createSchema = z.strictObject({
  title: line(240),
  category: category.optional(),
  illustration: illustration.optional(),
  status: status.optional(),
  description: description.optional(),
  tags: tags.optional(),
  favourite: z.boolean().optional(),
  revisit: z.boolean().optional(),
  pinned: z.boolean().optional(),
  contentInspiration: z.boolean().optional(),
  rating: rating.optional(),
  notes: notes.optional(),
  savedOn: date.optional(),
  startedOn: date.optional(),
  finishedOn: date.optional(),
});

export const patchSchema = createSchema.partial().extend({
  category: category.nullable().optional(),
  illustration: illustration.nullable().optional(),
  description: description.nullable().optional(),
  notes: notes.nullable().optional(),
  rating: rating.nullable().optional(),
  startedOn: date.nullable().optional(),
  finishedOn: date.nullable().optional(),
  tags: tags
    .describe("Replace all tags. Use addTags or removeTags for partial edits.")
    .optional(),
  addTags: tags.optional(),
  removeTags: tags.optional(),
  appendNotes: notes
    .refine((s) => hasNotes({ notes: s }), "Add a non-empty thought.")
    .optional(),
  queuePosition: position.optional(),
});

export const tagSchema = z.strictObject({
  action: z.enum(["create", "rename", "merge", "remove", "pin", "unpin"]),
  name: tag,
  target: tag
    .describe(
      "The new name for rename, or an existing destination tag for merge.",
    )
    .optional(),
});

export const searchSchema = z.strictObject({
  id: z.string().min(1).optional(),
  view: z.enum(["Continue", "Up next", "Library"]).optional(),
  query: z.string().max(240).optional(),
  status: z.enum([...statuses, "All"]).optional(),
  section: z
    .enum(shelfSections)
    .describe(
      "Browse by dashboard section. Resources includes articles, websites, courses, videos and other media.",
    )
    .optional(),
  category: category.optional(),
  tags: z
    .array(tag)
    .describe("Require all listed tags, ignoring case and extra spaces.")
    .optional(),
  flags: z
    .array(z.enum([...flags, "hasNotes"]))
    .describe("Require every listed flag.")
    .optional(),
  rating: rating.optional(),
  minRating: rating.optional(),
  maxRating: rating.optional(),
  savedFrom: date.optional(),
  savedTo: date.optional(),
  startedFrom: date.optional(),
  startedTo: date.optional(),
  finishedFrom: date.optional(),
  finishedTo: date.optional(),
  sort: z
    .enum(["title", "savedOn", "startedOn", "finishedOn", "rating"])
    .optional(),
  direction: z.enum(["asc", "desc"]).optional(),
  limit: z.int().min(1).max(100).optional(),
  offset: z.int().min(0).optional(),
});

const itemSchema = createSchema.extend({
  id: z.string().min(1),
  status,
  tags,
  queuePosition: position.optional(),
});
const catalogSchema = z.array(
  z.strictObject({ name: tag, pinned: z.boolean().optional() }),
);

export type Reading = z.infer<typeof itemSchema>;
export type CreateInput = z.infer<typeof createSchema>;
export type Patch = z.infer<typeof patchSchema>;
export type TagInput = z.infer<typeof tagSchema>;
export type Search = z.infer<typeof searchSchema>;
export type ShelfState = {
  shelf: Reading[];
  // Membership lives only on items. Keep names for empty and pinned collections.
  shelfTags?: z.infer<typeof catalogSchema>;
};

export function shelfSection(
  category?: Reading["category"],
): (typeof shelfSections)[number] {
  switch (category) {
    case "Books":
    case "Podcasts":
    case "Journal prompts":
    case "Rabbit holes":
      return category;
    default:
      return "Resources";
  }
}

export function shelfStatuses(
  category?: Reading["category"],
): readonly Reading["status"][] {
  if (category === "Rabbit holes") return ["Saved", "Finished", "Archived"];
  if (category === "Journal prompts" || category === "Videos")
    return ["Saved", "Up next", "Finished", "Archived"];
  return statuses;
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  throw new RangeError(
    [issue.path.join("."), issue.message].filter(Boolean).join(" · "),
  );
}

// Drop absent properties before validation so an item has the same shape
// in memory, in an MCP response and after a JSON round trip.
function reading(fields: Record<string, unknown>) {
  const present = Object.entries(fields).filter(
    ([, value]) => value !== undefined,
  );
  const item = parse(itemSchema, Object.fromEntries(present));
  // Old clients used Ideas with a format tag. Preserve all tags, and leave
  // generic questions and ambiguous combinations alone.
  if (item.category === "Ideas") {
    const labels = item.tags.map(tagKey);
    const prompt = labels.some((t) => promptLabel.test(t));
    const rabbit = labels.some((t) => rabbitLabel.test(t));
    if (prompt !== rabbit) {
      item.category = prompt ? "Journal prompts" : "Rabbit holes";
      if (rabbit && labels.length === 1) {
        const subject = legacySubjects.find(([, rule]) =>
          rule.test(item.title),
        );
        if (subject) item.tags.push(subject[0]);
      }
    }
  }
  return item;
}

// Apply the new format rules on writes. Existing items (e.g. a paused
// video) can still be loaded, searched and retagged without losing history.
function validateChange(item: Reading, today: string, previous?: Reading) {
  const { category, status, finishedOn } = item;
  const sameState =
    previous?.category === category && previous?.status === status;
  if (!sameState && !shelfStatuses(category).includes(status))
    throw new RangeError(
      `Choose a status for ${category} from ${shelfStatuses(category).join(", ")}.`,
    );
  if (item.illustration && category !== "Rabbit holes")
    throw new RangeError("Choose an illustration only for Rabbit holes.");
  if (category !== "Journal prompts") return;
  if (hasNotes(item) && item.notes !== previous?.notes)
    throw new RangeError(
      "Keep journal responses on paper. Mark the prompt Finished to record its use.",
    );
  if (sameState && finishedOn === previous?.finishedOn) return;
  if (status === "Finished" && !finishedOn)
    throw new RangeError("Supply the date this prompt was used.");
  if (finishedOn && finishedOn > today)
    throw new RangeError("A prompt's use date must be today or earlier.");
  if (finishedOn && status !== "Finished" && status !== "Archived")
    throw new RangeError("Mark the prompt Finished to record a use date.");
}

function canonicalTags(names: Map<string, string>, values: string[]) {
  const unique = new Set<string>();
  for (const value of values) {
    const key = tagKey(value);
    if (!names.has(key)) names.set(key, parse(tag, cleanTag(value)));
    unique.add(names.get(key)!);
  }
  return [...unique];
}

function tagNames(state: ShelfState) {
  return new Map(collections(state).map(({ name }) => [tagKey(name), name]));
}

export function collections({ shelf, shelfTags }: ShelfState) {
  const rows = new Map<
    string,
    { name: string; pinned: boolean; count: number }
  >();
  for (const { name, pinned } of shelfTags ?? [])
    rows.set(tagKey(name), { name, pinned: !!pinned, count: 0 });
  for (const item of shelf) {
    for (const name of item.tags) {
      const key = tagKey(name);
      const row = rows.get(key) ?? { name, pinned: false, count: 0 };
      row.count++;
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name),
  );
}

export function manageTag(state: ShelfState, input: TagInput) {
  const { action, name, target } = parse(tagSchema, input);
  const key = tagKey(name);
  const rows = collections(state);
  const source = rows.find((row) => tagKey(row.name) === key);
  if (action === "create" && source)
    throw new RangeError("That tag already exists.");
  if (action !== "create" && !source) throw new RangeError("Tag not found.");
  if ((action === "rename" || action === "merge") !== !!target)
    throw new RangeError("Supply a target only for rename or merge.");
  const destination = target
    ? rows.find((row) => tagKey(row.name) === tagKey(target))
    : undefined;
  if (action === "merge" && (!destination || destination === source))
    throw new RangeError("Choose a different existing tag to merge into.");
  if (action === "rename" && destination && destination !== source)
    throw new RangeError("That tag already exists. Use merge to combine tags.");

  const newName = action === "merge" ? destination?.name : target;
  const label = parse(tag, cleanTag(newName ?? source?.name ?? name));
  const pinned =
    action === "pin" ||
    (action !== "unpin" && !!(source?.pinned || destination?.pinned));
  const catalog = (state.shelfTags ?? []).filter(
    (row) => tagKey(row.name) !== key && tagKey(row.name) !== tagKey(label),
  );
  if (action !== "remove") catalog.push({ name: label, pinned });
  state.shelfTags = catalog;
  if (!source || (!target && action !== "remove")) return;
  for (const item of state.shelf) {
    if (!item.tags.includes(source.name)) continue;
    item.tags =
      action === "remove"
        ? item.tags.filter((value) => value !== source.name)
        : [
            ...new Set(
              item.tags.map((value) => (value === source.name ? label : value)),
            ),
          ];
  }
}

export function transitionDates(
  current: Reading | undefined,
  next: Reading["status"],
  today: string,
) {
  let startedOn = current?.startedOn;
  let finishedOn = current?.finishedOn;
  if (next !== current?.status) {
    if (next === "In progress") startedOn ??= today;
    // Archiving a completed item keeps its history. Reopening starts a new finish.
    if (next === "Finished") {
      finishedOn =
        current?.status === "Archived" && finishedOn ? finishedOn : today;
    } else if (
      next !== "Archived" &&
      (current?.status === "Finished" || current?.status === "Archived")
    ) {
      finishedOn = undefined;
    }
  }
  return { savedOn: current ? current.savedOn : today, startedOn, finishedOn };
}

function queueOrder(a: Reading, b: Reading) {
  return (a.queuePosition ?? Infinity) - (b.queuePosition ?? Infinity);
}

function reindex(state: ShelfState, move?: { item: Reading; to: number }) {
  const queue = state.shelf
    .filter((item) => item.status === "Up next" && item !== move?.item)
    .sort(queueOrder);
  if (move) queue.splice(move.to - 1, 0, move.item);
  queue.forEach((entry, i) => {
    entry.queuePosition = i + 1;
  });
}

export function createReading(
  state: ShelfState,
  input: CreateInput,
  id: string,
  today: string,
) {
  const values = parse(createSchema, input);
  if (state.shelf.some((item) => item.id === id))
    throw new RangeError("Duplicate Shelf ID.");
  const status = values.status ?? "Saved";
  const automatic = transitionDates(undefined, status, today);
  const item = reading({
    ...values,
    category:
      values.category ??
      videoCategory(values.description) ??
      videoCategory(values.title),
    savedOn: values.savedOn ?? automatic.savedOn,
    startedOn: values.startedOn ?? automatic.startedOn,
    finishedOn: values.finishedOn ?? automatic.finishedOn,
    id,
    status,
    tags: values.tags?.length
      ? canonicalTags(tagNames(state), values.tags)
      : [],
  });
  validateChange(item, today);
  state.shelf.unshift(item);
  if (status === "Up next") reindex(state);
  return item;
}

export function updateReading(
  state: ShelfState,
  id: string,
  input: Patch,
  today: string,
) {
  const { addTags, removeTags, appendNotes, queuePosition, ...fields } = parse(
    patchSchema,
    input,
  );
  const index = state.shelf.findIndex((item) => item.id === id);
  const current = state.shelf[index];
  if (!current) throw new RangeError("Shelf item not found.");
  if (!Object.keys(input).length)
    throw new RangeError("Choose a detail to update.");
  if (fields.notes !== undefined && appendNotes)
    throw new RangeError("Append or replace notes in separate edits.");
  if (fields.tags && (addTags || removeTags))
    throw new RangeError(
      "Replace tags or add and remove individual tags in separate edits.",
    );

  const status = fields.status ?? current.status;
  if (
    queuePosition &&
    (status !== "Up next" ||
      queuePosition >
        1 +
          state.shelf.filter(
            (row) => row !== current && row.status === "Up next",
          ).length)
  )
    throw new RangeError("Choose a position within the Up next queue.");

  const draft: Record<string, unknown> = {
    ...current,
    ...transitionDates(current, status, today),
  };
  for (const [key, value] of Object.entries(fields)) {
    if (value === null) delete draft[key];
    else if (value !== undefined) draft[key] = value;
  }
  if (appendNotes)
    draft.notes = [current.notes, appendNotes].filter(Boolean).join("\n\n");
  if (fields.tags || addTags || removeTags) {
    const remove = new Set(removeTags?.map(tagKey));
    if (addTags?.some((name) => remove.has(tagKey(name))))
      throw new RangeError("Cannot add and remove the same tag.");
    draft.tags = canonicalTags(
      tagNames(state),
      fields.tags ?? [
        ...current.tags.filter((name) => !remove.has(tagKey(name))),
        ...(addTags ?? []),
      ],
    );
  }
  if (status !== "Up next") delete draft.queuePosition;
  if (draft.category !== "Rabbit holes" && fields.illustration === undefined)
    delete draft.illustration;
  const next = reading(draft);
  validateChange(next, today, current);
  state.shelf[index] = next;
  if (queuePosition) reindex(state, { item: next, to: queuePosition });
  else if (
    status !== current.status &&
    (status === "Up next" || current.status === "Up next")
  )
    reindex(state);
  return next;
}

export function deleteReading(state: ShelfState, id: string) {
  const index = state.shelf.findIndex((item) => item.id === id);
  if (index < 0) throw new RangeError("Shelf item not found.");
  const [removed] = state.shelf.splice(index, 1);
  if (removed.status === "Up next") reindex(state);
}

// The original Shelf did not record saved or started dates. Leave unknown
// dates blank so opening an old desk doesn't invent a new timeline.
const legacyCategories = {
  Book: "Books",
  Article: "Articles",
  Podcast: "Podcasts",
  Video: "Videos",
  Question: "Ideas",
  Note: "Ideas",
  Link: "Resources",
} as const;
const oldItemSchema = itemSchema.extend({
  kind: z
    .enum(Object.keys(legacyCategories) as (keyof typeof legacyCategories)[])
    .optional(),
  title: z.string().min(1),
  status: z.enum([...statuses, "Continue"]),
  tags: tags.optional(),
  creator: z.string().optional(),
  series: z.string().optional(),
  episode: z.string().optional(),
  resume: z.string().optional(),
  note: z.string().optional(),
  url: z.string().optional(),
  minutes: z.number().optional(),
  context: z.string().optional(),
});

function migrateItem(value: unknown) {
  const {
    kind,
    creator,
    series,
    episode,
    resume,
    note,
    url,
    minutes,
    context,
    ...item
  } = parse(oldItemSchema, value);
  const titleLink = kind && safeShelfUrl(item.title) ? item.title : undefined;
  if (titleLink) item.title = shelfTitle(undefined, titleLink);
  if (kind) item.category ??= legacyCategories[kind];
  if (note !== undefined)
    item.notes = item.notes ? [item.notes, note].join("\n\n") : note;
  const metadata = [
    url,
    titleLink && titleLink !== url && titleLink,
    creator && "Creator: " + creator,
    series && "Series: " + series,
    episode && "Episode: " + episode,
    resume && "Resume: " + resume,
    minutes !== undefined && minutes + " min",
    context && "Context: " + context,
  ].filter(Boolean);
  if (metadata.length)
    item.description = [item.description, ...metadata]
      .filter(Boolean)
      .join("\n");
  if (item.status === "Continue") item.status = "In progress";
  return reading({ ...item, tags: item.tags ?? [] });
}

const storedShelf = z.object({
  shelf: z.array(z.unknown()).optional(),
  shelfTags: catalogSchema.optional(),
});
export function migrateShelf(state: unknown): ShelfState {
  const raw = parse(storedShelf, state === undefined ? {} : state);
  const shelf = (raw.shelf ?? []).map(migrateItem);
  if (new Set(shelf.map((row) => row.id)).size !== shelf.length)
    throw new RangeError("Duplicate Shelf ID.");
  const catalog = new Map<string, { name: string; pinned: boolean }>();
  for (const row of raw.shelfTags ?? []) {
    const key = tagKey(row.name);
    const previous = catalog.get(key);
    catalog.set(key, {
      name: previous?.name ?? parse(tag, cleanTag(row.name)),
      pinned: !!(previous?.pinned || row.pinned),
    });
  }
  const names = new Map([...catalog].map(([key, row]) => [key, row.name]));
  for (const row of shelf) {
    row.tags = canonicalTags(names, row.tags);
    if (row.status !== "Up next") delete row.queuePosition;
  }
  reindex({ shelf });
  return { shelf, shelfTags: [...catalog.values()] };
}

function inRange(value?: string, from?: string, to?: string) {
  return (
    (!from || (!!value && value >= from)) && (!to || (!!value && value <= to))
  );
}

const titleOrder = new Intl.Collator("en", {
  sensitivity: "base",
  numeric: true,
});
export function searchShelf(entries: Reading[], input: Search = {}) {
  const q = parse(searchSchema, input);
  if (q.minRating && q.maxRating && q.minRating > q.maxRating)
    throw new RangeError("Minimum rating exceeds maximum rating.");
  for (const field of ["saved", "started", "finished"] as const) {
    const from = q[`${field}From`],
      to = q[`${field}To`];
    if (from && to && from > to)
      throw new RangeError(`${field}From must be on or before ${field}To.`);
  }
  const terms = tagKey(q.query ?? "")
    .split(" ")
    .filter(Boolean);
  const wanted = q.tags?.map(tagKey) ?? [];
  const includeArchived = q.status || q.id || terms.length || wanted.length;
  const matches = entries.filter((item) => {
    if (q.id && item.id !== q.id) return false;
    if (
      q.view === "Continue" &&
      item.status !== "In progress" &&
      item.status !== "Paused"
    )
      return false;
    if (q.view === "Up next" && item.status !== "Up next") return false;
    if (!includeArchived && item.status === "Archived") return false;
    if (q.status && q.status !== "All" && q.status !== item.status)
      return false;
    if (q.category && item.category !== q.category) return false;
    if (q.section && shelfSection(item.category) !== q.section) return false;
    if (q.rating && item.rating !== q.rating) return false;
    if (q.minRating && (!item.rating || item.rating < q.minRating))
      return false;
    if (q.maxRating && (!item.rating || item.rating > q.maxRating))
      return false;
    if (
      !inRange(item.savedOn, q.savedFrom, q.savedTo) ||
      !inRange(item.startedOn, q.startedFrom, q.startedTo) ||
      !inRange(item.finishedOn, q.finishedFrom, q.finishedTo)
    )
      return false;
    if (!wanted.every((name) => item.tags.some((t) => tagKey(t) === name)))
      return false;
    if (
      q.flags?.some(
        (flag) => !(flag === "hasNotes" ? hasNotes(item) : item[flag]),
      )
    )
      return false;
    if (!terms.length) return true;
    const text = tagKey(
      [item.title, item.description, item.notes, ...item.tags].join(" "),
    );
    return terms.every((term) => text.includes(term));
  });

  const field = q.sort ?? "savedOn";
  const direction = q.direction ?? (field === "title" ? "asc" : "desc");
  matches.sort((a, b) => {
    if (q.view === "Up next") return queueOrder(a, b);
    if (q.view === "Continue") {
      const priority =
        Number(a.status === "Paused") - Number(b.status === "Paused") ||
        Number(!!b.pinned) - Number(!!a.pinned);
      if (priority) return priority;
    }
    const left = a[field],
      right = b[field];
    if (left === undefined || right === undefined)
      return Number(left === undefined) - Number(right === undefined);
    const order =
      typeof left === "number" && typeof right === "number"
        ? left - right
        : titleOrder.compare(String(left), String(right));
    return direction === "asc" ? order : -order;
  });
  const offset = q.offset ?? 0;
  return matches.slice(offset, q.limit ? offset + q.limit : undefined);
}
