import { DEFAULT_TIME_ZONE } from "./clock.ts";
import { zoneOn, type Schedule } from "./schedule.ts";
import {
  type Block,
  type CalendarEntry,
  type CalendarState,
  type GoogleEvent,
  type Link,
  calendarPayload,
  instantAt,
  isDestination,
  marker,
  publishId,
  remoteBlock,
  sameBlock,
} from "./googleCalendar.ts";

export type CalendarConfig = { clientId: string; owner: string };
type TokenResponse = {
  access_token?: string;
  expires_in: number;
  error?: string;
};
export type TokenAPI = {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    login_hint: string;
    prompt: string;
    callback: (response: TokenResponse) => void;
    error_callback: () => void;
  }): { requestAccessToken: () => void };
  hasGrantedAllScopes: (
    token: TokenResponse,
    ...permissions: string[]
  ) => boolean;
};
const listScope =
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly";
const readScope = "https://www.googleapis.com/auth/calendar.events.readonly";
const writeScope = "https://www.googleapis.com/auth/calendar.app.created";
const googleRoot = "https://www.googleapis.com/calendar/v3";
const fields =
  "id,etag,iCalUID,summary,status,start,end,transparency,recurrence,recurringEventId,attendees(self,responseStatus),attendeesOmitted,extendedProperties(private)";
const encode = encodeURIComponent;
const calendarPath = (id: string) => "/calendars/" + encode(id) + "/events";
const errorText = (status: number) => {
  if (status === 401)
    return "Your Google access expired. Reconnect and try again.";
  if (status === 403)
    return "Check Calendar API access and the permissions you allowed for this Google account.";
  if (status === 412)
    return "That Google event changed. Refresh and review again.";
  if (status === 429) return "Google is busy. Wait a moment and refresh.";
  return "Google couldn’t confirm this action. Refresh before retrying.";
};
export class CalendarError extends Error {
  status: number;
  constructor(status: number) {
    super(errorText(status));
    this.status = status;
  }
}

