"use client";

import Link from "next/link";
import { AiApps } from "@/components/ai-apps";
import { PrivacyChoices } from "@/components/agreement";
import { MyPaySettings } from "@/components/pay-details";
import { CurrencySettings, DeleteAccount, PassportSettings } from "@/components/profile-settings";
import { NotificationSettings } from "@/components/notification-settings";
import { SavedPlaces } from "@/components/saved-places";
import { TasteSummary } from "@/components/taste-quiz";
import { BoardHeader } from "@/components/shell";
import { Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";

/** Your account: settings that follow you across trips. */
export default function MePage() {
  const { status, me } = useAuth();
  return (
    <>
      <BoardHeader title={me?.name ?? "Your account"} doc="Your account" width="max-w-3xl" />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
        {status === "loading" ? (
          <Spinner />
        ) : status === "signedIn" ? (
          <>
            {me?.isDemo ? null : <TasteSummary />}
            {me?.isDemo ? null : <PassportSettings />}
            {me?.isDemo ? null : <CurrencySettings />}
            {me?.isDemo ? null : <MyPaySettings />}
            <NotificationSettings />
            {me?.isDemo ? null : <SavedPlaces />}
            {me?.isDemo || me?.guest ? null : <AiApps />}
            {me?.isDemo ? null : <PrivacyChoices />}
            {me?.isDemo ? null : <DeleteAccount />}
          </>
        ) : (
          <p className="text-sm text-ink-soft">
            <Link href="/" className="text-sky hover:underline">
              Sign in
            </Link>{" "}
            to change your settings.
          </p>
        )}
      </main>
    </>
  );
}
