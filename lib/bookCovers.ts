import { z } from "zod";

const label = z.string().trim().min(1).max(240);
export const coverSchema = z.discriminatedUnion("source", [
  z.strictObject({
    source: z.literal("openlibrary"),
    id: z.string().regex(/^[1-9]\d{0,14}$/),
    title: label,
    author: label.optional(),
  }),
  z.strictObject({
    source: z.literal("google"),
    id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    title: label,
    author: label.optional(),
  }),
]);
export type BookCover = z.infer<typeof coverSchema>;
export type CoverEntry = {
  id: string;
  title: string;
  cover: BookCover | null;
  manual?: boolean;
};

// Render only provider IDs. Never accept remote image URLs from a book or API response.
export function coverUrl(cover: BookCover) {
  return cover.source === "openlibrary"
    ? `https://covers.openlibrary.org/b/id/${cover.id}-M.jpg?default=false`
    : `https://books.google.com/books/content?id=${cover.id}&printsec=frontcover&img=1&zoom=1&source=gbs_api`;
}
