/**
 * Hand-authored starter bank.
 *
 * Two jobs. First, it makes the game playable and testable before spending anything on
 * generation — you can see the loop work, then decide if it's worth funding. Second, these
 * are the quality bar: this is what a good item looks like, and the generator's output
 * should be compared against them.
 *
 * Note the distractors. Every one is a specific wrong idea a real student holds, and the
 * rationale names it. That is the property that's hard to get from a model and easy to
 * lose — if generated items don't look like this, the prompt needs work, not the schema.
 */

import type { Mcq4 } from "../../src/content/itemSchema";

export interface Fixture {
  skillCode: string;
  band: number;
  item: Mcq4;
}

const mcq = (
  stem: string,
  options: [string, string, string, string],
  correctIndex: number,
  teach: string,
  rationales: [string, string, string, string],
  hintEliminates: number,
): Mcq4 => ({ type: "mcq4", stem, options, correctIndex, teach, rationales, hintEliminates });

export const STARTER_ITEMS: Fixture[] = [
  // ---- vocab.context-clues ----------------------------------------------------------
  {
    skillCode: "vocab.context-clues",
    band: 3,
    item: mcq(
      "The crowd was restless. People shifted in their seats, checked the time, and muttered to each other. What does \"restless\" mean here?",
      ["Unable to settle down", "Tired and sleepy", "Extremely angry", "Completely silent"],
      0,
      "Look at what the people are actually doing in the next sentence.",
      [
        "Shifting, checking the time, and muttering are all signs of being unable to settle.",
        "\"Rest\" sits inside the word, which makes tired feel right, but nothing here suggests sleep.",
        "Muttering can signal anger, but nothing in the sentence shows any actual conflict.",
        "The opposite — they are muttering, so they are not silent.",
      ],
      3,
    ),
  },
  {
    skillCode: "vocab.context-clues",
    band: 4,
    item: mcq(
      "The team's strategy was unorthodox, so unusual that other coaches came just to watch it. What does \"unorthodox\" mean?",
      ["Not done the usual way", "Very expensive", "Against the rules", "Poorly planned"],
      0,
      "The phrase right after the comma is defining the word for you.",
      [
        "\"so unusual\" restates the word directly.",
        "Cost is never mentioned anywhere in the sentence.",
        "Tempting, because unusual things can feel illegal, but breaking rules would not draw admiring coaches.",
        "The opposite is implied — coaches traveled to watch it, so it was working.",
      ],
      1,
    ),
  },
  {
    skillCode: "vocab.context-clues",
    band: 5,
    item: mcq(
      "Funding for the program was precarious; a single budget vote could end it at any time. What does \"precarious\" mean?",
      ["Easily lost or unstable", "Generous and large", "Slowly increasing", "Kept secret"],
      0,
      "What does the second half of the sentence tell you about how safe the funding is?",
      [
        "One vote could end it, so it is not secure.",
        "Amount is not the issue; survival is.",
        "Nothing suggests growth over time.",
        "Budget votes are public, and secrecy is never mentioned.",
      ],
      3,
    ),
  },
  {
    skillCode: "vocab.context-clues",
    band: 6,
    item: mcq(
      "Her account of the crash was corroborated by two security cameras and a passing driver. What does \"corroborated\" mean?",
      ["Supported by other evidence", "Called into question", "Recorded on video", "Told in great detail"],
      0,
      "Ask what cameras and a witness would do to someone's story.",
      [
        "Independent sources backing up the same account is corroboration.",
        "The reverse; if evidence contradicted her, the sentence would signal that.",
        "The cameras are how it was corroborated, not what the word means — easy to grab the nearest concrete noun.",
        "Length and detail of the account are never discussed.",
      ],
      3,
    ),
  },

  // ---- vocab.roots -------------------------------------------------------------------
  {
    skillCode: "vocab.roots",
    band: 4,
    item: mcq(
      "The root \"aqua\" appears in aquarium, aquatic, and aqueduct. What does it most likely mean?",
      ["Water", "Glass", "Animal", "Deep"],
      0,
      "Find the one thing all three words have in common.",
      [
        "All three involve water.",
        "An aquarium is made of glass, but an aqueduct is not — the meaning has to fit all three.",
        "Aquariums and aquatic life involve animals, but an aqueduct carries no animals.",
        "Depth fits aquatic loosely and the other two not at all.",
      ],
      3,
    ),
  },
  {
    skillCode: "vocab.roots",
    band: 5,
    item: mcq(
      "\"Spect\" means to look. Using that, what does a \"circumspect\" person most likely do?",
      ["Looks around carefully before acting", "Looks only at themselves", "Avoids looking at problems", "Looks for attention"],
      0,
      "\"Circum-\" means around, like in circumference.",
      [
        "Circum (around) plus spect (look): checking all sides before moving.",
        "That would need a root meaning self, like \"ego\" or \"auto\".",
        "This reverses the meaning — circumspect people look more, not less.",
        "Attention-seeking is about being looked at, not looking.",
      ],
      3,
    ),
  },
  {
    skillCode: "vocab.roots",
    band: 6,
    item: mcq(
      "\"Bene\" means good and \"dict\" means to speak. What is a \"benediction\"?",
      ["A blessing spoken aloud", "A written promise", "A good decision", "A friendly argument"],
      0,
      "Combine the two roots literally before looking at the options.",
      [
        "Good speaking is a blessing.",
        "Grabs \"dict\" as writing, but dict is about speech; dictation is spoken first.",
        "Uses \"bene\" but drops \"dict\" entirely.",
        "Has the speaking part but misses that \"bene\" means good, not contested.",
      ],
      3,
    ),
  },

  // ---- gram.confused-words -----------------------------------------------------------
  {
    skillCode: "gram.confused-words",
    band: 3,
    item: mcq(
      "Which sentence is correct?",
      ["They're bringing their gear over there.", "There bringing their gear over they're.", "Their bringing there gear over they're.", "They're bringing there gear over their."],
      0,
      "\"They're\" is short for \"they are\" — try reading it that way.",
      [
        "They are (they're), belonging to them (their), that place (there).",
        "Starts with \"There bringing,\" which cannot expand to \"they are bringing.\"",
        "\"Their bringing\" would mean the bringing belongs to them.",
        "Swaps the last two: gear belongs to them (their), and the place is there.",
      ],
      1,
    ),
  },
  {
    skillCode: "gram.confused-words",
    band: 4,
    item: mcq(
      "The storm will ______ the game schedule. Which word belongs in the blank?",
      ["affect", "effect", "afflict", "effort"],
      0,
      "One of these is usually a verb (an action) and one is usually a noun (a result).",
      [
        "Affect is the verb: the storm does something to the schedule.",
        "The classic mix-up. Effect is normally the result, the noun: \"the effect of the storm.\"",
        "Afflict means to cause suffering to a person, not to a schedule.",
        "Effort means work applied, which does not fit the sentence at all.",
      ],
      3,
    ),
  },
  {
    skillCode: "gram.confused-words",
    band: 5,
    item: mcq(
      "Which sentence uses \"then\" and \"than\" correctly?",
      ["She trained harder than before, and then she qualified.", "She trained harder then before, and than she qualified.", "She trained harder then before, and then she qualified.", "She trained harder than before, and than she qualified."],
      0,
      "One of these words is for comparing; the other is for time order.",
      [
        "Than compares two things, then marks what happened next.",
        "Both are reversed — comparison gets \"then\" and time order gets \"than.\"",
        "Uses \"then\" for the comparison, which should be \"than.\"",
        "Uses \"than\" for time order, which should be \"then.\"",
      ],
      1,
    ),
  },

  // ---- gram.subject-verb -------------------------------------------------------------
  {
    skillCode: "gram.subject-verb",
    band: 3,
    item: mcq(
      "Which sentence makes the verb agree with its subject?",
      ["The box of tools is heavy.", "The box of tools are heavy.", "The box of tools were heavy.", "The box of tools have been heavy."],
      0,
      "Find the real subject — is it the box, or the tools?",
      [
        "the subject is \"box\" (singular), so the verb is \"is.\"",
        "Matches the verb to \"tools,\" but tools is inside a prepositional phrase and cannot be the subject.",
        "Same mistake as B, in past tense.",
        "Same mistake again with a different helping verb.",
      ],
      3,
    ),
  },
  {
    skillCode: "gram.subject-verb",
    band: 4,
    item: mcq(
      "Which sentence uses the correct verb form?",
      ["Neither of the drivers was injured.", "Neither of the drivers were injured.", "Neither of the drivers are injured.", "Neither of the drivers have been injured."],
      0,
      "\"Neither\" means not one — how many is that?",
      [
        "neither is singular, so it takes \"was.\"",
        "The most common error: \"drivers\" is plural and right next to the verb, so the ear wants \"were.\"",
        "Same error in present tense.",
        "Same error with a plural helping verb.",
      ],
      3,
    ),
  },

  // ---- gram.apostrophes ---------------------------------------------------------------
  {
    skillCode: "gram.apostrophes",
    band: 3,
    item: mcq(
      "Which sentence uses the apostrophe correctly?",
      ["The team's bus broke down.", "The teams bus broke down.", "The teams' bus broke down.", "The team's bus's broke down."],
      0,
      "One team owns one bus — where does the apostrophe go for a single owner?",
      [
        "One team owning something takes apostrophe before the s.",
        "No apostrophe at all, so it reads as a plural rather than ownership.",
        "Apostrophe after the s means multiple teams, but only one team is mentioned.",
        "Adds ownership to \"bus,\" which owns nothing here.",
      ],
      3,
    ),
  },
  {
    skillCode: "gram.apostrophes",
    band: 4,
    item: mcq(
      "Which sentence is correct?",
      ["It's been a long season, and the dog lost its collar.", "Its been a long season, and the dog lost it's collar.", "It's been a long season, and the dog lost it's collar.", "Its been a long season, and the dog lost its collar."],
      0,
      "Try reading each \"its\" as \"it is\" and see which one still makes sense.",
      [
        "\"it's\" expands to \"it is\"; \"its\" shows possession.",
        "Both reversed — the contraction loses its apostrophe and the possessive gains one.",
        "First is right, second should be possessive \"its.\"",
        "First should expand to \"it is,\" so it needs the apostrophe.",
      ],
      1,
    ),
  },

  // ---- inf.figurative -----------------------------------------------------------------
  {
    skillCode: "inf.figurative",
    band: 4,
    item: mcq(
      "\"The old engine coughed twice and gave up.\" What is this describing?",
      ["An engine failing to start", "A person who is sick", "An engine running smoothly", "Someone quitting a job"],
      0,
      "Engines cannot really cough — what does a cough sound like coming from a motor?",
      [
        "The sputtering sound, then stopping.",
        "Coughing and giving up sound human, but the subject of the sentence is the engine.",
        "Coughing and giving up are both signs of failure, not smooth operation.",
        "\"Gave up\" suggests quitting, but nothing here is about a person's job.",
      ],
      2,
    ),
  },
  {
    skillCode: "inf.figurative",
    band: 5,
    item: mcq(
      "\"By the third hour, the line had become a living thing, folding back on itself and breathing.\" What effect does this create?",
      ["The crowd feels huge and restless", "The crowd is orderly and patient", "The line is moving quickly", "People in line are friendly"],
      0,
      "Think about what \"breathing\" and \"folding back on itself\" suggest about movement.",
      [
        "Describing the line as alive and breathing makes it feel massive and in constant motion.",
        "A living, breathing thing is the opposite of still and orderly.",
        "Folding back on itself means the line is doubled up, which suggests it is barely moving.",
        "The comparison is to a single creature, not to how people treat each other.",
      ],
      3,
    ),
  },
  {
    skillCode: "inf.figurative",
    band: 6,
    item: mcq(
      "\"The verdict landed in the room like weather.\" What does this comparison suggest?",
      ["It reached everyone and no one controlled it", "It was expected by everyone present", "It took place outside the courthouse", "It was announced very loudly"],
      0,
      "Think about what weather does to a group of people, and how much control they have over it.",
      [
        "Weather arrives for everyone simultaneously and is beyond anyone's control.",
        "Weather is often unpredictable, which cuts against this reading.",
        "Takes \"weather\" literally, but the sentence says the verdict landed in the room.",
        "Weather can be loud, but volume is not what makes the comparison meaningful.",
      ],
      2,
    ),
  },

  // ---- inf.conclusions ----------------------------------------------------------------
  {
    skillCode: "inf.conclusions",
    band: 5,
    item: mcq(
      "Maya checked the tire pressure twice, repacked her bag, then unpacked it and packed it again. What can you conclude about Maya?",
      ["She is nervous about the trip", "She has forgotten what she packed", "She is running out of time", "She does not want to go"],
      0,
      "Why would someone repeat a task they had already finished?",
      [
        "Repeating completed tasks is a classic sign of anxiety.",
        "Possible on one reading, but she unpacks and repacks the same bag, which suggests checking rather than forgetting.",
        "Nothing about the clock is mentioned; repeating tasks actually costs time.",
        "She is preparing carefully, which suggests she intends to go.",
      ],
      3,
    ),
  },
  {
    skillCode: "inf.conclusions",
    band: 6,
    item: mcq(
      "The coach announced the starting lineup without looking up from his clipboard. Two players exchanged a glance. What does this suggest?",
      ["The lineup was not what those players expected", "The coach had lost his voice", "The players did not hear the announcement", "The team had already won the game"],
      0,
      "Two details are doing work here: the coach avoiding eye contact, and the glance between players.",
      [
        "Avoiding eye contact and a shared look between players both signal something unwelcome.",
        "He announced it aloud, so his voice was working.",
        "They reacted to it, so they heard it.",
        "Nothing about the game's outcome appears in the passage.",
      ],
      3,
    ),
  },

  // ---- inf.idioms ----------------------------------------------------------------------
  {
    skillCode: "inf.idioms",
    band: 3,
    item: mcq(
      "After practice, Jordan said the new drills were \"a piece of cake.\" What did Jordan mean?",
      ["The drills were easy", "The drills made him hungry", "The drills were sweet", "The drills were very short"],
      0,
      "This is a phrase people say — it does not really have anything to do with dessert.",
      [
        "\"a piece of cake\" means something is easy.",
        "Takes the phrase literally, which is exactly what an idiom resists.",
        "Also literal; cake is sweet, drills are not.",
        "Easy and short often go together, but the phrase is about difficulty, not length.",
      ],
      2,
    ),
  },
  {
    skillCode: "inf.idioms",
    band: 4,
    item: mcq(
      "The mechanic said fixing the transmission would \"cost an arm and a leg.\" What does this mean?",
      ["It would be very expensive", "It would be dangerous", "It would take a long time", "It would require two people"],
      0,
      "Think about what you would be giving up if you really paid with an arm and a leg.",
      [
        "The phrase means a very high price.",
        "Arms and legs suggest injury, but the sentence is about what the repair costs.",
        "A reasonable guess, since big repairs take time, but the idiom is specifically about money.",
        "Counts the body parts literally rather than reading the phrase as a whole.",
      ],
      3,
    ),
  },

  // ---- vocab.prefixes -------------------------------------------------------------------
  {
    skillCode: "vocab.prefixes",
    band: 3,
    item: mcq(
      "The prefix \"re-\" appears in rewrite, replay, and rebuild. What does it mean?",
      ["Again", "Not", "Before", "Against"],
      0,
      "Say each word out loud and notice what all three have in common.",
      [
        "All three mean doing something a second time.",
        "That would be a prefix like \"un-\" or \"non-\".",
        "That would be \"pre-\", as in preview.",
        "That would be \"anti-\", as in antifreeze.",
      ],
      3,
    ),
  },
  {
    skillCode: "vocab.prefixes",
    band: 5,
    item: mcq(
      "If \"mis-\" means wrongly, what does it mean to \"misjudge\" a situation?",
      ["To judge it incorrectly", "To refuse to judge it", "To judge it too harshly", "To judge it before others do"],
      0,
      "Apply the prefix meaning directly to the base word.",
      [
        "Mis (wrongly) plus judge.",
        "That would need a prefix meaning not, and misjudging still involves judging.",
        "A common narrowing: you can misjudge by being too generous as well as too harsh.",
        "That would be closer to \"prejudge.\"",
      ],
      1,
    ),
  },

  // ---- vocab.suffixes -------------------------------------------------------------------
  {
    skillCode: "vocab.suffixes",
    band: 4,
    item: mcq(
      "Adding \"-less\" to \"harm\" makes \"harmless.\" What does the suffix \"-less\" do?",
      ["Means without something", "Makes the word smaller", "Makes the word plural", "Means full of something"],
      0,
      "Compare \"harm\" and \"harmless\" — what got removed?",
      [
        "Harmless means without harm.",
        "That would be a suffix like \"-let,\" as in booklet.",
        "That would be \"-s\" or \"-es.\"",
        "That is the opposite: \"-ful,\" as in harmful.",
      ],
      2,
    ),
  },
  {
    skillCode: "vocab.suffixes",
    band: 6,
    item: mcq(
      "The suffix \"-ify\" turns a word into a verb meaning to make or become. What does \"clarify\" mean?",
      ["To make something clear", "To become confused", "A clear explanation", "Someone who explains"],
      0,
      "The suffix tells you what kind of word this is, before you even think about meaning.",
      [
        "Clear plus make.",
        "Reverses the base word's meaning.",
        "This is a noun, but \"-ify\" creates verbs.",
        "Also a noun, and one describing a person.",
      ],
      3,
    ),
  },

  // ---- gram.fragments-runons ------------------------------------------------------------
  {
    skillCode: "gram.fragments-runons",
    band: 4,
    item: mcq(
      "Which of these is a complete sentence?",
      ["The rope snapped.", "Because the rope snapped.", "When the old rope finally snapped.", "The rope, frayed and old, snapping."],
      0,
      "A complete sentence needs someone doing something, and it has to feel finished.",
      [
        "A subject (rope) and a verb (snapped), and nothing is left hanging.",
        "\"Because\" makes the reader wait for what happened next.",
        "\"When\" does the same thing: it sets up something that never arrives.",
        "\"Snapping\" is not a complete verb on its own; this never finishes.",
      ],
      3,
    ),
  },
  {
    skillCode: "gram.fragments-runons",
    band: 5,
    item: mcq(
      "Which sentence is a run-on?",
      ["The tide came in fast we had to move the gear.", "The tide came in fast, so we had to move the gear.", "The tide came in fast. We had to move the gear.", "Because the tide came in fast, we moved the gear."],
      0,
      "Look for two complete thoughts jammed together with nothing joining them.",
      [
        "Two full sentences with no punctuation or joining word between them.",
        "Correctly joined with a comma and \"so.\"",
        "Correctly separated into two sentences.",
        "Correctly joined with \"because\" and a comma.",
      ],
      2,
    ),
  },

  // ---- gram.commas -----------------------------------------------------------------------
  {
    skillCode: "gram.commas",
    band: 5,
    item: mcq(
      "Which sentence uses commas correctly?",
      ["After the siren stopped, the crew checked the gauges, the valves, and the tank.", "After the siren stopped the crew checked the gauges the valves and the tank.", "After, the siren stopped the crew checked the gauges, the valves and, the tank.", "After the siren stopped, the crew checked, the gauges, the valves and the tank."],
      0,
      "Two jobs here: setting off an opening phrase, and separating items in a list.",
      [
        "Comma after the opening phrase, and commas between all three list items.",
        "No commas at all, so the list runs together.",
        "Commas are placed almost at random, breaking the phrase and the list.",
        "Puts a comma between the verb and what the crew checked.",
      ],
      2,
    ),
  },

  // ---- inf.tone-mood ----------------------------------------------------------------------
  {
    skillCode: "inf.tone-mood",
    band: 6,
    item: mcq(
      "\"The brochure promised 'unforgettable views.' It did not mention the four-hour wait, the broken lift, or the rain.\" What is the writer's tone?",
      ["Dryly critical", "Genuinely excited", "Openly furious", "Completely neutral"],
      0,
      "Notice what the writer chose to list, and what the brochure left out.",
      [
        "Quoting the promise, then listing everything omitted, is understated criticism.",
        "The quoted promise sounds positive, but the writer immediately undercuts it.",
        "The criticism is real but restrained; there is no shouting or direct accusation.",
        "A neutral account would not point out the gap between the promise and the reality.",
      ],
      3,
    ),
  },
];
