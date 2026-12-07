// The self-quiz: plain data, so it is easy to read, extend and export (see scripts/quiz-markdown.mjs).
// `answer` is the index of the correct option. `review` points at the story step that explains it.

export interface Question {
  topic: TopicId;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
  review: { chapter: number; beat: number };
}

export interface Prompt {
  topic: TopicId;
  prompt: string;
  /** What a good spoken answer covers. */
  points: string[];
}

export type TopicId = "compute" | "coupling" | "search" | "bonding";

export const TOPICS: Record<TopicId, string> = {
  compute: "How light does the maths",
  coupling: "Why a tiny miss costs light",
  search: "Finding the peak in the dark",
  bonding: "Glue, cure shift and the final check",
};

/** Short names for buttons. */
export const TOPIC_SHORT: Record<TopicId, string> = {
  compute: "Computing",
  coupling: "Coupling",
  search: "Search",
  bonding: "Bonding",
};

export const QUESTIONS: Question[] = [
  // ---- chapter 1: how the processor computes --------------------------------------
  {
    topic: "compute",
    question: "In this optical processor, what physically performs one multiplication?",
    options: [
      "A pixel that reflects a set fraction of the light hitting it",
      "A transistor switching on and off",
      "A lens focusing the beam to a point",
      "A detector counting photons one at a time",
    ],
    answer: 0,
    explanation:
      "Brightness in (x) times the fraction the pixel reflects (w) gives brightness out (w × x). The dimming is the multiplication; nothing has to calculate it.",
    review: { chapter: 1, beat: 1 },
  },
  {
    topic: "compute",
    question: "How does the processor add numbers together?",
    options: [
      "Several beams land on one detector, which reports the total light",
      "A digital adder circuit sums the beams after each pixel",
      "Beams interfere so that their colours combine",
      "Each pixel adds a fixed offset to its beam",
    ],
    answer: 0,
    explanation:
      "A detector cannot tell beams apart: it reports total light, like one bucket under several taps. Multiply by dimming, add by collecting.",
    review: { chapter: 1, beat: 2 },
  },
  {
    topic: "compute",
    question: "The pixel grid holds [[1, 2], [3, 4]] and the inputs are 5 and 6. What do the two detectors read?",
    options: ["17 and 39", "23 and 34", "11 and 39", "17 and 33"],
    answer: 0,
    explanation:
      "Each row is one detector: 1×5 + 2×6 = 17 and 3×5 + 4×6 = 39. (23 and 34 is what you get if you sum down the columns instead of along the rows.)",
    review: { chapter: 1, beat: 3 },
  },
  {
    topic: "compute",
    question: "The grid is nudged so that 10 % of each row's light lands on the neighbouring row. What happens?",
    options: [
      "The detectors still give confident readings, but they are answers to a different sum",
      "The chip goes dark and reports nothing",
      "The answers stay correct but everything is 10 % dimmer",
      "The chip detects the error and flags it",
    ],
    answer: 0,
    explanation:
      "Stray light is multiplied by the wrong weight and added in as if nothing happened: 17 and 39 become 20.16 and 38.64. Nothing in the hardware knows it is wrong. That is why misalignment is a correctness problem, not only a brightness problem.",
    review: { chapter: 1, beat: 4 },
  },
  {
    topic: "compute",
    question: "Why is a shift of exactly one whole pixel an especially nasty error?",
    options: [
      "Every spot is centred on a pixel again, so the signal looks bright and clean, but every beam is hitting the wrong weight",
      "It is the shift at which the least light is reflected",
      "The pixels are damaged by light that lands on their edges",
      "It can only be seen with a microscope",
    ],
    answer: 0,
    explanation:
      "A search that only chases brightness is happy there. It is a false peak: strong signal, wrong arithmetic. Catching it needs a check on the pattern, not just the total.",
    review: { chapter: 1, beat: 5 },
  },
  {
    topic: "compute",
    question: "What makes alignment “active”?",
    options: [
      "You watch the light passing through the parts while you move them, and stop where the light says is best",
      "The parts are moved by motors instead of by hand",
      "The glue is cured with UV light rather than heat",
      "A camera lines up marks printed on the two parts",
    ],
    answer: 0,
    explanation:
      "Passive alignment trusts mechanical features or camera marks. Active alignment uses the optical signal itself as the feedback, which is what gets you to sub-micron accuracy.",
    review: { chapter: 1, beat: 6 },
  },

  // ---- chapter 2: coupling physics -----------------------------------------------
  {
    topic: "coupling",
    question: "A fibre's light spot has radius w = 5.2 µm. You slide the fibre sideways by 5.2 µm. Roughly how much light still couples?",
    options: ["About 37 %", "About 79 %", "About 50 %", "About 14 %"],
    answer: 0,
    explanation:
      "Coupling falls as exp(−d²/w²). At d = w that is exp(−1) ≈ 37 %. (79 % is the 1 dB point, reached at only 2.5 µm.)",
    review: { chapter: 2, beat: 2 },
  },
  {
    topic: "coupling",
    question: "What does “1 dB of loss” mean in everyday terms?",
    options: [
      "About 20 % of the light is lost",
      "About 1 % of the light is lost",
      "Half of the light is lost",
      "About 90 % of the light is lost",
    ],
    answer: 0,
    explanation:
      "1 dB ≈ 20 % lost (79 % left), 3 dB ≈ half lost, 10 dB ≈ 90 % lost. The error that costs 1 dB is the usual yardstick for how fussy an axis is.",
    review: { chapter: 2, beat: 2 },
  },
  {
    topic: "coupling",
    question: "For a standard fibre-to-chip joint, which error is the most forgiving?",
    options: [
      "The gap along the beam (about 56 µm costs 1 dB)",
      "Sideways position (about 2.5 µm costs 1 dB)",
      "Up–down position",
      "They are all equally sensitive",
    ],
    answer: 0,
    explanation:
      "Across a gap the beam only spreads slowly: the Rayleigh range is about 55 µm here. Sideways, the two 5 µm spots simply stop overlapping. Gap is more than twenty times more forgiving.",
    review: { chapter: 2, beat: 4 },
  },
  {
    topic: "coupling",
    question: "Why does tilting the beam lose light, even if it still lands in the right place?",
    options: [
      "Its wave crests arrive slanted, so across the spot they fall out of step with what the receiver expects and cancel",
      "A tilted beam is physically longer and is absorbed more",
      "Tilt changes the colour of the light",
      "The beam reflects off the glass surface instead of entering",
    ],
    answer: 0,
    explanation:
      "Coupling needs the arriving wavefronts to match the receiver's. Tilt makes them slip progressively toward the edges of the spot; once the slip nears half a wavelength, crest meets trough.",
    review: { chapter: 2, beat: 3 },
  },
  {
    topic: "coupling",
    question: "You redesign the optics so the light spot is twice as wide. What happens to the tolerances?",
    options: [
      "Sideways position gets more forgiving; tilt gets fussier",
      "Both get more forgiving",
      "Both get fussier",
      "Sideways position gets fussier; tilt gets more forgiving",
    ],
    answer: 0,
    explanation:
      "Position tolerance scales with w; tilt tolerance scales with 1/w. A wide spot overlaps well when shifted, but its far-apart edges slip out of step at a smaller angle. It is why collimators, with their wide beams, are fussy about tilt and relaxed about position.",
    review: { chapter: 2, beat: 3 },
  },
  {
    topic: "coupling",
    question: "An 8-fibre array is rolled slightly about the beam direction. Which channels lose light first?",
    options: [
      "The outer ones: they sit furthest from the pivot, so they move the most",
      "The middle ones",
      "All channels equally",
      "Only channel 1",
    ],
    answer: 0,
    explanation:
      "Roll acts through a lever arm, like a seesaw. With fibres 127 µm apart the end ones are 444 µm from the centre: a 2 mrad roll moves them 0.9 µm while the middle barely moves.",
    review: { chapter: 2, beat: 6 },
  },
  {
    topic: "coupling",
    question: "The 8-fibre block is shifted sideways by exactly one channel spacing (127 µm). What does the total power read?",
    options: [
      "87.5 % of maximum: seven channels are lit, through the wrong waveguides, and one is dark",
      "0 %: nothing lines up",
      "100 %: every fibre has a waveguide",
      "50 %",
    ],
    answer: 0,
    explanation:
      "Seven of eight fibres line up perfectly with a neighbour's waveguide: 7/8 = 87.5 %. It looks like a summit. Only the per-channel pattern (one dark channel) gives it away.",
    review: { chapter: 2, beat: 6 },
  },
  {
    topic: "coupling",
    question: "On one axis a part starts within ±2 mrad of ideal, and the 1 dB tolerance on that axis is ±45 mrad. What should the alignment recipe do with that axis?",
    options: [
      "Leave it alone: it is already well inside tolerance",
      "Search it first, since angles are the hardest",
      "Search it last, with the finest step",
      "Dither it continuously during the cure",
    ],
    answer: 0,
    explanation:
      "Starting uncertainty divided by tolerance is 0.04, far below 1. Searching it costs time and can only add noise. Spend the readings on axes where that ratio is well above 1.",
    review: { chapter: 2, beat: 5 },
  },

  // ---- chapter 3: search ---------------------------------------------------------
  {
    topic: "search",
    question: "Why start with a spiral scan instead of going straight to gradient ascent?",
    options: [
      "Far from the peak the meter reads zero everywhere, so there is no slope to follow",
      "Spirals use fewer readings than any other method",
      "Gradient ascent only works in one dimension",
      "The stage can only move in spirals at first",
    ],
    answer: 0,
    explanation:
      "The part may start 100 µm off while the light spot is about 10 µm wide. On flat ground every clever method is blind. The spiral's only job is to find first light.",
    review: { chapter: 3, beat: 2 },
  },
  {
    topic: "search",
    question: "In a hill climb, what do you do when no nudge in any direction improves the reading?",
    options: [
      "Halve the step size and try again; stop once the step is smaller than you care about",
      "Declare failure and restart the spiral",
      "Double the step size to escape",
      "Switch the UV lamp on",
    ],
    answer: 0,
    explanation:
      "No improvement means you are near the top at that step size. Shrinking the step refines the position; the final step size sets the accuracy.",
    review: { chapter: 3, beat: 3 },
  },
  {
    topic: "search",
    question: "What is the main weakness of gradient ascent?",
    options: [
      "Noise: the slope comes from the difference of nearly equal readings, so flicker can point it the wrong way",
      "It can only move one axis at a time",
      "It needs to see the whole landscape first",
      "It always overshoots the peak by one step",
    ],
    answer: 0,
    explanation:
      "It measures the slope with small test steps, then strides uphill on all axes at once. Fast on a smooth hill, but a noisy meter corrupts the slope estimate, especially near the flat top.",
    review: { chapter: 3, beat: 4 },
  },
  {
    topic: "search",
    question: "Why does a dither (lock-in) search cope well with a noisy signal?",
    options: [
      "Its direction comes from a whole circle of readings in step with the motion, so random flicker averages out",
      "It ignores the light meter and uses a camera",
      "It takes only one reading per move",
      "It moves so fast that the noise cannot keep up",
    ],
    answer: 0,
    explanation:
      "Circling makes the light wobble in time with the motion. Picking out just that wobble (the lock-in idea from radio) rejects noise that is not in step. The cost is many readings per move.",
    review: { chapter: 3, beat: 5 },
  },
  {
    topic: "search",
    question: "What is the basic move of the Nelder–Mead method?",
    options: [
      "Flip the worst corner of a small shape of test points through the opposite side",
      "Measure the slope and step along it",
      "Step outward in a square spiral",
      "Fit a parabola and jump to its top",
    ],
    answer: 0,
    explanation:
      "It keeps a simplex (a triangle in 2D), drops the worst corner by reflecting it, stretches after a success and shrinks after failures. No slopes needed.",
    review: { chapter: 3, beat: 6 },
  },
  {
    topic: "search",
    question: "Why is “total power” not always a safe thing to maximise?",
    options: [
      "A position one channel over scores 87.5 % with one channel dark; a weakest-channel or matrix score exposes it",
      "Total power cannot be measured accurately",
      "Total power always peaks at zero gap",
      "It is safe; there is no better merit function",
    ],
    answer: 0,
    explanation:
      "The search climbs whatever number you give it. The merit function is where you define “good”: weakest channel punishes dark channels and roll; matrix fidelity rewards the right light on the right pixel and subtracts leaks.",
    review: { chapter: 3, beat: 7 },
  },
  {
    topic: "search",
    question: "In a staged recipe, which axes do you align first?",
    options: [
      "The fussiest: where starting uncertainty is largest compared with tolerance",
      "Always x, then y, then z",
      "The most forgiving, to warm up",
      "All six together from the very start",
    ],
    answer: 0,
    explanation:
      "The tolerance table sets the order. For the fibre joint that is sideways position; for the metasurface, modelled here as a mirror aiming at a small target 20 mm away, it is tilt. A final polish moves all axes together.",
    review: { chapter: 3, beat: 8 },
  },

  // ---- chapter 4: bonding and verification ------------------------------------------
  {
    topic: "bonding",
    question: "Why does a UV-cured glue joint move the part?",
    options: [
      "The glue shrinks as it hardens, and uneven glue pulls harder on one side",
      "The UV light heats the part until it melts slightly",
      "The glue expands as it hardens and pushes the part away",
      "The gripper vibrates during the cure",
    ],
    answer: 0,
    explanation:
      "About 1 % linear shrinkage on a 500 µm bead is 5 µm of pull. A perfectly even joint would cancel it; a 24 % lopsided one leaves about 1.3 µm of cure shift.",
    review: { chapter: 4, beat: 1 },
  },
  {
    topic: "bonding",
    question: "What is pre-compensation?",
    options: [
      "Parking the part deliberately off-peak, opposite to the expected cure shift, so the glue pulls it onto the peak",
      "Curing the glue twice",
      "Aligning the part a second time after the glue has set",
      "Using more glue so the joint is stronger",
    ],
    answer: 0,
    explanation:
      "Park position = peak position − expected shift. Like a golfer aiming uphill of the hole. You cannot re-align after the cure, so you aim off before it.",
    review: { chapter: 4, beat: 3 },
  },
  {
    topic: "bonding",
    question: "With pre-compensation on, the light reading drops just before the UV comes on. Is something wrong?",
    options: [
      "No. The part was moved off the peak on purpose; the light should recover as the glue pulls it back",
      "Yes. The search has failed and should be rerun",
      "Yes. The laser is drifting",
      "No, but the unit will fail verification",
    ],
    answer: 0,
    explanation:
      "In the example run the light dips to about 92 % at the park position and finishes near 99 %. The pre-bond dip is the signature of a working pre-offset.",
    review: { chapter: 4, beat: 3 },
  },
  {
    topic: "bonding",
    question: "Which part of the cure shift can pre-compensation remove?",
    options: [
      "The repeatable average. The unit-to-unit scatter remains",
      "All of it",
      "Only the random scatter",
      "None; it only makes the glue cure faster",
    ],
    answer: 0,
    explanation:
      "An offset is one fixed number, so it cancels the part of the shift that is the same every time. The random part needs a better joint: thinner, more symmetric glue, lower-shrink adhesive.",
    review: { chapter: 4, beat: 4 },
  },
  {
    topic: "bonding",
    question: "When should the station start applying a learned cure-shift offset?",
    options: [
      "Once it has several units and the average shift is clearly bigger than its own uncertainty",
      "After the very first unit",
      "Never; the offset should be set by hand",
      "Only after a unit has failed",
    ],
    answer: 0,
    explanation:
      "This simulator waits for at least five units and an average more than three times its standard error. Compensating for a “pattern” that is really noise adds error instead of removing it.",
    review: { chapter: 4, beat: 4 },
  },
  {
    topic: "bonding",
    question: "Why does extra shift appear the moment the gripper lets go?",
    options: [
      "The gripper was resisting the glue's pull; releasing it lets the stored stress relax",
      "The gripper knocks the part as it opens",
      "The glue keeps curing faster in the dark",
      "The part cools down suddenly",
    ],
    answer: 0,
    explanation:
      "While held, the part can only creep part of the way. The rest is stored as stress in the glue and shows up at release. So the reading that counts is the one after release, not the one during cure.",
    review: { chapter: 4, beat: 2 },
  },
  {
    topic: "bonding",
    question: "What does the final verification compare?",
    options: [
      "The unit's answers to known inputs against a known reference, plus checks on light level and leakage",
      "The unit's weight before and after gluing",
      "The colour of the cured glue against a chart",
      "The stage position against the CAD model",
    ],
    answer: 0,
    explanation:
      "Known weights, known inputs, answers within half a step (½ LSB) of the truth; plus enough light overall, no weak channel and no leaks. The acceptance test is the computation itself.",
    review: { chapter: 4, beat: 5 },
  },
  {
    topic: "bonding",
    question: "A bonded unit still gives the right answers on every test input, but its throughput is below the limit. Why reject it?",
    options: [
      "Less light means less margin against noise, so it may not stay right; and a dim unit signals the process is off",
      "It should not be rejected; right answers are all that matter",
      "Throughput limits exist only to save electricity",
      "Because the glue must have failed",
    ],
    answer: 0,
    explanation:
      "The station rescales brightness before comparing answers, so a uniformly dim unit can still compute correctly today. The limits protect the margin it needs on a noisy day and after ageing.",
    review: { chapter: 4, beat: 5 },
  },
];

