import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Item } from "../lib/planner";
import { plannerId } from "../lib/plannerRead";
import { block, type CalendarState } from "../lib/googleCalendar";
import { localFolder } from "../server/access";
import type { Grant } from "../server/mcpAuth";
import { decideChange, inbox, submitChange } from "../server/scheduleChanges";
import { readDesk, updateDesk } from "../server/storage";

// Direct calls into local storage. No browser, network, live grant or server.
const date = "2099-03-01";
const task: Item = {
  id: "errand",
  title: "Pick up parcel",
  category: "General",
  kind: "task",
  date,
  start: 600,
  end: 630,
};
const published = {
  source: "published",
  calendarId: "destination",
  eventId: "one",
} as const;
const grant: Grant = {
  id: "test",
  name: "Example",
  clientHash: "example",
  resource: "https://example.test/mcp",
  redirectUri: "https://example.test/callback",
  createdAt: "2027-03-01",
  expiresAt: "2099-03-01",
  active: { accessHash: "example", until: Date.now() + 60000, generation: 1 },
  mode: "direct",
  changes: true,
};
const documentWith = (items: Item[], calendar?: CalendarState) => ({
  schema: 1,
  timeZone: "America/Toronto",
  prefs: { favorites: [], categories: [], look: { theme: "timeline" } },
  data: { items, logs: [], series: [], boundaries: [], calendar },
});

async function workspace(items: Item[], run: () => Promise<void>) {
  const dir = test.info().outputPath();
  const { DESK_MODE, DESK_LOCAL_DIR } = process.env;
  try {
    process.env.DESK_MODE = "local";
    process.env.DESK_LOCAL_DIR = dir;
    expect(localFolder()).toBe(dir);
    writeFileSync(
      join(dir, "desk.json"),
      JSON.stringify({ version: "initial", document: documentWith(items) }),
    );
    await run();
  } finally {
    if (DESK_MODE === undefined) delete process.env.DESK_MODE;
    else process.env.DESK_MODE = DESK_MODE;
    if (DESK_LOCAL_DIR === undefined) delete process.env.DESK_LOCAL_DIR;
    else process.env.DESK_LOCAL_DIR = DESK_LOCAL_DIR;
  }
}

async function editAndPropose() {
  const edit = await submitChange(grant, {
    requestId: "edit",
    version: "initial",
    direct: true,
    changes: [
      { action: "edit", date, id: plannerId(task), title: "Collect parcel" },
    ],
  });
  const proposal = await submitChange(grant, {
    requestId: "suggest",
    version: edit.version,
    direct: false,
    changes: [{ action: "complete", date, id: plannerId(task) }],
  });
  return { edit, proposal };
}
const fixture = async () => {
  const { record } = await readDesk();
  return {
    ...inbox(record, [grant]),
    document: record.document as ReturnType<typeof documentWith>,
  };
};

for (const [action, initial, latest] of [
  ["new", undefined, published],
  ["replaced", published, { ...published, eventId: "two" }],
  ["removed", published, undefined],
] as const) {
  test(`a ${action} published link survives planner undo and leaves the preview reviewable`, async () => {
    await workspace([{ ...task, google: initial }], async () => {
      const { edit, proposal } = await editAndPropose();
      const { document } = await fixture();
      const row = { ...document.data.items[0], google: latest };
      const calendar = {
        destination: published.calendarId,
        links: latest
          ? [
              {
                itemId: row.id,
                eventId: latest.eventId,
                base: block(row, [row])!,
              },
            ]
          : [],
      };
      await updateDesk(documentWith([row], calendar), edit.version);
      const { proposals, version } = await fixture();
      expect(proposals).toContainEqual(
        expect.objectContaining({ id: edit.id, canUndo: true }),
      );
      expect(proposals).toContainEqual(
        expect.objectContaining({ id: proposal.id, status: "pending" }),
      );
      await expect(
        decideChange({ id: edit.id, version: edit.version, action: "undo" }, [
          grant,
        ]),
      ).rejects.toThrow(/planner changed/);
      await decideChange({ id: edit.id, version, action: "undo" }, [grant]);
      const restored = await fixture();
      expect(restored.document.data.items).toEqual([
        { ...task, google: latest },
      ]);
      expect(restored.document.data.calendar).toEqual(calendar);
      expect(restored.proposals.find((p) => p.id === proposal.id)?.status).toBe(
        "stale",
      );
    });
  });
}

