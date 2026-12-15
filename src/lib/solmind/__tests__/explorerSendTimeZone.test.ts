import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isExplorerSendTimeZone, isExplorerSendUtcOffsetMinutes, parseExplorerConversationCommand, readExplorerSendTimeZone,
} from "../explorerConversationContract";

// Memory step 2 (2026-11-17, design question 3): the Explorer's time zone and offset travel with the Send.
const OPERATION = "00000000-0000-4000-8000-000000000008";
const send = (extra: Record<string, unknown> = {}) => ({ kind: "send", operationId: OPERATION, expectedRevision: 0, body: "A message.", ...extra });
afterEach(() => { vi.restoreAllMocks(); });

describe("memory step 2: the Send command's optional time zone and offset", () => {
  it("accepts a Send without them, with either, with both, and beside a reply choice", () => {
    expect(parseExplorerConversationCommand(send())).toEqual(send());
    expect(parseExplorerConversationCommand(send({ timeZone: "America/Chicago" }))).toEqual(send({ timeZone: "America/Chicago" }));
    expect(parseExplorerConversationCommand(send({ utcOffsetMinutes: -360 }))).toEqual(send({ utcOffsetMinutes: -360 }));
    const both = send({ timeZone: "Asia/Kolkata", utcOffsetMinutes: 330, replyChoice: true });
    expect(parseExplorerConversationCommand(both)).toEqual(both);
    for (const zone of ["UTC", "Etc/GMT+5", "Etc/GMT-14", "America/Argentina/Buenos_Aires", "x".repeat(64)]) {
      expect(parseExplorerConversationCommand(send({ timeZone: zone }))).not.toBeNull();
    }
    for (const offset of [-840, -1, 0, 1, 840]) expect(parseExplorerConversationCommand(send({ utcOffsetMinutes: offset }))).not.toBeNull();
  });

  it("refuses an invalid zone or offset, and refuses the fields on any other command", () => {
    for (const timeZone of ["", "x".repeat(65), "America/New York", "Europe/Z\u{fc}rich", "UTC;drop", "a\nb", 5, null, ["UTC"]]) {
      expect(parseExplorerConversationCommand(send({ timeZone }))).toBeNull();
      expect(isExplorerSendTimeZone(timeZone)).toBe(false);
    }
    for (const utcOffsetMinutes of [-841, 841, 0.5, Number.NaN, Number.POSITIVE_INFINITY, "60", null, [0]]) {
      expect(parseExplorerConversationCommand(send({ utcOffsetMinutes }))).toBeNull();
      expect(isExplorerSendUtcOffsetMinutes(utcOffsetMinutes)).toBe(false);
    }
    expect(parseExplorerConversationCommand(send({ timezone: "UTC" }))).toBeNull();
    expect(parseExplorerConversationCommand({ kind: "end_conversation", operationId: OPERATION, expectedRevision: 0,
      conversationId: OPERATION, timeZone: "UTC" })).toBeNull();
  });

  it("the browser's reading gives minutes east of UTC and a zone name, and leaves out what it cannot tell", () => {
    const date = (westMinutes: number) => ({ getTimezoneOffset: () => westMinutes }) as unknown as Date;
    const zone = (timeZone: unknown) => vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function () {
      return { resolvedOptions: () => ({ timeZone }) };
    } as unknown as typeof Intl.DateTimeFormat);
    zone("America/Chicago");
    // Chicago in winter: getTimezoneOffset() is 360 minutes west, so the Send carries -360.
    expect(readExplorerSendTimeZone(date(360))).toEqual({ timeZone: "America/Chicago", utcOffsetMinutes: -360 });
    expect(readExplorerSendTimeZone(date(-330))).toEqual({ timeZone: "America/Chicago", utcOffsetMinutes: 330 });
    const utc = readExplorerSendTimeZone(date(0));
    expect(utc).toEqual({ timeZone: "America/Chicago", utcOffsetMinutes: 0 });
    expect(Object.is(utc.utcOffsetMinutes, 0)).toBe(true);
    // A zone the checks would refuse, or none, is left out: the fields never cause a refused Send.
    for (const bad of [undefined, "", "Not A Zone", 7]) {
      vi.restoreAllMocks(); zone(bad);
      const read = readExplorerSendTimeZone(date(60));
      expect(read).toEqual({ utcOffsetMinutes: -60 });
      expect(parseExplorerConversationCommand(send(read))).not.toBeNull();
    }
    vi.restoreAllMocks();
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function () { throw new Error("no_intl"); } as unknown as typeof Intl.DateTimeFormat);
    expect(readExplorerSendTimeZone(date(Number.NaN))).toEqual({});
    expect(readExplorerSendTimeZone(date(10_000))).toEqual({});
    vi.restoreAllMocks();
    // On this machine, whatever it is: what is read always passes the command's own checks.
    expect(parseExplorerConversationCommand(send(readExplorerSendTimeZone()))).not.toBeNull();
  });
});
