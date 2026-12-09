import { campaignInputSchema } from "@/lib/domain/schemas";
import type { Campaign } from "@/lib/domain/types";
import { hotelRoute, MANAGERS } from "@/lib/server/auth";
import { toCampaignRecord } from "@/lib/server/campaigns";
import { clean, newKey } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { HttpError, ok, parseJson } from "@/lib/server/http";

export const POST = hotelRoute<{ hotelId: string }>(MANAGERS, async (request, ctx) => {
  const input = await parseJson(request, campaignInputSchema);
  const db = adminDb();
  if (!(await db.ref(`agentConfigurations/${ctx.hotelId}/${input.agentConfigId}`).get()).exists()) {
    throw new HttpError(422, "The selected agent configuration does not exist.");
  }
  if (input.contactSelection.mode === "selected" && !input.contactSelection.contactIds?.length) {
    throw new HttpError(422, "Select at least one contact.");
  }
  const id = newKey();
  const now = Date.now();
  const campaign: Campaign = clean({
    ...toCampaignRecord(input),
    id,
    status: "draft" as const,
    createdAt: now,
    updatedAt: now,
    createdBy: ctx.user.uid,
    history: { [newKey()]: { at: now, by: ctx.user.uid, action: "created" } },
  });
  await db.ref(`campaigns/${ctx.hotelId}/${id}`).set(campaign);
  return ok(campaign, { status: 201 });
});
