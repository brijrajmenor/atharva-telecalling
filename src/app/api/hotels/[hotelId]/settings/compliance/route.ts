import { complianceSchema } from "@/lib/domain/schemas";
import type { ComplianceChecklist } from "@/lib/domain/types";
import { ADMINS, hotelRoute } from "@/lib/server/auth";
import { clean } from "@/lib/server/contacts";
import { adminDb } from "@/lib/server/firebase-admin";
import { ok, parseJson } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";

/**
 * Admin attestation of the pre-launch compliance checklist. Campaign launches are refused
 * until every item is confirmed. The attestation records who confirmed it and when.
 */
export const PUT = hotelRoute<{ hotelId: string }>(ADMINS, { sensitive: true }, async (request, ctx) => {
  const input = await parseJson(request, complianceSchema);
  const allConfirmed = [
    input.dltRegistered,
    input.numberEligibilityVerified,
    input.consentPolicyConfirmed,
    input.ndncProcessConfirmed,
    input.aiAndRecordingDisclosureConfirmed,
    input.providerPoliciesReviewed,
  ].every(Boolean);

  const checklist: ComplianceChecklist = clean({
    ...input,
    verifiedBy: allConfirmed ? ctx.user.uid : undefined,
    verifiedByName: allConfirmed ? ctx.member.displayName : undefined,
    verifiedAt: allConfirmed ? Date.now() : undefined,
  });
  await adminDb().ref(`settings/${ctx.hotelId}/compliance`).set(checklist);
  logger.info("compliance.updated", { hotelId: ctx.hotelId, by: ctx.user.uid, complete: allConfirmed });
  return ok(checklist);
});
