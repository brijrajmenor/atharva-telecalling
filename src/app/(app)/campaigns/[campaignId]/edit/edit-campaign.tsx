"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { EmptyState } from "@/components/app/empty-state";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRtdbValue } from "@/hooks/use-rtdb";
import type { Campaign } from "@/lib/domain/types";
import { CampaignForm } from "../../campaign-form";

export function EditCampaign() {
  const { campaignId } = useParams<{ campaignId: string }>();
  const { hotelId } = useHotel();
  const campaign = useRtdbValue<Campaign>(hotelId ? `campaigns/${hotelId}/${campaignId}` : null);

  if (campaign.loading) return <Skeleton className="h-96 w-full" />;
  const c = campaign.data;
  if (!c || !["draft", "scheduled", "paused"].includes(c.status)) {
    return (
      <EmptyState
        title={c ? "This campaign can't be edited now" : "Campaign not found"}
        description={
          c?.status === "running"
            ? "Pause the campaign first; Sarvam only accepts changes while a campaign is scheduled or paused."
            : c
              ? "Finished, stopped or launching campaigns can't be changed."
              : undefined
        }
        action={
          <Button asChild variant="outline" size="sm">
            <Link href={c ? `/campaigns/${c.id}` : "/campaigns"}>Back</Link>
          </Button>
        }
      />
    );
  }
  // Keyed so the form re-initialises if the campaign changes underneath (e.g. after a sync).
  return <CampaignForm key={`${c.id}-${c.status}`} campaign={c} />;
}
