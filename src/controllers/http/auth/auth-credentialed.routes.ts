/**
 * auth-credentialed factory routes — S3 credentialed core slice
 * (security-auth-bruteforce-hardening plan). THE brute-force surface:
 * login, refresh, logout, webauthn signin begin/finish, mfa verify +
 * challenge/refresh — the whole reason the campaign exists.
 *
 * Behavior preservation discipline (golden byte-comparison in
 * credentialed-migration.spec.ts):
 * - handlers call the SAME services with the SAME inputs the legacy routers used;
 * - body validation replicates validation.ts `validateBody` byte-exactly
 *   (severity HIGH, instance=path, extra.issues) — written directly, never thrown;
 * - cookies replicate Express res.cookie/res.clearCookie byte-format via
 *   src/http/cookie-serialize.ts;
 * - errors thrown here propagate through the adapter to the BE errorHandler.
 *
 * Keying table ratified in design review 2026-12-09 (see plan DOC RECEIPTS Turn 6):
 * - login + signin/begin: trim(username), lowercased ONLY when it contains '@'
 *   (matches Casdoor: isUsernameLowered=false → usernames case-sensitive,
 *   emails always lowercase-normalized);
 * - mfa verify + challenge/refresh: idp_username read from the UNVERIFIED JWT
 *   payload (keying is accounting, never auth);
 * - refresh/logout/signin-finish: explicit ip_only (informed choices — see plan).
 */

import { extJsonParse, parseCookieHeader, type RpcRoute, type TrafficKeyContext } from "@primebrick/sdk";
import type { z } from "zod";
import {
  LoginBodySchema,
  WebauthnSigninBeginSchema,
  WebauthnSigninFinishSchema,
  MfaLoginVerifySchema,
  MfaChallengeRefreshSchema,
} from "../../../modules/auth/dto.js";
import { makeAuthSessionService, makeWebauthnService, makeMfaService } from "./wiring.js";
import { buildUserFromClaims } from "../../../modules/auth/services/auth-session.service.js";
import { WebauthnService } from "../../../modules/auth/services/webauthn.service.js";
import { MfaService } from "../../../modules/auth/services/mfa.service.js";
import { sendJson } from "../../../http/sdk-route-adapter.js";
import { appendSetCookie, authCookies, serializeClearCookie } from "../../../http/cookie-serialize.js";

const SECURE = process.env.NODE_ENV === "production";

// ─── keying extractors (ratified table) ─────────────────────────────────────

/** trim; lowercase only for email-shaped input — exact Casdoor coherence. */
function usernameKey(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  if (!t) return null;
  return t.includes("@") ? t.toLowerCase() : t;
}

function loginUserKey(ctx: TrafficKeyContext): string | null {
  const body = ctx.body as { username?: unknown } | undefined;
  return usernameKey(body?.username);
}

/** idp_username from the UNVERIFIED JWT payload — accounting only, never auth. */
function mfaSubjectKey(ctx: TrafficKeyContext): string | null {
  const body = ctx.body as { mfa_challenge_token?: unknown } | undefined;
  const token = body?.mfa_challenge_token;
  if (typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = extJsonParse(Buffer.from(parts[1]!, "base64url").toString("utf-8")) as { idp_username?: unknown };
    return typeof payload.idp_username === "string" && payload.idp_username ? payload.idp_username : null;
  } catch {
    return null;
  }
}

// ─── validation replication (byte-exact validateBody shape) ─────────────────

function writeZodError(res: Parameters<typeof sendJson>[0], err: z.ZodError, instance: string): void {
  sendJson(res, {
    type: "/errors/validation-error",
    title: "Validation error",
    status: 400,
    detail: "Request validation failed",
    severity: "HIGH",
    internal_code: "VALIDATION_ERROR",
    instance,
    extra: {
      issues: err.issues.map((i) => ({
        path: i.path.join("."),
        code: i.code,
        message: i.message,
      })),
    },
  }, 400);
}

/** Returns parsed body or null after writing the 400 — caller returns early. */
function parseBody<T>(
  schema: z.ZodType<T>,
  body: unknown,
  res: Parameters<typeof sendJson>[0],
  instance: string,
): T | null {
  const r = schema.safeParse(body);
  if (!r.success) {
    writeZodError(res, r.error, instance);
    return null;
  }
  return r.data;
}

// ─── origin derivation — exact port of getBrowserOrigin ─────────────────────

function browserOrigin(req: { headers: Record<string, unknown> }): string {
  const headers = req.headers as Record<string, string | undefined>;
  if (headers.origin) return headers.origin;
  if (headers.referer) {
    try {
      const u = new URL(headers.referer);
      return `${u.protocol}//${u.host}`;
    } catch {
      // fall through
    }
  }
  return `http://${headers.host}`;
}

function requestCtx(req: { headers: Record<string, unknown>; socket?: { remoteAddress?: string } }): {
  ip_address: string | undefined;
  user_agent: string | undefined;
} {
  const headers = req.headers as Record<string, string | undefined>;
  return {
    ip_address: headers["x-forwarded-for"] ?? req.socket?.remoteAddress,
    user_agent: headers["user-agent"],
  };
}

