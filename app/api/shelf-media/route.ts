import { mediaSchema } from "../../../lib/shelfMedia";
import { authorized, json, sameOrigin } from "../../../server/access";
import { readMedia } from "../../../server/shelfMedia";

export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await authorized())) return json({}, 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return json({}, 400);
  if (Number(request.headers.get("content-length")) > 2048)
    return json({}, 413);
  const body = await request.text();
  if (body.length > 2048) return json({}, 413);
  let input: unknown;
  try {
    input = JSON.parse(body);
  } catch {
    return json({}, 400);
  }
  const result = mediaSchema.safeParse(input);
  if (!result.success) return json({}, 400);
  try {
    const image = await readMedia(result.data);
    if (!image) return json({}, 404);
    return new Response(image.bytes, {
      headers: {
        "Content-Type": image.type,
        "Cache-Control": "private, no-store",
        "Cross-Origin-Resource-Policy": "same-origin",
        "X-Content-Type-Options": "nosniff",
        Vary: "Cookie",
        ...(image.appleId && { "X-Apple-Podcast-Id": image.appleId }),
      },
    });
  } catch {
    return json({}, 503);
  }
}