export const PROMPTS: Prompt[] = [
  {
    topic: "compute",
    prompt: "Explain, as if to a friend, how shining light at a grid of pixels can multiply a matrix by a vector.",
    points: [
      "Each pixel dims its beam by a set fraction: that is a multiplication.",
      "Each detector collects a whole row of beams: that is an addition.",
      "Columns carry the inputs, rows give the outputs, so the grid is the matrix.",
    ],
  },
  {
    topic: "compute",
    prompt: "Why is alignment a correctness problem for an optical processor, and not just an efficiency problem?",
    points: [
      "Misplaced light is multiplied by a neighbouring pixel's weight.",
      "The result is a confident answer to a different sum (W_eff instead of W).",
      "So the acceptance test has to be the computation, not just the power.",
    ],
  },
  {
    topic: "coupling",
    prompt: "Walk through the three ways a fibre can be misaligned to a chip and say which matters most, with rough numbers.",
    points: [
      "Sideways: exp(−d²/w²); about ±2.5 µm for 1 dB with a 5.2 µm spot.",
      "Tilt: exp(−(πwθ/λ)²); about ±45 mrad for 1 dB.",
      "Gap: 1/(1+(z/2z_R)²); about 56 µm for 1 dB. Sideways dominates.",
    ],
  },
  {
    topic: "coupling",
    prompt: "How would you decide the order in which to align six axes on a joint you have never seen before?",
    points: [
      "Compute the 1 dB tolerance of each axis from the beam sizes.",
      "Compare with the placement uncertainty: a ratio above 1 must be aligned; far above 1 needs a search for first light.",
      "Fussiest first; touch up axes between about 0.1 and 1; skip axes below about 0.1; polish together at the end.",
    ],
  },
  {
    topic: "search",
    prompt: "Compare hill climb, gradient ascent and dither. When would you pick each?",
    points: [
      "Hill climb: simple, robust, one axis at a time, more readings.",
      "Gradient: fewest readings on a smooth quiet hill; fragile in noise.",
      "Dither: most readings per move but best noise rejection; good for holding a peak.",
    ],
  },
  {
    topic: "search",
    prompt: "What is a merit function, and what would you use for a multi-channel part?",
    points: [
      "The single number the search maximises: it defines “good”.",
      "Total power can be fooled by a one-channel shift (87.5 %).",
      "Use weakest channel, or a matrix score: right-place light minus leaks minus unevenness.",
    ],
  },
  {
    topic: "bonding",
    prompt: "Describe cure shift and how you would control it on a production line.",
    points: [
      "Glue shrinks about 1 %; asymmetry turns that into a net shift of a micron or so.",
      "Log pre-bond and post-bond position on every unit; split into mean and scatter.",
      "Pre-offset the mean once it is statistically real; reduce scatter by joint design and dispense control.",
    ],
  },
  {
    topic: "bonding",
    prompt: "A unit passed alignment at 99.7 % and failed final test at 92 %. What do you check first?",
    points: [
      "The light during cure and at release: where did it fall?",
      "This unit's cure shift against the population: mean moved, or an outlier?",
      "Glue volume and symmetry, UV dose, and whether the pre-offset was applied.",
    ],
  },
];
