/**
 * oauth-public factory routes — S2 cheap-reads slice.
 *
 * RpcRoute declarations for the protocol-mandated discovery documents and
 * the public OpenAPI surface. Builders/services are the SAME ones the
 * legacy routers used — `buildAuthorizationServerMetadata` /
 * `buildProtectedResourceMetadata` (kept exported from
 * oauth-metadata.router.ts), `mergedOpenApiSpec`, `buildAggregatedOpenApiSpec`.
 * Error shape preservation: the discovery endpoints answered transport-level
 * `{error, error_description}` 500s pre-migration (NOT RFC7807) — replicated
 * byte-for-byte here.
 */

import type { IncomingMessage } from "node:http";
import { logger, getAuthConfig, type RpcRoute } from "@primebrick/sdk";
import { mergedOpenApiSpec } from "../../../openapi/spec.js";
import { buildAggregatedOpenApiSpec } from "../../../openapi/aggregated-spec.js";
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
} from "./oauth-metadata.router.js";
import { sendJson } from "../../../http/sdk-route-adapter.js";

/**
 * Raw-request variant of the legacy express `getPublicBaseUrl` — same
 * derivation (x-forwarded-proto/host, host fallback, fixed dev fallback).
 */
function publicBaseUrl(req: IncomingMessage): string {
  const fwdProto = req.headers["x-forwarded-proto"] as string | undefined;
  const fwdHost = req.headers["x-forwarded-host"] as string | undefined;
  const host = fwdHost ?? req.headers.host;
  if (host) return `${fwdProto ?? "http"}://${host}`;
  return "http://localhost:3001";
}

const IP_ONLY = { class: "auth-public", ip_only: true } as const;

export const oauthPublicRoutes: RpcRoute[] = [
  {
    method: "GET",
    path: "/.well-known/oauth-authorization-server",
    auth: "public",
    traffic: { ...IP_ONLY },
    handler: async ({ req, res }) => {
      try {
        const baseUrl = publicBaseUrl(req);
        const cfg = getAuthConfig();
        sendJson(res, await buildAuthorizationServerMetadata(baseUrl, cfg));
      } catch (err) {
        logger.error("AS metadata error:", { tags: ["mcp"], error: err });
        sendJson(res, {
          error: "server_error",
          error_description: err instanceof Error ? err.message : "Failed to build AS metadata",
        }, 500);
      }
    },
  },
  {
    method: "GET",
    path: "/.well-known/oauth-protected-resource/mcp",
    auth: "public",
    traffic: { ...IP_ONLY },
    handler: async ({ req, res }) => {
      try {
        const baseUrl = publicBaseUrl(req);
        const cfg = getAuthConfig();
        const oauthMetadata = await buildAuthorizationServerMetadata(baseUrl, cfg);
        const resourceServerUrl = new URL(`${baseUrl}/mcp`);
        sendJson(res, buildProtectedResourceMetadata(oauthMetadata, resourceServerUrl));
      } catch (err) {
        logger.error("PRM metadata error:", { tags: ["mcp"], error: err });
        sendJson(res, {
          error: "server_error",
          error_description: err instanceof Error ? err.message : "Failed to build PRM",
        }, 500);
      }
    },
  },
  {
    method: "GET",
    path: "/api/v1/openapi.json",
    auth: "public",
    traffic: { ...IP_ONLY },
    handler: async ({ res }) => {
      sendJson(res, mergedOpenApiSpec());
    },
  },
  {
    method: "GET",
    path: "/api/v1/openapi/aggregated.json",
    auth: "public",
    traffic: { ...IP_ONLY },
    handler: async ({ res }) => {
      sendJson(res, await buildAggregatedOpenApiSpec());
    },
  },
];
