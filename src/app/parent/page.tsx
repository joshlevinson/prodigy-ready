import Link from "next/link";
import { listProfiles } from "@/server/repo/profiles";

export const dynamic = "force-dynamic";

export default async function ParentIndex() {
  const profiles = await listProfiles();

  return (
    <main className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-2xl font-bold">Progress</h1>
      <ul className="mt-6 flex flex-col gap-3">
        {profiles.map((p) => (
          <li key={p.id}>
            <Link
              href={`/parent/${p.id}`}
              className="block rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] px-5 py-4 hover:border-[var(--accent)]"
            >
              {p.displayName}
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/" className="mt-8 inline-block text-sm text-[var(--text-dim)] underline">
        Back
      </Link>
    </main>
  );
}
