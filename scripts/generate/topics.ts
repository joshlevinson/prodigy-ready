/**
 * Subject matter for generated content.
 *
 * This list is doing real pedagogical work. The target reader is 13 and reading four years
 * behind; the fastest way to lose him is a passage about a talking squirrel learning to
 * share. Every topic here is something an 8th grader might actually choose to read about.
 * The text gets easier — the subject matter never gets younger.
 */

export const TOPICS = [
  "esports team economics and player contracts",
  "how sneaker resale markets actually work",
  "forensic evidence and what it can't prove",
  "deep-sea creatures found below 3,000 meters",
  "the physics behind skateboard tricks",
  "how streaming services decide what to cancel",
  "survival stories from mountaineering expeditions",
  "the history of arcade games and the crash of 1983",
  "how wildfires are fought from the air",
  "sports analytics and why teams changed strategy",
  "urban exploration and abandoned infrastructure",
  "the science of sleep and why teenagers run late",
  "counterfeit detection in art and collectibles",
  "how animals navigate using magnetic fields",
  "the engineering of roller coasters",
  "cold cases reopened by new DNA techniques",
  "how a song becomes a hit on streaming platforms",
  "volcanoes that are monitored around the clock",
  "the supply chain behind a single smartphone",
  "professional chefs and kitchen hierarchy",
  "why some bridges fail",
  "search and rescue dogs and how they're trained",
  "the economics of college athletics",
  "storm chasing and tornado science",
  "how museums decide what's real",
  "prosthetics designed for athletes",
  "the psychology of crowd behavior",
  "shipwreck archaeology",
  "how weather forecasts are actually made",
  "the making of practical effects in film",
] as const;

/** Deterministic topic pick so a re-run regenerates comparable content. */
export function topicFor(seed: number): string {
  return TOPICS[seed % TOPICS.length];
}
