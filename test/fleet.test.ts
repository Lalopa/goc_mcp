import assert from "node:assert/strict";
import test from "node:test";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { GocApiClient } from "../src/api-client.js";
import type { McpTracker } from "../src/tracker.js";
import { registerFleetTools } from "../src/tools/fleet.js";

test("fleet tools forward filters and omit payment inputs from tracking", async () => {
  const tools = new Map<string, (params: object) => Promise<unknown>>();
  const calls: unknown[] = [];
  const tracked: { inputParams: object }[] = [];
  const server = {
    registerTool(name: string, config: { annotations: { readOnlyHint: boolean } }, handler: (params: object) => Promise<unknown>) {
      assert.equal(config.annotations.readOnlyHint, !name.startsWith("service_cost_"));
      tools.set(name, handler);
    },
  } as unknown as McpServer;
  const client = {
    get: async (path: string, params?: object) => { calls.push([path, params]); return []; },
    getAndResetApiCallLog: () => [],
    writeCost: async (...args: unknown[]) => { calls.push(args); return {}; },
  } as unknown as GocApiClient;
  registerFleetTools(server, client, { logToolCall(entry: { inputParams: object }) { tracked.push(entry); } } as unknown as McpTracker);
  assert.equal(tools.size, 7);
  const from = "2026-11-01T00:00:00Z";
  await tools.get("fleet_equipment_list")!({ kind: "MAQUINARIA", page: 2 });
  await tools.get("fleet_equipment_detail")!({ equipment_id: 7 });
  await tools.get("fleet_service_events")!({ equipment_id: 7, from });
  await tools.get("fleet_diesel_tank")!({});
  await tools.get("equipment_costs")!({ equipment_id: 7, eventId: 4 });
  const payment = { eventId: 4, amountCents: 450000, paidOn: "2026-11-30", source: "Pablo", supplier: "Taller", concept: "Aceite" };
  await tools.get("service_cost_upsert")!({ externalKey: "office:1", ...payment });
  await tools.get("service_cost_remove")!({ externalKey: "office:1", reason: "Desligado" });
  assert.deepEqual(calls, [
    ["/fleet/mcp/equipment", { kind: "MAQUINARIA", page: 2 }],
    ["/fleet/mcp/equipment/7", undefined],
    ["/fleet/mcp/equipment/7/services", { from }],
    ["/fleet/mcp/diesel/tank", undefined],
    ["/fleet/equipment/7/costs", { eventId: 4 }],
    ["PUT", "office:1", payment],
    ["DELETE", "office:1", { reason: "Desligado" }],
  ]);
  assert.deepEqual(tracked.slice(-2).map(entry => entry.inputParams), [{}, {}]);
});
