import Link from "next/link";
import Image from "next/image";
import { listProfiles } from "@/server/repo/profiles";
import { TITLE_ART } from "@/content/assets";
import { NewProfileForm } from "./NewProfileForm";

export const dynamic = "force-dynamic";

export default async function Home() {
  const profiles = await listProfiles();

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <div className="overflow-hidden rounded-xl border border-[var(--border)]">
        <Image src={TITLE_ART} alt="" width={1536} height={652} priority={false}
               loading="eager" fetchPriority="high" className="w-full" />
      </div>

      <h1 className="mt-6 text-4xl font-black tracking-tight text-[var(--accent)]">ASHFALL</h1>
      <p className="mt-1 text-[var(--text-dim)]">Choose your character.</p>

      <ul className="mt-6 flex flex-col gap-3">
        {profiles.map((p) => (
          <li key={p.id}>
            <Link href={`/map/${p.id}`}
                  className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] px-5 py-4 transition hover:border-[var(--accent)] hover:bg-[var(--bg-raised)]">
              <span className="text-lg font-medium">{p.displayName}</span>
              <span className="text-sm text-[var(--text-dim)]">
                Level {p.level} · {p.gold} gold
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-6">
        <NewProfileForm />
      </div>

      <footer className="mt-8 text-sm text-[var(--text-dim)]">
        <Link href="/parent" className="underline underline-offset-4 hover:text-[var(--text)]">
          Parent dashboard
        </Link>
      </footer>
    </main>
  );
}
