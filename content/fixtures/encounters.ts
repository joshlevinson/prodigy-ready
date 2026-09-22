/**
 * Hand-authored reading encounters.
 *
 * Same two jobs as the starter bank: make the node playable before spending anything on
 * generation, and set the bar the generator's output gets compared against.
 *
 * The property that matters, and the one that is easy to lose: **the scene must imply the
 * answer without stating it.** Every one of these can be solved by a careful reader from
 * the text alone — no outside knowledge, no guessing at what the author "meant". If the
 * good action could be picked by someone who only skimmed, the encounter is broken, and
 * the node goes back to being a coin flip with prose on top.
 *
 * Note also what the wrong actions are. They are not silly. Each is what an inattentive
 * reader would do — the plausible move that ignores the one detail that matters.
 */

import type { Encounter } from "../../src/content/itemSchema";

export interface EncounterFixture {
  skillCode: string;
  band: number;
  item: Encounter;
}

export const ENCOUNTER_FIXTURES: EncounterFixture[] = [
  {
    skillCode: "inf.conclusions",
    band: 4,
    item: {
      type: "encounter",
      scene:
        "The tracks run straight for a hundred metres, then stop. There are no drag marks and no blood. " +
        "The snow around the last print is smooth for three metres in every direction — nothing has walked " +
        "through it, and nothing has been dragged across it. The last print is pressed deeper than the rest.",
      prompt: "What do you do?",
      actions: [
        {
          label: "Follow the tracks further",
          outcome: "neutral",
          result: "You walk on for ten minutes. There is nothing ahead but flat snow. You come back.",
        },
        {
          label: "Look up",
          outcome: "good",
          result:
            "Sixty feet above you, something is folded along a branch, watching. It leaves when it sees " +
            "you have found it — and drops a bundle of crushed herbs as it goes.",
        },
        {
          label: "Dig at the last print",
          outcome: "cost",
          result:
            "You dig down half a metre and find nothing but more snow. Your hands go numb and the cold " +
            "gets into everyone before you give up.",
        },
      ],
      reveal:
        "Nothing walked away and nothing was dragged, so whatever made the tracks left the ground. " +
        "The deeper last print is where it pushed off.",
    },
  },
  {
    skillCode: "inf.motivation",
    band: 4,
    item: {
      type: "encounter",
      scene:
        "A trapper shares his fire. He tells you the bridge east is safe, and says it twice. When you " +
        "mention the ford to the north he laughs and says nobody uses it. He has a coil of new rope by " +
        "his pack, still tied in the shop's knot, and his boots are wet to the knee.",
      prompt: "Which way do you go?",
      actions: [
        {
          label: "Take the bridge he recommends",
          outcome: "cost",
          result:
            "The bridge is out. Two planks remain. You get across slowly and badly, and everyone is " +
            "scraped up by the end of it.",
        },
        {
          label: "Take the northern ford",
          outcome: "good",
          result:
            "The water is shallow and slow. You cross dry, and find the salve someone dropped on the " +
            "far bank a long time ago.",
        },
      ],
      reveal:
        "His boots are wet to the knee and his rope is new and unused — he waded a ford himself and is " +
        "buying rope to fix a bridge that is already broken.",
    },
  },
  {
    skillCode: "inf.tone-mood",
    band: 5,
    item: {
      type: "encounter",
      scene:
        "The camp is set up properly. A pot hangs over the fire pit with stew still warm in it, and three " +
        "bedrolls are laid out in a neat row. A book lies open and face-down on a rock, holding someone's " +
        "place. There is no one here. Every pack is still closed and stacked where it was left.",
      prompt: "What do you do?",
      actions: [
        {
          label: "Help yourself to the stew",
          outcome: "cost",
          result:
            "You eat. Halfway through, you realise how quiet it is, and you spend the rest of the evening " +
            "listening instead of resting.",
        },
        {
          label: "Leave at once, quietly",
          outcome: "good",
          result:
            "You are half a mile off before dark. Whatever emptied that camp does not find you, and you " +
            "sleep somewhere of your own choosing.",
        },
        {
          label: "Wait for them to come back",
          outcome: "neutral",
          result: "You wait until the fire is embers. Nobody comes back. You move on in the dark.",
        },
      ],
      reveal:
        "Nothing was packed and nothing was taken — the book is still holding a page. People who leave " +
        "on purpose take their packs. These did not leave on purpose.",
    },
  },
  {
    skillCode: "comp.cause-effect",
    band: 5,
    item: {
      type: "encounter",
      scene:
        "The stream that fed this valley is dry. Following the bed uphill, you find the stones at the top " +
        "are piled unnaturally high, and packed with mud and cut branches. Below the pile the ground is " +
        "cracked; above it, the meadow has turned to standing water and the grass is dying.",
      prompt: "What do you do?",
      actions: [
        {
          label: "Pull out some of the branches",
          outcome: "good",
          result:
            "Water finds the gap and starts to move. By the time you leave, the stream is running again " +
            "and the flooded meadow is draining. You fill your flasks from clean water.",
        },
        {
          label: "Dig a channel in the cracked ground below",
          outcome: "neutral",
          result: "You dig a good channel. No water comes down it, because none is getting past the pile.",
        },
        {
          label: "Carry water down from the meadow",
          outcome: "cost",
          result:
            "You haul water down by the flask until your arms ache. The meadow is no lower and the valley " +
            "is no wetter.",
        },
      ],
      reveal:
        "The pile is the cause: water is backing up above it and starving everything below. Working on the " +
        "dry ground treats the effect and changes nothing.",
    },
  },
  {
    skillCode: "inf.predict",
    band: 5,
    item: {
      type: "encounter",
      scene:
        "Birds leave the ridge in ones and twos, then all at once, all heading the same way. The air goes " +
        "still and warm. Along the western sky a line of cloud stands up taller than the hills, flat on top " +
        "and dark underneath. The creatures in the undergrowth have gone silent.",
      prompt: "What do you do?",
      actions: [
        {
          label: "Push on and make distance while it is calm",
          outcome: "cost",
          result:
            "The calm lasts twenty minutes. The rest of the afternoon is spent walking into driving rain " +
            "with nowhere to put your backs.",
        },
        {
          label: "Find shelter now",
          outcome: "good",
          result:
            "You are under an overhang with a fire going when it hits. You wait it out warm, and come out " +
            "rested with the worst of it behind you.",
        },
      ],
      reveal:
        "Still warm air, a tall flat-topped cloud and everything alive heading the other way are what comes " +
        "before a storm, not after one.",
    },
  },
];
