import { expect, test } from "@playwright/test";
import { getGlobalDispatcher, MockAgent, setGlobalDispatcher } from "undici";
import { readDeskSince } from "../server/storage";

test("each desk poll makes one uncached conditional Blob read and skips the body on 304", async () => {
  // Blob imports Undici's fetch directly. Block unmatched requests, including
  // retries and accidental second reads, even when running on a linked machine.
  const previous = getGlobalDispatcher();
  const env = process.env;
  const mock = new MockAgent();
  mock.disableNetConnect();
  try {
    setGlobalDispatcher(mock);
    // A synthetic, unexpired token keeps the SDK from trying the Vercel CLI.
    const payload = Buffer.from(JSON.stringify({ exp: 4102444800 })).toString(
      "base64url",
    );
    process.env = {
      NODE_ENV: "test",
      BLOB_STORE_ID: "fixture",
      VERCEL_OIDC_TOKEN: `test.${payload}.stub`,
    };
    const store = mock.get("https://fixture.private.blob.vercel-storage.com");
    const read = (revision: string) =>
      store.intercept({
        method: "GET",
        path: "/workspace/desk.json?cache=0",
        headers: { "accept-encoding": "identity", "if-none-match": revision },
      });
    const record = { version: "v2", document: { schema: 1 } };
    const etag = '"second"';
    read('"first"').reply(200, record, { headers: { etag } });
    expect(await readDeskSince('"first"')).toEqual({ record, etag });
    mock.assertNoPendingInterceptors();

    read(etag).reply(304);
    expect(await readDeskSince(etag)).toBeNull();
    mock.assertNoPendingInterceptors();
  } finally {
    process.env = env;
    setGlobalDispatcher(previous);
    await mock.close();
  }
});
