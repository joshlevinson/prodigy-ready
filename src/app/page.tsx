import Link from "next/link";
import { listProfiles } from "@/server/repo/profiles";
import { NewProfileForm } from "./NewProfileForm";

export const dynamic = "force-dynamic";

export default async function Home() {
  const profiles = await listProfiles();

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-10 px-6 py-16">
      <header>
        <h1 className="text-5xl font-bold tracking-tight text-[var(--accent)]">ASHFALL</h1>
        <p className="mt-2 text-[var(--text-dim)]">Choose your character.</p>
      </header>

      <ul className="flex flex-col gap-3">
        {profiles.map((p) => (
          <li key={p.id}>
            <Link
              href={`/play/${p.id}`}
              className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] px-5 py-4 transition hover:border-[var(--accent)] hover:bg-[var(--bg-raised)]"
            >
              <span className="text-lg font-medium">{p.displayName}</span>
              <span className="text-sm text-[var(--text-dim)]">
                Level {p.level} · {p.gold} gold
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <NewProfileForm />

      <footer className="text-sm text-[var(--text-dim)]">
        <Link href="/parent" className="underline underline-offset-4 hover:text-[var(--text)]">
          Parent dashboard
        </Link>
      </footer>
    </main>
  );
}
