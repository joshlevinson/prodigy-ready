import { SPECIES } from "@/content/creatures";
import { Opening, type StarterChoice } from "./Opening";

export const dynamic = "force-dynamic";

export default function BeginPage() {
  const starters: StarterChoice[] = SPECIES.filter((s) => s.kind === "starter").map((s) => ({
    key: s.key,
    name: s.stages[0].name,
    element: s.element,
    blurb: s.blurb,
    spriteKey: s.stages[0].spriteKey,
    line: s.stages.map((stage) => stage.name),
  }));

  return <Opening starters={starters} />;
}
