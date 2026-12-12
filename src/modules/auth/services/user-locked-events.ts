/**
 * USER_LOCKED semantic event — BE-owned authoring source and emission helper.
 *
 * The login flow detects the security fact; this module owns only the governed
 * event contract and emission mechanics. The platform envelope is composed by
 * `makeDomainEventEmitter` — callers never write `event`.
 */
import { z } from "zod";
import { deriveModuleEventsDecl, LANG_RE, makeDomainEventEmitter } from "@primebrick/sdk";

export const USER_LOCKED_SUBJECT = "events.api.user_profile.on.locked" as const;

const USER_LOCKED_SNAPSHOT = z.object({
  uuid: z.string().uuid().meta({ description: "Locked user_profiles row uuid." }),
  email: z.string().email().optional().meta({ description: "User email address — the notification recipient when present." }),
  display_name: z.string().optional().meta({ description: "User display name." }),
  idp_username: z.string().optional().meta({ description: "IDP-side username mirror, never the canonical identity." }),
  idp_org: z.string().optional().meta({ description: "IDP organization mirror." }),
});

const USER_LOCKED_PAYLOAD = z.object({
  entity: USER_LOCKED_SNAPSHOT.meta({
    description: "Direct snapshot of the locked user profile — never before/after/delta.",
  }),
  notification: z.object({
    language_iso: z.string().regex(LANG_RE).meta({
      format: "lang",
      description: "Resolved notification language: user preference, org default, then en-US fallback.",
    }),
  }).meta({ description: "Recipient-facing notification context resolved at the source." }),
  lockout: z.object({
    attempted_username: z.string().min(1).meta({ description: "Username submitted in the locked login attempt." }),
    locked_minutes: z.number().int().positive().optional().meta({ description: "Lockout duration in minutes when the IDP reports it." }),
    event_at: z.iso.datetime().meta({ description: "RFC 3339 timestamp of the lockout observation." }),
  }).meta({ description: "Security lockout facts observed by the authentication flow." }),
});

export const USER_LOCKED_EVENT_SOURCES = {
  [USER_LOCKED_SUBJECT]: {
    schema: USER_LOCKED_PAYLOAD,
    payload_schema: z.toJSONSchema(USER_LOCKED_PAYLOAD),
    label_key: "app.events.user_locked.label",
    description_key: "app.events.user_locked.desc",
    entity: { entity: "user_profile", table: "user_profiles" },
  },
} as const;

export const USER_LOCKED_EVENTS_DECL = deriveModuleEventsDecl(USER_LOCKED_EVENT_SOURCES);

const emitDomainEvent = makeDomainEventEmitter({
  serviceCode: "api",
  events: USER_LOCKED_EVENT_SOURCES,
});

export interface EmitUserLockedEventInput {
  user: {
    uuid: string;
    email?: string;
    display_name?: string;
    idp_username?: string;
    idp_org?: string;
  };
  attempted_username: string;
  locked_minutes?: number;
  language_iso: string;
  event_at: string;
  headers?: Record<string, string>;
}

export interface EmitUserLockedEventDeps {
  /** Atomic business-onset gate — Redis `SET NX PX` in production, injected in tests. */
  acquire_onset: (key: string, ttl_ms: number) => Promise<boolean>;
}

export function userLockedOnsetKey(userUuid: string): string {
  return `primebrick:auth:user_locked:${userUuid}`;
}

export async function emitUserLockedEvent(
  input: EmitUserLockedEventInput,
  deps: EmitUserLockedEventDeps,
): Promise<boolean> {
  const ttlMs = Math.max(1, input.locked_minutes ?? 1) * 60_000;
  const acquired = await deps.acquire_onset(userLockedOnsetKey(input.user.uuid), ttlMs);
  if (!acquired) return false;
  await emitDomainEvent.emit(USER_LOCKED_SUBJECT, {
    actor: "system:api",
    entity: { uuid: input.user.uuid },
    headers: input.headers,
    payload: {
      entity: { ...input.user },
      notification: { language_iso: input.language_iso },
      lockout: {
        attempted_username: input.attempted_username,
        ...(input.locked_minutes !== undefined ? { locked_minutes: input.locked_minutes } : {}),
        event_at: input.event_at,
      },
    },
  });
  return true;
}

export interface UserLockedLoginFailureInput {
  attempted_username: string;
  idp_org: string;
  failure_reason: string;
  headers?: Record<string, string>;
}

export interface UserLockedLoginFailureDeps extends EmitUserLockedEventDeps {
  find_user: (attempted_username: string, idp_org: string) => Promise<EmitUserLockedEventInput["user"] | null>;
  find_ui_locale: (user_uuid: string) => Promise<unknown>;
  default_language_iso: () => Promise<string | undefined> | string | undefined;
}

export function parseUserLockedMinutes(failure_reason: string): number | undefined {
  const match = /locked for (\d+) minutes?/i.exec(failure_reason);
  return match ? Number.parseInt(match[1]!, 10) : undefined;
}

export async function emitUserLockedForLoginFailure(
  input: UserLockedLoginFailureInput,
  deps: UserLockedLoginFailureDeps,
): Promise<boolean> {
  if (!/too many times/i.test(input.failure_reason)) return false;
  const user = await deps.find_user(input.attempted_username, input.idp_org);
  if (!user) return false;
  const preferred = await deps.find_ui_locale(user.uuid);
  const configured = await deps.default_language_iso();
  const language_iso = typeof preferred === "string" && preferred.length > 0
    ? preferred
    : configured ?? "en-US";
  return emitUserLockedEvent({
    user,
    attempted_username: input.attempted_username,
    locked_minutes: parseUserLockedMinutes(input.failure_reason),
    language_iso,
    event_at: new Date().toISOString(),
    headers: input.headers,
  }, deps);
}
