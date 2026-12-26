"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PlanTrip } from "@/components/plan-trip";
import { Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";

/** Make a trip, signed in (guests too). Signed out, or in the read-only demo, that is the home page's job. */
export default function NewTripPage() {
  const router = useRouter();
  const { status, me } = useAuth();
  const away = status === "signedOut" || Boolean(me?.isDemo);
  useEffect(() => {
    if (away) router.replace("/");
  }, [away, router]);
  if (status !== "signedIn" || away) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <Spinner />
      </div>
    );
  }
  return <PlanTrip />;
}