// The OAuth token is held in memory in this tab. Browser reload, sign-out
// (which reloads the app), or Disconnect drops it. It never enters Desk data.
export class CalendarClient {
  #confirmed?: string;
  owner: string;
  publish: boolean;
  imports: boolean;
  expires: number;
  #token: string;
  constructor(
    owner: string,
    token: string,
    expires: number,
    publish: boolean,
    imports = !publish,
  ) {
    this.owner = owner;
    this.#token = token;
    this.expires = expires;
    this.publish = publish;
    this.imports = imports;
  }
  async request<T>(
    path: string,
    options: {
      method?: "PATCH" | "POST" | "DELETE";
      body?: unknown;
      etag?: string;
    } = {},
  ): Promise<T> {
    if (this.expires <= Date.now()) throw new CalendarError(401);
    if (options.method && !this.publish) throw new CalendarError(403);
    const response = await fetch(googleRoot + path, {
      method: options.method ?? "GET",
      headers: {
        Authorization: "Bearer " + this.#token,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.etag ? { "If-Match": options.etag } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new CalendarError(response.status);
    return response.status === 204 ? (undefined as T) : response.json();
  }

  async list<T>(path: string, query: Record<string, string>) {
    const all: T[] = [];
    let token: string | undefined;
    do {
      const params = new URLSearchParams(query);
      if (token) params.set("pageToken", token);
      const page: { items?: T[]; nextPageToken?: string } = await this.request(
        path + "?" + params,
      );
      all.push(...(page.items ?? []));
      token = page.nextPageToken;
    } while (token);
    return all;
  }
  async calendars() {
    this.#confirmed = undefined;
    return this.list<CalendarEntry>("/users/me/calendarList", {
      minAccessRole: "reader",
      maxResults: "250",
      fields: "nextPageToken,items(id,summary,primary,accessRole,description)",
    });
  }
  async pull(
    calendarId: string,
    range: { first: string; until: string },
    schedule?: Schedule,
  ) {
    if (!this.imports) throw new CalendarError(403);
    // Use a complete bounded snapshot. Google expands series and supplies
    // exceptions. Replace the old window only after every page succeeds.
    return this.list<GoogleEvent>(calendarPath(calendarId), {
      singleEvents: "true",
      showDeleted: "false",
      timeMin: instantAt(range.first, 0, zoneOn(schedule, range.first, 0)),
      timeMax: instantAt(range.until, 0, zoneOn(schedule, range.until, 0)),
      maxResults: "1000",
      fields: "nextPageToken,items(" + fields + ")",
    });
  }
  async published(id: string) {
    return this.list<GoogleEvent>(calendarPath(id), {
      showDeleted: "false",
      maxResults: "1000",
      fields: "nextPageToken,items(" + fields + ")",
    });
  }
  async destination(state: CalendarState) {
    if (state.destination && this.#confirmed === state.destination)
      return state.destination;
    const choices = (await this.calendars()).filter(isDestination);
    if (state.destination) {
      if (!choices.some((c) => c.id === state.destination))
        throw new RangeError(
          "The Desk calendar is missing or its description was changed. Reconnect it in Google first.",
        );
      this.#confirmed = state.destination;
      return state.destination;
    }
    if (choices.length > 1)
      throw new RangeError(
        "More than one Desk calendar was found. Check your calendars in Google before publishing.",
      );
    if (choices.length === 1) {
      this.#confirmed = choices[0].id;
      return choices[0].id;
    }
    const destination = await this.request<{ id: string }>("/calendars", {
      method: "POST",
      body: {
        summary: "Sunny’s Desk",
        description: marker,
        timeZone: DEFAULT_TIME_ZONE,
      },
    });
    this.#confirmed = destination.id;
    return destination.id;
  }

  async publishBlock(state: CalendarState, itemId: string, data: Block) {
    const payload = calendarPayload(data);
    const destination = await this.destination(state);
    const eventId = await publishId({ ...state, destination }, itemId);
    const path = calendarPath(destination);
    let event: GoogleEvent;
    try {
      event = await this.request<GoogleEvent>(path + "?sendUpdates=none", {
        method: "POST",
        body: {
          ...payload,
          id: eventId,
          visibility: "private",
          extendedProperties: { private: { deskBlock: eventId } },
        },
      });
    } catch (e) {
      // Recover an already-created copy after a response or Desk save was lost.
      if (!(e instanceof CalendarError && e.status === 409)) throw e;
      event = await this.request<GoogleEvent>(path + "/" + eventId);
    }
    if (
      event.id !== eventId ||
      event.extendedProperties?.private?.deskBlock !== eventId ||
      !sameBlock(remoteBlock(event, undefined, !!data.timing), data)
    )
      throw new RangeError(
        "Google already has a different version of this block. Check it in Google before trying again.",
      );
    return { destination, link: { itemId, eventId, base: data } };
  }
  async revise(
    state: CalendarState,
    link: Link,
    event: GoogleEvent,
    data: Block | null,
  ) {
    if (
      !state.destination ||
      !event.etag ||
      event.id !== link.eventId ||
      event.extendedProperties?.private?.deskBlock !== link.eventId ||
      event.attendees?.length ||
      event.attendeesOmitted ||
      event.recurrence ||
      event.recurringEventId
    )
      throw new RangeError(
        "Only a single linked event without guests can be changed here.",
      );
    const destination = await this.destination(state);
    const path =
      calendarPath(destination) +
      "/" +
      encode(link.eventId) +
      "?sendUpdates=none";
    if (!data)
      return this.request<void>(path, { method: "DELETE", etag: event.etag });
    const updated = await this.request<GoogleEvent>(path, {
      method: "PATCH",
      body: calendarPayload(data),
      etag: event.etag,
    });
    if (!sameBlock(remoteBlock(updated, undefined, !!data.timing), data))
      throw new CalendarError(412);
  }
}

export function authorizeCalendar(
  api: TokenAPI,
  config: CalendarConfig,
  publish: boolean,
  imports = !publish,
) {
  const requested = [listScope];
  if (publish) requested.push(writeScope);
  if (imports) requested.push(readScope);
  return new Promise<CalendarClient>((resolve, reject) => {
    const denied = () =>
      reject(
        new RangeError(
          "Calendar access wasn’t granted. You can reconnect at any time.",
        ),
      );
    const auth = api.initTokenClient({
      client_id: config.clientId,
      login_hint: config.owner,
      scope: ["openid", "email", ...requested].join(" "),
      include_granted_scopes: false,
      prompt: "",
      error_callback: denied,
      callback: async (response) => {
        try {
          if (
            !response.access_token ||
            response.error ||
            !api.hasGrantedAllScopes(response, ...requested)
          )
            return denied();
          const owner = await fetch(
            "https://openidconnect.googleapis.com/v1/userinfo",
            {
              headers: { Authorization: "Bearer " + response.access_token },
              cache: "no-store",
              credentials: "omit",
              redirect: "error",
              signal: AbortSignal.timeout(15000),
            },
          );
          if (!owner.ok) return denied();
          const user = await owner.json();
          if (
            user.email_verified !== true ||
            user.email?.toLowerCase() !== config.owner
          )
            throw new RangeError(
              "Choose the Google account you use for this desk.",
            );
          resolve(
            new CalendarClient(
              config.owner,
              response.access_token,
              Date.now() + Number(response.expires_in) * 1000 - 30000,
              publish,
              imports,
            ),
          );
        } catch (error) {
          reject(error);
        }
      },
    });
    auth.requestAccessToken();
  });
}
