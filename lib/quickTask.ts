import { addDays } from "./planner.ts";

export type QuickPatch = {
  title: string;
  category?: string;
  date?: string;
  start?: number;
  end?: number;
  minutes?: number;
  kind?: "task" | "flex";
};

function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= "1900-01-01" &&
    value <= "2100-12-31" &&
    !Number.isNaN(Date.parse(value)) &&
    addDays(value, 0) === value
  );
}

// Match literal labels, including spaces and punctuation. Prefer the longest
// match when, for instance, both "Writing #Club" and "Club" are categories.
function categorySuffix(title: string, categories: readonly string[]) {
  let match = "";
  for (const category of categories) {
    if (category.length <= match.length) continue;
    const index = title.length - category.length - 1;
    if (
      index >= 0 &&
      (index === 0 || /\s/.test(title[index - 1])) &&
      title[index] === "#" &&
      title.slice(index + 1).toLowerCase() === category.toLowerCase()
    ) {
      match = category;
    }
  }
  return match;
}

// Consume only a contiguous suffix. An unknown word stays in the title along
// with everything before it. Ambiguous instructions require manual editing.
export function parseQuickTask(
  title: string,
  date: string,
  categories: readonly string[],
): QuickPatch | null {
  const original = title.trimEnd();
  const patch: QuickPatch = { title: original };
  while (patch.title) {
    const tag = categorySuffix(patch.title, categories);
    if (tag) {
      if (patch.category) return null;
      patch.category = tag;
      patch.title = patch.title.slice(0, -tag.length - 1).trimEnd();
      continue;
    }

    const token = /\S+$/.exec(patch.title)?.[0];
    if (!token) break;
    const range = /^(\d{1,2}):([0-5]\d)[-–](\d{1,2}):([0-5]\d)$/.exec(token);
    const single = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(token);
    const flex = /^~(\d{1,4})(m|h)$/i.exec(token);
    const offset = /^@\+(\d{1,3})d$/i.exec(token);
    if (range) {
      const start = Number(range[1]) * 60 + Number(range[2]);
      const stop = Number(range[3]) * 60 + Number(range[4]);
      const end = stop < start ? stop + 1440 : stop;
      if (start >= 1440 || stop > 1440 || end === start || end - start >= 1440)
        break;
      if (patch.start !== undefined || patch.minutes) return null;
      patch.start = start;
      patch.end = end;
    } else if (single) {
      if (patch.start !== undefined || patch.minutes) return null;
      patch.start = Number(single[1]) * 60 + Number(single[2]);
    } else if (flex) {
      const minutes =
        Number(flex[1]) * (flex[2].toLowerCase() === "h" ? 60 : 1);
      if (minutes < 1 || minutes > 1440) break;
      if (patch.start !== undefined || patch.minutes) return null;
      patch.kind = "flex";
      patch.minutes = minutes;
    } else if (token.startsWith("@")) {
      const next =
        offset && validDate(date)
          ? addDays(date, Number(offset[1]))
          : token.slice(1);
      if (!validDate(next)) break;
      if (patch.date) return null;
      patch.date = next;
    } else break;
    patch.title = patch.title.slice(0, -token.length).trimEnd();
  }
  return patch.title && patch.title !== original ? patch : null;
}
