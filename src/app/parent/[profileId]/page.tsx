import Link from "next/link";
import { notFound } from "next/navigation";
import { profileReport } from "@/server/repo/dashboard";
import { profileFootprint } from "@/server/repo/profiles";
import { DangerZone } from "./DangerZone";

export const dynamic = "force-dynamic";

export default async function ParentReport({
  params,
}: {
  params: Promise<{ profileId: string }>;
}) {
  const { profileId } = await params;
  const report = await profileReport(profileId);
  if (!report) notFound();

  // What a reset or a delete would actually cost, so the dashboard can say it plainly.
  const footprint = await profileFootprint(profileId);

  return (
    <main className="mx-auto max-w-4xl px-6 py-12">
      <h1 className="text-2xl font-bold">{report.displayName}</h1>

      <div className="mt-6 grid grid-cols-4 gap-4">
        <Stat label="Questions faced" value={String(report.questionsFaced)} />
        <Stat
          label="Right first try"
          value={
            report.questionsFaced ? `${(report.firstTryAccuracy * 100).toFixed(0)}%` : "—"
          }
        />
        <Stat label="Got it after a hint" value={String(report.solvedWithHint)} />
        <Stat label="Time on task" value={`${report.minutesPracticed} min`} />
      </div>

      <p className="mt-3 text-sm text-[var(--text-dim)]">
        A hint means he missed it once, got a nudge, and worked it out. That is the game
        doing its job, not a failure — expect this number to be healthy.
      </p>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Skills</h2>
        <p className="mt-1 text-sm text-[var(--text-dim)]">
          The level shown is this app&apos;s own estimate from in-game answers — useful for
          spotting which skills are moving, not comparable to an iReady score. A dash means
          he hasn&apos;t answered enough questions in that skill for the estimate to mean
          anything yet.
        </p>

        {report.skills.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--text-dim)]">No practice yet.</p>
        ) : (
          <table className="mt-4 w-full text-sm">
            <thead className="text-left text-[var(--text-dim)]">
              <tr>
                <th className="pb-2 font-normal">Skill</th>
                <th className="pb-2 font-normal">Area</th>
                <th className="pb-2 text-right font-normal">Est. level</th>
                <th className="pb-2 text-right font-normal">Right first try</th>
                <th className="pb-2 text-right font-normal">Answered</th>
              </tr>
            </thead>
            <tbody>
              {report.skills.map((s) => (
                <tr key={s.code} className="border-t border-[var(--border)]">
                  <td className="py-2">{s.name}</td>
                  <td className="py-2 text-[var(--text-dim)]">{s.domainLabel}</td>
                  <td className="py-2 text-right tabular-nums">
                    {s.band === null ? (
                      <span className="text-[var(--text-dim)]" title="Not enough answers yet">
                        —
                      </span>
                    ) : (
                      s.band.toFixed(1)
                    )}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {s.attempts > 0 ? `${(s.firstTryAccuracy * 100).toFixed(0)}%` : "—"}
                  </td>
                  <td className="py-2 text-right tabular-nums text-[var(--text-dim)]">
                    {s.attempts}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {report.troubleSpots.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold">Worth sitting down about</h2>
          <p className="mt-1 text-sm text-[var(--text-dim)]">
            Questions missed more than once — these are specific misunderstandings, not bad luck.
          </p>
          <ul className="mt-4 flex flex-col gap-2">
            {report.troubleSpots.map((t, i) => (
              <li
                key={i}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] px-4 py-3"
              >
                <p className="reading text-[0.95rem]">{t.stem}</p>
                <p className="mt-1 text-xs text-[var(--text-dim)]">
                  {t.skillName} · missed {t.misses}×
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <DangerZone
        profileId={profileId}
        displayName={report.displayName}
        footprint={{ ...footprint, since: footprint.since?.toISOString() ?? null }}
      />

      <Link href="/parent" className="mt-10 block text-sm text-[var(--text-dim)] underline">
        Back
      </Link>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-panel)] px-4 py-3">
      <p className="text-xs text-[var(--text-dim)]">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}