test("undoing a newly published addition retains the Google pair for removal review", async () => {
  await workspace([], async () => {
    const edit = await submitChange(grant, {
      requestId: "new",
      version: "initial",
      direct: true,
      changes: [
        { action: "add", date, title: "Study", start: "13:00", end: "14:00" },
      ],
    });
    const { document } = await fixture();
    const row = { ...document.data.items[0], google: published };
    const calendar = {
      destination: published.calendarId,
      links: [
        {
          itemId: row.id,
          eventId: published.eventId,
          base: block(row, [row])!,
        },
      ],
    };
    await updateDesk(documentWith([row], calendar), edit.version);
    await decideChange(
      { id: edit.id, version: (await fixture()).version, action: "undo" },
      [grant],
    );
    const restored = await fixture();
    expect(restored.document.data.items).toEqual([]);
    expect(restored.document.data.calendar).toEqual(calendar);
  });
});

test("publication on the proposal date and a real edit on another day preserve only the proposal", async () => {
  const other = { ...task, id: "other", date: "2099-03-02" };
  await workspace([task, other], async () => {
    const { edit, proposal } = await editAndPropose();
    const { document } = await fixture();
    await updateDesk(
      documentWith([
        { ...document.data.items[0], google: published },
        { ...other, start: 590 },
      ]),
      edit.version,
    );
    const { proposals, version } = await fixture();
    expect(proposals.find((p) => p.id === edit.id)?.canUndo).toBe(false);
    expect(proposals.find((p) => p.id === proposal.id)?.status).toBe("pending");
    await decideChange({ id: proposal.id, version, action: "approve" }, [
      grant,
    ]);
    expect((await fixture()).document.data.items[0].completed).toBeTruthy();
  });
});

for (const changed of ["time", "incoming Google ID"]) {
  test(`a real change to ${changed} invalidates both approval and undo`, async () => {
    const imported: Item = {
      ...task,
      id: "import",
      kind: "event",
      start: 760,
      end: 790,
      google: { source: "import", calendarId: "incoming", eventId: "external" },
    };
    await workspace([task, imported], async () => {
      const { edit, proposal } = await editAndPropose();
      const { document } = await fixture();
      const updated = { ...document.data.items[0], google: published };
      if (changed === "time") updated.start = 590;
      else imported.google!.eventId = "different";
      await updateDesk(documentWith([updated, imported]), edit.version);
      const { proposals } = await fixture();
      expect(proposals.find((p) => p.id === edit.id)?.canUndo).toBe(false);
      expect(proposals.find((p) => p.id === proposal.id)?.status).toBe("stale");
    });
  });
}

test("a reviewed deletion preserves the previous Google block and undo restores auto end", async () => {
  const previous = {
    ...task,
    id: "before",
    title: "Review",
    start: 555,
    end: null,
    google: published,
  };
  const items = [previous, task];
  await workspace(items, async () => {
    const change = await submitChange(grant, {
      requestId: "remove",
      version: "initial",
      direct: true,
      changes: [{ action: "delete", date, id: plannerId(task) }],
    });
    expect(change.status).toEqual("pending");
    expect(change.preview[1]).toMatchObject({
      indirect: true,
      before: { end: "10:00", automaticEnd: true },
      after: { end: "10:00", automaticEnd: false },
    });
    expect((await fixture()).document.data.items).toEqual(items);
    await decideChange(
      { id: change.id, version: change.version, action: "approve" },
      [grant],
    );
    const approved = await fixture();
    const remaining = approved.document.data.items;
    expect(remaining).toEqual([{ ...previous, end: task.start }]);
    expect(block(remaining[0], remaining)).toEqual(block(previous, items));
    await decideChange(
      { id: change.id, version: approved.version, action: "undo" },
      [grant],
    );
    expect((await fixture()).document.data.items).toEqual(items);
  });
});
