import { agentConfigSchema } from "@/lib/domain/schemas";
import type { AgentConfiguration, Campaign } from "@/lib/domain/types";
import { assertKey, hotelRoute, MANAGERS } from "@/lib/server/auth";
import { clean } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

type Params = { hotelId: string; configId: string };

export const PUT = hotelRoute<Params>(MANAGERS, async (request, ctx, params) => {
  const configId = assertKey(params.configId, "configuration");
  const ref = adminDb().ref(`agentConfigurations/${ctx.hotelId}/${configId}`);
  const existing = (await ref.get()).val() as AgentConfiguration | null;
  if (!existing) throw new HttpError(404, "Agent configuration not found.");
  const input = await parseJson(request, agentConfigSchema);

  const sarvamChanged =
    existing.sarvam?.appId !== input.sarvam.appId || existing.sarvam?.appVersion !== input.sarvam.appVersion;
  const config: AgentConfiguration = clean({
    ...existing,
    ...input,
    roomCategories: input.roomCategories.map((r) => clean(r)),
    sarvam: clean({ ...input.sarvam, syncedAt: sarvamChanged ? undefined : existing.sarvam?.syncedAt }),
    updatedAt: Date.now(),
    updatedBy: ctx.user.uid,
  });
  await ref.set(config);
  return ok(config);
});

/** Marks that an admin confirmed the Sarvam agent was updated to match this configuration. */
export const PATCH = hotelRoute<Params>(MANAGERS, async (_request, ctx, params) => {
  const configId = assertKey(params.configId, "configuration");
  const ref = adminDb().ref(`agentConfigurations/${ctx.hotelId}/${configId}`);
  if (!(await ref.get()).exists()) throw new HttpError(404, "Agent configuration not found.");
  await ref.update({ "sarvam/syncedAt": Date.now(), updatedBy: ctx.user.uid });
  return ok({ synced: true });
});

export const DELETE = hotelRoute<Params>(MANAGERS, async (_request, ctx, params) => {
  const configId = assertKey(params.configId, "configuration");
  const campaigns = ((await adminDb().ref(`campaigns/${ctx.hotelId}`).get()).val() ?? {}) as Record<string, Campaign>;
  const inUse = Object.values(campaigns).filter(
    (c) => c.agentConfigId === configId && !["completed", "stopped", "failed"].includes(c.status),
  );
  if (inUse.length) {
    throw new HttpError(409, `This configuration is used by ${inUse.length} active campaign(s): ${inUse.map((c) => c.name).join(", ")}.`);
  }
  await adminDb().ref(`agentConfigurations/${ctx.hotelId}/${configId}`).remove();
  return ok({ deleted: true });
});
