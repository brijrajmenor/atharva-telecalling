import { agentConfigSchema } from "@/lib/domain/schemas";
import type { AgentConfiguration } from "@/lib/domain/types";
import { hotelRoute, MANAGERS } from "@/lib/server/auth";
import { clean, newKey } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { ok, parseJson } from "@/lib/server/http";

export const POST = hotelRoute<{ hotelId: string }>(MANAGERS, async (request, ctx) => {
  const input = await parseJson(request, agentConfigSchema);
  const id = newKey();
  const now = Date.now();
  const config: AgentConfiguration = {
    ...input,
    id,
    sarvam: clean({ ...input.sarvam }),
    roomCategories: input.roomCategories.map((r) => clean(r)),
    createdAt: now,
    updatedAt: now,
    updatedBy: ctx.user.uid,
  };
  await adminDb().ref(`agentConfigurations/${ctx.hotelId}/${id}`).set(clean(config));
  return ok(config, { status: 201 });
});
