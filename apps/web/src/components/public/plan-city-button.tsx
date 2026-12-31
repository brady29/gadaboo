"use client";

import { useRouter } from "next/navigation";
import { draftWithCity, type DemoCity } from "@/lib/city-demo";
import { EMPTY_DRAFT, loadDraft, saveDraft } from "@/lib/signup-draft";
import { Button } from "../ui";

/** "Plan a trip to Lisbon": keeps the city on this device and opens the start, where it is already filled in. */
export function PlanCityButton({ city, className = "" }: { city: DemoCity; className?: string }) {
  const router = useRouter();
  return (
    <Button
      variant="primary"
      className={className}
      data-testid="plan-city"
      onClick={() => {
        saveDraft(draftWithCity(loadDraft() ?? EMPTY_DRAFT, city));
        router.push("/#start");
      }}
    >
      Plan a trip to {city.name}
    </Button>
  );
}
