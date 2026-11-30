import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { GocApiClient } from "../api-client.js";
import type { McpTracker } from "../tracker.js";
import { withTracking } from "../tool-wrapper.js";

const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true } as const;
const equipment_id = z.number().int().min(1).max(2147483647);
const page = z.number().int().min(1).max(100000).optional();
const result = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data) }] });

export function registerFleetTools(server: McpServer, client: GocApiClient, tracker: McpTracker): void {
  server.registerTool("fleet_equipment_list", {
    description: "List fleet equipment with filters and pagination.", annotations,
    inputSchema: { kind: z.enum(["VEHICULO", "MAQUINARIA"]).optional(), status: z.enum(["ACTIVO", "VENDIDO", "BAJA"]).optional(), search: z.string().max(120).optional(), updatedSince: z.string().datetime({ offset: true }).optional(), page, limit: z.number().int().min(1).max(100).optional() },
  }, withTracking("fleet_equipment_list", client, tracker, async (params) => result(await client.get("/fleet/mcp/equipment", params))));
  server.registerTool("fleet_equipment_detail", {
    description: "Read tracking details and history for one equipment ID.", annotations, inputSchema: { equipment_id },
  }, withTracking("fleet_equipment_detail", client, tracker, async ({ equipment_id }) => result(await client.get(`/fleet/mcp/equipment/${equipment_id}`))));
  server.registerTool("fleet_service_events", {
    description: "List service events for one equipment ID, including voided events. From is inclusive and to exclusive.", annotations,
    inputSchema: { equipment_id, page, from: z.string().datetime({ offset: true }).optional(), to: z.string().datetime({ offset: true }).optional() },
  }, withTracking("fleet_service_events", client, tracker, async ({ equipment_id, ...params }) => result(await client.get(`/fleet/mcp/equipment/${equipment_id}/services`, params))));
  server.registerTool("fleet_diesel_tank", {
    description: "Read the confirmed diesel tank balance, counts and recent refills.", annotations, inputSchema: {},
  }, withTracking("fleet_diesel_tank", client, tracker, async () => result(await client.get("/fleet/mcp/diesel/tank"))));
  server.registerTool("equipment_costs", {
    description: "Read service payment items and totals in cents for an equipment or one of its service events. Requires view access to Services and Money.", annotations,
    inputSchema: { equipment_id, eventId: equipment_id.optional(), from: z.iso.date().optional(), to: z.iso.date().optional() },
  }, withTracking("equipment_costs", client, tracker, async ({ equipment_id, ...params }) => result(await client.get(`/fleet/equipment/${equipment_id}/costs`, params))));

  const externalKey = z.string().regex(/^[A-Za-z0-9_.:-]{1,160}$/);
  const writeAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: true } as const;
  server.registerTool("service_cost_upsert", {
    description: "Register or update one office payment item. Requires Money write permission.", annotations: writeAnnotations,
    inputSchema: { externalKey, eventId: equipment_id, amountCents: z.number().int().min(0).max(2147483647), paidOn: z.iso.date(), source: z.enum(["Pablo", "Efectivo", "Chequera"]), supplier: z.string().trim().min(1).max(240), concept: z.string().trim().min(1).max(240) },
  }, async ({ externalKey, ...data }) => withTracking("service_cost_upsert", client, tracker, async () => result(await client.writeCost("PUT", externalKey, data)))({}));
  server.registerTool("service_cost_remove", {
    description: "Withdraw an office payment item without erasing its history. Requires Money delete permission.", annotations: writeAnnotations,
    inputSchema: { externalKey, reason: z.string().trim().min(1).max(240) },
  }, async ({ externalKey, reason }) => withTracking("service_cost_remove", client, tracker, async () => result(await client.writeCost("DELETE", externalKey, { reason })))({}));
}
