export function validDesk(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const doc = value as Record<string, any>;
  if (
    doc.schema !== 1 ||
    doc.timeZone !== "America/Toronto" ||
    !doc.data ||
    !doc.prefs?.look?.theme ||
    !Array.isArray(doc.prefs.favorites)
  )
    return false;
  const { items, logs, series, boundaries } = doc.data;
  if (
    ![items, logs, series, boundaries, doc.prefs.categories].every(
      Array.isArray,
    )
  )
    return false;
  const ids = new Set<string>();
  for (const item of items) {
    if (
      !item ||
      typeof item.id !== "string" ||
      ids.has(item.id) ||
      typeof item.title !== "string" ||
      typeof item.category !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
      !["task", "routine", "event", "flex"].includes(item.kind)
    )
      return false;
    if (
      item.source &&
      (typeof item.source.url !== "string" ||
        !/^https:\/\/(app\.notion\.com|www\.notion\.so)\//.test(
          item.source.url,
        ))
    )
      return false;
    for (const t of [item.start, item.end])
      if (t !== null && (!Number.isInteger(t) || t < 0 || t > 1440))
        return false;
    ids.add(item.id);
  }
  return doc.prefs.categories.every(
    (c: Record<string, unknown>) =>
      c &&
      typeof c.name === "string" &&
      typeof c.color === "string" &&
      /^#[0-9a-f]{6}$/i.test(c.color),
  );
}