// ─── routes ──────────────────────────────────────────────────────────────────

const IP_ONLY = { class: "auth-public", ip_only: true } as const;

export const authCredentialedRoutes: RpcRoute[] = [
  {
    method: "POST",
    path: "/api/v1/auth/login",
    auth: "public",
    body: (raw) => raw,
    traffic: { class: "auth-public", user_key: loginUserKey },
    handler: async ({ req, res, body }) => {
      const parsed = parseBody(LoginBodySchema, body, res, "/api/v1/auth/login");
      if (!parsed) return;
      const service = makeAuthSessionService();
      const outcome = await service.login(parsed, requestCtx(req));
      if ("mfa_required" in outcome) {
        sendJson(res, {
          success: false,
          mfa_required: true,
          mfa_challenge_token: outcome.mfa_challenge_token,
          available_factors: outcome.available_factors,
        });
        return;
      }
      appendSetCookie(res, authCookies(outcome.tokens, SECURE));
      sendJson(res, { success: true, user: buildUserFromClaims(outcome.claims) });
    },
  },
  {
    method: "POST",
    path: "/api/v1/auth/refresh",
    auth: "public",
    body: (raw) => raw,
    traffic: { ...IP_ONLY },
    handler: async ({ req, res }) => {
      const cookies = parseCookieHeader(req.headers.cookie);
      const refreshToken = cookies.refresh_token as string;
      const service = makeAuthSessionService();
      try {
        const { tokens, claims } = await service.refresh(refreshToken);
        appendSetCookie(res, authCookies(tokens, SECURE));
        sendJson(res, { success: true, user: buildUserFromClaims(claims) });
      } catch (err) {
        // clear invalid refresh token cookie on any auth failure — exact legacy behavior
        appendSetCookie(res, [serializeClearCookie("refresh_token", "/api/v1/auth/refresh")]);
        throw err;
      }
    },
  },
  {
    method: "POST",
    path: "/api/v1/auth/logout",
    auth: "public",
    body: (raw) => raw,
    traffic: { ...IP_ONLY },
    handler: async ({ res }) => {
      appendSetCookie(res, [
        serializeClearCookie("access_token", "/"),
        serializeClearCookie("refresh_token", "/api/v1/auth/refresh"),
      ]);
      sendJson(res, { success: true });
    },
  },
  {
    method: "POST",
    path: "/api/v1/auth/webauthn/signin/begin",
    auth: "public",
    body: (raw) => raw,
    traffic: { class: "auth-public", user_key: loginUserKey },
    handler: async ({ req, res, body }) => {
      const parsed = parseBody(WebauthnSigninBeginSchema, body, res, "/api/v1/auth/webauthn/signin/begin");
      if (!parsed) return;
      const result = await makeWebauthnService().signinBegin(parsed.username, browserOrigin(req));
      sendJson(res, result);
    },
  },
  {
    method: "POST",
    path: "/api/v1/auth/webauthn/signin/finish",
    auth: "public",
    body: (raw) => raw,
    traffic: { ...IP_ONLY },
    handler: async ({ req, res, body }) => {
      const parsed = parseBody(WebauthnSigninFinishSchema, body, res, "/api/v1/auth/webauthn/signin/finish");
      if (!parsed) return;
      const result = await makeWebauthnService().signinFinish(
        parsed.nonce,
        parsed.credential,
        browserOrigin(req),
        requestCtx(req),
      );
      // tokens ride the result for the transport layer — never serialized in the body
      const { tokens, ...publicResult } = result;
      appendSetCookie(res, authCookies(tokens, SECURE));
      sendJson(res, publicResult);
    },
  },
  {
    method: "POST",
    path: "/api/v1/auth/mfa/verify",
    auth: "public",
    body: (raw) => raw,
    traffic: { class: "auth-public", user_key: mfaSubjectKey },
    handler: async ({ req, res, body }) => {
      const parsed = parseBody(MfaLoginVerifySchema, body, res, "/api/v1/auth/mfa/verify");
      if (!parsed) return;
      const result = await makeMfaService().verifyAtLogin(
        parsed.mfa_challenge_token,
        parsed.factor_id,
        parsed.code,
        requestCtx(req),
      );
      appendSetCookie(res, authCookies(result.tokens, SECURE));
      sendJson(res, { success: true, user: buildUserFromClaims(result.claims as Record<string, unknown>) });
    },
  },
  {
    method: "POST",
    path: "/api/v1/auth/mfa/challenge/refresh",
    auth: "public",
    body: (raw) => raw,
    traffic: { class: "auth-public", user_key: mfaSubjectKey },
    handler: async ({ res, body }) => {
      const parsed = parseBody(MfaChallengeRefreshSchema, body, res, "/api/v1/auth/mfa/challenge/refresh");
      if (!parsed) return;
      const result = await makeMfaService().refreshLoginChallenge(parsed.mfa_challenge_token);
      sendJson(res, { success: true, ...result });
    },
  },
];
