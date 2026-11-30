import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          We couldn’t find that document
        </h1>
        <p className="mt-2 text-muted">
          It may have been deleted, or it hasn’t been shared with the account
          you’re signed in with. Ask the owner to share it with you.
        </p>
        <Link href="/" className={`${buttonClass("primary")} mt-6`}>
          Back to your documents
        </Link>
      </div>
    </main>
  );
}
