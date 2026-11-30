import { Suspense } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { requirePageUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { listDocuments } from "@/lib/services/documents";

/**
 * Everything on this page depends on who is signed in, so it is rendered at
 * request time behind a Suspense boundary (required with Cache Components).
 */
async function DashboardLoader() {
  const user = await requirePageUser();
  const documents = await listDocuments(getDb(), user.id);
  return (
    <>
      <AppHeader user={user} />
      <Dashboard initialDocuments={documents} />
    </>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your documents">
      <div className="h-14 border-b border-line bg-surface" />
      <div className="mx-auto w-full max-w-4xl space-y-4 px-4 py-10">
        <div className="h-9 w-48 animate-pulse rounded-lg bg-sunken" />
        <div className="h-40 animate-pulse rounded-2xl bg-sunken" />
        <div className="h-28 animate-pulse rounded-2xl bg-sunken" />
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardLoader />
    </Suspense>
  );
}
