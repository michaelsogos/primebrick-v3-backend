/**
 * USER_LOCKED semantic emission — canonical RED spec.
 *
 * End-user/security contract encoded here before implementation:
 *  1. the semantic subject is exactly events.api.user_profile.on.locked;
 *  2. the emitted envelope is platform-owned schema:3 and identifies the
 *     user_profiles row through event.uuid;
 *  3. emission carries the enriched payload needed by declarative reactions —
 *     recipient snapshot, notification language, attempted username and
 *     lockout metadata;
 *  4. the onset gate is business-level: a second observation inside the same
 *     lockout window does not publish another event (NATS transport dedupe
 *     cannot know this);
 *  5. malformed emissions are rejected before any publish.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { NatsClient } from "@primebrick/sdk";
import {
  emitUserLockedEvent,
  USER_LOCKED_EVENT_SOURCES,
  USER_LOCKED_SUBJECT,
} from "../user-locked-events.js";

const USER_UUID = "019ae31f-7f6c-7b0a-9a70-9f91a2f52a01";
const EVENT_AT = "2026-12-12T12:00:00.000Z";

function input() {
  return {
    user: {
      uuid: USER_UUID,
      email: "mario.rossi@example.com",
      display_name: "Mario Rossi",
      idp_username: "mario.rossi",
      idp_org: "acme",
    },
    attempted_username: "mario.rossi",
    locked_minutes: 5,
    language_iso: "it-IT",
    event_at: EVENT_AT,
  } as const;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("USER_LOCKED semantic event emission", () => {
  it("declares exactly the governed user_profile locked subject", () => {
    expect(USER_LOCKED_SUBJECT).toBe("events.api.user_profile.on.locked");
    expect(Object.keys(USER_LOCKED_EVENT_SOURCES)).toEqual([USER_LOCKED_SUBJECT]);
    expect(USER_LOCKED_EVENT_SOURCES[USER_LOCKED_SUBJECT].entity).toEqual({
      entity: "user_profile",
      table: "user_profiles",
    });
  });

  it("publishes one schema:3 platform envelope plus the enriched domain payload", async () => {
    const publish = vi.spyOn(NatsClient, "publish").mockResolvedValue(1n);
    const emitted = await emitUserLockedEvent(input(), {
      acquire_onset: async () => true,
    });

    expect(emitted).toBe(true);
    expect(publish).toHaveBeenCalledTimes(1);
    const [subject, wire] = publish.mock.calls[0] as unknown as [string, Record<string, any>];
    expect(subject).toBe(USER_LOCKED_SUBJECT);
    expect(wire.event).toMatchObject({
      schema: 3,
      service: "api",
      subject: USER_LOCKED_SUBJECT,
      emitted_by: "system:api",
      action: "locked",
      entity: "user_profile",
      uuid: USER_UUID,
    });
    expect(typeof wire.event.emitted_at).toBe("string");
    expect(wire.entity).toEqual({
      uuid: USER_UUID,
      email: "mario.rossi@example.com",
      display_name: "Mario Rossi",
      idp_username: "mario.rossi",
      idp_org: "acme",
    });
    expect(wire.notification).toEqual({ language_iso: "it-IT" });
    expect(wire.lockout).toEqual({
      attempted_username: "mario.rossi",
      locked_minutes: 5,
      event_at: EVENT_AT,
    });
    expect(wire.entity_diff).toBeUndefined();
  });

  it("does not publish a second semantic event when the onset gate is already owned", async () => {
    const publish = vi.spyOn(NatsClient, "publish").mockResolvedValue(1n);
    const emitted = await emitUserLockedEvent(input(), {
      acquire_onset: async () => false,
    });

    expect(emitted).toBe(false);
    expect(publish).not.toHaveBeenCalled();
  });

  it("rejects malformed payloads before any publish", async () => {
    const publish = vi.spyOn(NatsClient, "publish").mockResolvedValue(1n);
    await expect(
      emitUserLockedEvent(
        {
          ...input(),
          user: { ...input().user, email: "not-an-email" },
        },
        { acquire_onset: async () => true },
      ),
    ).rejects.toThrow();
    expect(publish).not.toHaveBeenCalled();
  });
});
