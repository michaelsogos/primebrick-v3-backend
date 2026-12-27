/**
 * Wire-trap spec — legacy entity-router BulkItemsSchema vs ext-json bigint.
 *
 * Mirror of the lancelot spec: ext-json hydrates every JSON integer bigint,
 * a plain z.number().int() version 400s every real bulk request. No legacy
 * be-v3 entity registers bulk permissions today — the trap is latent shared
 * machinery; this spec mounts a bulk-enabled synthetic entity and measures
 * real HTTP behavior through the real harness.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";

const mocks = vi.hoisted(() => ({
  PERMISSION_DECLARED_TEST: Symbol.for("primebrick.permission_declared"),
  service: {
    bulkDelete: vi.fn().mockResolvedValue([]),
    bulkRestore: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("../../modules/auth/rbac.middleware.js", () => ({
  PERMISSION_DECLARED: mocks.PERMISSION_DECLARED_TEST,
  rbacHandler: (perms: unknown[]) => {
    const declared = Array.isArray(perms) ? (perms as string[]) : [];
    const h: any = (req: any, _res: any, next: any) => {
      req.user = { id: "user-1", permissions: new Set(["*"]), isAdmin: true };
      next();
    };
    h[mocks.PERMISSION_DECLARED_TEST] = { declared };
    return h;
  },
}));

vi.mock("../../modules/auth/mfa-step-up.middleware.js", () => ({
  requireMfaStepUp: () => (_req: any, _res: any, next: any) => next(),
}));

vi.mock("../meta-assembler.js", () => ({ assembleMeta: () => ({ meta: true }) }));

vi.mock("../entity-write.js", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../entity-write.js")>();
  return {
    ...orig,
    runEntityWrite: async (
      _translations: unknown,
      fn: (tx: unknown) => Promise<unknown>,
      afterWrite?: () => void | Promise<void>,
    ) => {
      const result = await fn({});
      await afterWrite?.();
      return result;
    },
  };
});

import { makeEntityRouter } from "../entity-router.js";
import { mountRouter, type TestApp } from "../../controllers/http/__tests__/harness.js";
import { Permission } from "@primebrick/sdk";
import { Entity, EntityBase, Auditable, Deletable } from "@primebrick/dal-pg";

@Entity("test_entities")
class TestEntity extends Deletable(Auditable(EntityBase)) {}

const UUID = "123e4567-e89b-42d3-a456-426614174000";

let app: TestApp;
beforeAll(async () => {
  app = await mountRouter(
    makeEntityRouter({
      entityName: "test_entity",
      entity: TestEntity,
      meta: { columns: [] } as never,
      service: mocks.service as any,
      permissions: {
        bulkDelete: [Permission.ROLE_MAPPING_DELETE_SINGLE],
        bulkRestore: [Permission.ROLE_MAPPING_UPDATE_SINGLE],
      },
      schemas: {},
    }),
  );
});
afterAll(() => app.close());

describe("legacy entity-router bulk ops — ext-json wire trap", () => {
  it("bulk-delete accepts an integer version (hydrated bigint) — no 400", async () => {
    const res = await fetch(`${app.baseUrl}/api/v1/entities/test_entity/bulk-delete`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: [{ uuid: UUID, version: 3 }] }),
    });
    expect(res.status).toBe(200);
    expect(mocks.service.bulkDelete).toHaveBeenCalled();
    const items = mocks.service.bulkDelete.mock.calls.at(-1)?.[0];
    expect(typeof items[0].version).toBe("bigint");
    expect(items[0].version).toBe(3n);
  });

  it("bulk-restore accepts an integer version (hydrated bigint) — no 400", async () => {
    const res = await fetch(`${app.baseUrl}/api/v1/entities/test_entity/bulk-restore`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: [{ uuid: UUID, version: 7 }] }),
    });
    expect(res.status).toBe(200);
    const items = mocks.service.bulkRestore.mock.calls.at(-1)?.[0];
    expect(items[0].version).toBe(7n);
  });
});
