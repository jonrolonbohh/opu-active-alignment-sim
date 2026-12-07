# Self-quiz: active alignment of an optical processor

A printable copy of the quiz in the web app (Quiz tab). Answers and explanations are folded
under each question. Generated from `web/src/quiz-data.ts` by `npm run quiz:md`; do not edit by hand.

## How light does the maths

**1. In this optical processor, what physically performs one multiplication?**

- A. A lens focusing the beam to a point
- B. A detector counting photons one at a time
- C. A pixel that reflects a set fraction of the light hitting it
- D. A transistor switching on and off

<details><summary>Answer</summary>

**C.** Brightness in (x) times the fraction the pixel reflects (w) gives brightness out (w × x). The dimming is the multiplication; nothing has to calculate it. *(Story: chapter 1, step 1.)*

</details>

**2. How does the processor add numbers together?**

- A. A digital adder circuit sums the beams after each pixel
- B. Beams interfere so that their colours combine
- C. Each pixel adds a fixed offset to its beam
- D. Several beams land on one detector, which reports the total light

<details><summary>Answer</summary>

**D.** A detector cannot tell beams apart: it reports total light, like one bucket under several taps. Multiply by dimming, add by collecting. *(Story: chapter 1, step 2.)*

</details>

**3. The pixel grid holds [[1, 2], [3, 4]] and the inputs are 5 and 6. What do the two detectors read?**

- A. 17 and 39
- B. 23 and 34
- C. 11 and 39
- D. 17 and 33

<details><summary>Answer</summary>

**A.** Each row is one detector: 1×5 + 2×6 = 17 and 3×5 + 4×6 = 39. (23 and 34 is what you get if you sum down the columns instead of along the rows.) *(Story: chapter 1, step 3.)*

</details>

**4. The grid is nudged so that 10 % of each row's light lands on the neighbouring row. What happens?**

- A. The chip detects the error and flags it
- B. The detectors still give confident readings, but they are answers to a different sum
- C. The chip goes dark and reports nothing
- D. The answers stay correct but everything is 10 % dimmer

<details><summary>Answer</summary>

**B.** Stray light is multiplied by the wrong weight and added in as if nothing happened: 17 and 39 become 20.16 and 38.64. Nothing in the hardware knows it is wrong. That is why misalignment is a correctness problem, not only a brightness problem. *(Story: chapter 1, step 4.)*

</details>

**5. Why is a shift of exactly one whole pixel an especially nasty error?**

- A. The pixels are damaged by light that lands on their edges
- B. It can only be seen with a microscope
- C. Every spot is centred on a pixel again, so the signal looks bright and clean, but every beam is hitting the wrong weight
- D. It is the shift at which the least light is reflected

<details><summary>Answer</summary>

**C.** A search that only chases brightness is happy there. It is a false peak: strong signal, wrong arithmetic. Catching it needs a check on the pattern, not just the total. *(Story: chapter 1, step 5.)*

</details>

**6. What makes alignment “active”?**

- A. The parts are moved by motors instead of by hand
- B. The glue is cured with UV light rather than heat
- C. A camera lines up marks printed on the two parts
- D. You watch the light passing through the parts while you move them, and stop where the light says is best

<details><summary>Answer</summary>

**D.** Passive alignment trusts mechanical features or camera marks. Active alignment uses the optical signal itself as the feedback, which is what gets you to sub-micron accuracy. *(Story: chapter 1, step 6.)*

</details>

## Why a tiny miss costs light

**7. A fibre's light spot has radius w = 5.2 µm. You slide the fibre sideways by 5.2 µm. Roughly how much light still couples?**

- A. About 37 %
- B. About 79 %
- C. About 50 %
- D. About 14 %

<details><summary>Answer</summary>

**A.** Coupling falls as exp(−d²/w²). At d = w that is exp(−1) ≈ 37 %. (79 % is the 1 dB point, reached at only 2.5 µm.) *(Story: chapter 2, step 2.)*

</details>

**8. What does “1 dB of loss” mean in everyday terms?**

- A. About 90 % of the light is lost
- B. About 20 % of the light is lost
- C. About 1 % of the light is lost
- D. Half of the light is lost

<details><summary>Answer</summary>

**B.** 1 dB ≈ 20 % lost (79 % left), 3 dB ≈ half lost, 10 dB ≈ 90 % lost. The error that costs 1 dB is the usual yardstick for how fussy an axis is. *(Story: chapter 2, step 2.)*

</details>

**9. For a standard fibre-to-chip joint, which error is the most forgiving?**

- A. Up–down position
- B. They are all equally sensitive
- C. The gap along the beam (about 56 µm costs 1 dB)
- D. Sideways position (about 2.5 µm costs 1 dB)

<details><summary>Answer</summary>

**C.** Across a gap the beam only spreads slowly: the Rayleigh range is about 55 µm here. Sideways, the two 5 µm spots simply stop overlapping. Gap is more than twenty times more forgiving. *(Story: chapter 2, step 4.)*

</details>

**10. Why does tilting the beam lose light, even if it still lands in the right place?**

- A. A tilted beam is physically longer and is absorbed more
- B. Tilt changes the colour of the light
- C. The beam reflects off the glass surface instead of entering
- D. Its wave crests arrive slanted, so across the spot they fall out of step with what the receiver expects and cancel

<details><summary>Answer</summary>

**D.** Coupling needs the arriving wavefronts to match the receiver's. Tilt makes them slip progressively toward the edges of the spot; once the slip nears half a wavelength, crest meets trough. *(Story: chapter 2, step 3.)*

</details>

**11. You redesign the optics so the light spot is twice as wide. What happens to the tolerances?**

- A. Sideways position gets more forgiving; tilt gets fussier
- B. Both get more forgiving
- C. Both get fussier
- D. Sideways position gets fussier; tilt gets more forgiving

<details><summary>Answer</summary>

**A.** Position tolerance scales with w; tilt tolerance scales with 1/w. A wide spot overlaps well when shifted, but its far-apart edges slip out of step at a smaller angle. It is why collimators, with their wide beams, are fussy about tilt and relaxed about position. *(Story: chapter 2, step 3.)*

</details>

**12. An 8-fibre array is rolled slightly about the beam direction. Which channels lose light first?**

- A. Only channel 1
- B. The outer ones: they sit furthest from the pivot, so they move the most
- C. The middle ones
- D. All channels equally

<details><summary>Answer</summary>

**B.** Roll acts through a lever arm, like a seesaw. With fibres 127 µm apart the end ones are 444 µm from the centre: a 2 mrad roll moves them 0.9 µm while the middle barely moves. *(Story: chapter 2, step 6.)*

</details>

**13. The 8-fibre block is shifted sideways by exactly one channel spacing (127 µm). What does the total power read?**

- A. 100 %: every fibre has a waveguide
- B. 50 %
- C. 87.5 % of maximum: seven channels are lit, through the wrong waveguides, and one is dark
- D. 0 %: nothing lines up

<details><summary>Answer</summary>

**C.** Seven of eight fibres line up perfectly with a neighbour's waveguide: 7/8 = 87.5 %. It looks like a summit. Only the per-channel pattern (one dark channel) gives it away. *(Story: chapter 2, step 6.)*

</details>

**14. On one axis a part starts within ±2 mrad of ideal, and the 1 dB tolerance on that axis is ±45 mrad. What should the alignment recipe do with that axis?**

- A. Search it first, since angles are the hardest
- B. Search it last, with the finest step
- C. Dither it continuously during the cure
- D. Leave it alone: it is already well inside tolerance

<details><summary>Answer</summary>

**D.** Starting uncertainty divided by tolerance is 0.04, far below 1. Searching it costs time and can only add noise. Spend the readings on axes where that ratio is well above 1. *(Story: chapter 2, step 5.)*

</details>

## Finding the peak in the dark

**15. Why start with a spiral scan instead of going straight to gradient ascent?**

- A. Far from the peak the meter reads zero everywhere, so there is no slope to follow
- B. Spirals use fewer readings than any other method
- C. Gradient ascent only works in one dimension
- D. The stage can only move in spirals at first

<details><summary>Answer</summary>

**A.** The part may start 100 µm off while the light spot is about 10 µm wide. On flat ground every clever method is blind. The spiral's only job is to find first light. *(Story: chapter 3, step 2.)*

</details>

**16. In a hill climb, what do you do when no nudge in any direction improves the reading?**

- A. Switch the UV lamp on
- B. Halve the step size and try again; stop once the step is smaller than you care about
- C. Declare failure and restart the spiral
- D. Double the step size to escape

<details><summary>Answer</summary>

**B.** No improvement means you are near the top at that step size. Shrinking the step refines the position; the final step size sets the accuracy. *(Story: chapter 3, step 3.)*

</details>

**17. What is the main weakness of gradient ascent?**

- A. It needs to see the whole landscape first
- B. It always overshoots the peak by one step
- C. Noise: the slope comes from the difference of nearly equal readings, so flicker can point it the wrong way
- D. It can only move one axis at a time

<details><summary>Answer</summary>

**C.** It measures the slope with small test steps, then strides uphill on all axes at once. Fast on a smooth hill, but a noisy meter corrupts the slope estimate, especially near the flat top. *(Story: chapter 3, step 4.)*

</details>

**18. Why does a dither (lock-in) search cope well with a noisy signal?**

- A. It ignores the light meter and uses a camera
- B. It takes only one reading per move
- C. It moves so fast that the noise cannot keep up
- D. Its direction comes from a whole circle of readings in step with the motion, so random flicker averages out

<details><summary>Answer</summary>

**D.** Circling makes the light wobble in time with the motion. Picking out just that wobble (the lock-in idea from radio) rejects noise that is not in step. The cost is many readings per move. *(Story: chapter 3, step 5.)*

</details>

**19. What is the basic move of the Nelder–Mead method?**

- A. Flip the worst corner of a small shape of test points through the opposite side
- B. Measure the slope and step along it
- C. Step outward in a square spiral
- D. Fit a parabola and jump to its top

<details><summary>Answer</summary>

**A.** It keeps a simplex (a triangle in 2D), drops the worst corner by reflecting it, stretches after a success and shrinks after failures. No slopes needed. *(Story: chapter 3, step 6.)*

</details>

**20. Why is “total power” not always a safe thing to maximise?**

- A. It is safe; there is no better merit function
- B. A position one channel over scores 87.5 % with one channel dark; a weakest-channel or matrix score exposes it
- C. Total power cannot be measured accurately
- D. Total power always peaks at zero gap

<details><summary>Answer</summary>

**B.** The search climbs whatever number you give it. The merit function is where you define “good”: weakest channel punishes dark channels and roll; matrix fidelity rewards the right light on the right pixel and subtracts leaks. *(Story: chapter 3, step 7.)*

</details>

**21. In a staged recipe, which axes do you align first?**

- A. The most forgiving, to warm up
- B. All six together from the very start
- C. The fussiest: where starting uncertainty is largest compared with tolerance
- D. Always x, then y, then z

<details><summary>Answer</summary>

**C.** The tolerance table sets the order. For the fibre joint that is sideways position; for the metasurface, modelled here as a mirror aiming at a small target 20 mm away, it is tilt. A final polish moves all axes together. *(Story: chapter 3, step 8.)*

</details>

## Glue, cure shift and the final check

**22. Why does a UV-cured glue joint move the part?**

- A. The UV light heats the part until it melts slightly
- B. The glue expands as it hardens and pushes the part away
- C. The gripper vibrates during the cure
- D. The glue shrinks as it hardens, and uneven glue pulls harder on one side

<details><summary>Answer</summary>

**D.** About 1 % linear shrinkage on a 500 µm bead is 5 µm of pull. A perfectly even joint would cancel it; a 24 % lopsided one leaves about 1.3 µm of cure shift. *(Story: chapter 4, step 1.)*

</details>

**23. What is pre-compensation?**

- A. Parking the part deliberately off-peak, opposite to the expected cure shift, so the glue pulls it onto the peak
- B. Curing the glue twice
- C. Aligning the part a second time after the glue has set
- D. Using more glue so the joint is stronger

<details><summary>Answer</summary>

**A.** Park position = peak position − expected shift. Like a golfer aiming uphill of the hole. You cannot re-align after the cure, so you aim off before it. *(Story: chapter 4, step 3.)*

</details>

**24. With pre-compensation on, the light reading drops just before the UV comes on. Is something wrong?**

- A. No, but the unit will fail verification
- B. No. The part was moved off the peak on purpose; the light should recover as the glue pulls it back
- C. Yes. The search has failed and should be rerun
- D. Yes. The laser is drifting

<details><summary>Answer</summary>

**B.** In the example run the light dips to about 92 % at the park position and finishes near 99 %. The pre-bond dip is the signature of a working pre-offset. *(Story: chapter 4, step 3.)*

</details>

**25. Which part of the cure shift can pre-compensation remove?**

- A. Only the random scatter
- B. None; it only makes the glue cure faster
- C. The repeatable average. The unit-to-unit scatter remains
- D. All of it

<details><summary>Answer</summary>

**C.** An offset is one fixed number, so it cancels the part of the shift that is the same every time. The random part needs a better joint: thinner, more symmetric glue, lower-shrink adhesive. *(Story: chapter 4, step 4.)*

</details>

**26. When should the station start applying a learned cure-shift offset?**

- A. After the very first unit
- B. Never; the offset should be set by hand
- C. Only after a unit has failed
- D. Once it has several units and the average shift is clearly bigger than its own uncertainty

<details><summary>Answer</summary>

**D.** This simulator waits for at least five units and an average more than three times its standard error. Compensating for a “pattern” that is really noise adds error instead of removing it. *(Story: chapter 4, step 4.)*

</details>

**27. Why does extra shift appear the moment the gripper lets go?**

- A. The gripper was resisting the glue's pull; releasing it lets the stored stress relax
- B. The gripper knocks the part as it opens
- C. The glue keeps curing faster in the dark
- D. The part cools down suddenly

<details><summary>Answer</summary>

**A.** While held, the part can only creep part of the way. The rest is stored as stress in the glue and shows up at release. So the reading that counts is the one after release, not the one during cure. *(Story: chapter 4, step 2.)*

</details>

**28. What does the final verification compare?**

- A. The stage position against the CAD model
- B. The unit's answers to known inputs against a known reference, plus checks on light level and leakage
- C. The unit's weight before and after gluing
- D. The colour of the cured glue against a chart

<details><summary>Answer</summary>

**B.** Known weights, known inputs, answers within half a step (½ LSB) of the truth; plus enough light overall, no weak channel and no leaks. The acceptance test is the computation itself. *(Story: chapter 4, step 5.)*

</details>

**29. A bonded unit still gives the right answers on every test input, but its throughput is below the limit. Why reject it?**

- A. Throughput limits exist only to save electricity
- B. Because the glue must have failed
- C. Less light means less margin against noise, so it may not stay right; and a dim unit signals the process is off
- D. It should not be rejected; right answers are all that matter

<details><summary>Answer</summary>

**C.** The station rescales brightness before comparing answers, so a uniformly dim unit can still compute correctly today. The limits protect the margin it needs on a noisy day and after ageing. *(Story: chapter 4, step 5.)*

</details>

## Say it out loud

Answer each in plain words in under a minute, then check the points.

**Explain, as if to a friend, how shining light at a grid of pixels can multiply a matrix by a vector.**

<details><summary>A good answer covers</summary>

- Each pixel dims its beam by a set fraction: that is a multiplication.
- Each detector collects a whole row of beams: that is an addition.
- Columns carry the inputs, rows give the outputs, so the grid is the matrix.

</details>

**Why is alignment a correctness problem for an optical processor, and not just an efficiency problem?**

<details><summary>A good answer covers</summary>

- Misplaced light is multiplied by a neighbouring pixel's weight.
- The result is a confident answer to a different sum (W_eff instead of W).
- So the acceptance test has to be the computation, not just the power.

</details>

**Walk through the three ways a fibre can be misaligned to a chip and say which matters most, with rough numbers.**

<details><summary>A good answer covers</summary>

- Sideways: exp(−d²/w²); about ±2.5 µm for 1 dB with a 5.2 µm spot.
- Tilt: exp(−(πwθ/λ)²); about ±45 mrad for 1 dB.
- Gap: 1/(1+(z/2z_R)²); about 56 µm for 1 dB. Sideways dominates.

</details>

**How would you decide the order in which to align six axes on a joint you have never seen before?**

<details><summary>A good answer covers</summary>

- Compute the 1 dB tolerance of each axis from the beam sizes.
- Compare with the placement uncertainty: a ratio above 1 must be aligned; far above 1 needs a search for first light.
- Fussiest first; touch up axes between about 0.1 and 1; skip axes below about 0.1; polish together at the end.

</details>

**Compare hill climb, gradient ascent and dither. When would you pick each?**

<details><summary>A good answer covers</summary>

- Hill climb: simple, robust, one axis at a time, more readings.
- Gradient: fewest readings on a smooth quiet hill; fragile in noise.
- Dither: most readings per move but best noise rejection; good for holding a peak.

</details>

**What is a merit function, and what would you use for a multi-channel part?**

<details><summary>A good answer covers</summary>

- The single number the search maximises: it defines “good”.
- Total power can be fooled by a one-channel shift (87.5 %).
- Use weakest channel, or a matrix score: right-place light minus leaks minus unevenness.

</details>

**Describe cure shift and how you would control it on a production line.**

<details><summary>A good answer covers</summary>

- Glue shrinks about 1 %; asymmetry turns that into a net shift of a micron or so.
- Log pre-bond and post-bond position on every unit; split into mean and scatter.
- Pre-offset the mean once it is statistically real; reduce scatter by joint design and dispense control.

</details>

**A unit passed alignment at 99.7 % and failed final test at 92 %. What do you check first?**

<details><summary>A good answer covers</summary>

- The light during cure and at release: where did it fall?
- This unit's cure shift against the population: mean moved, or an outlier?
- Glue volume and symmetry, UV dose, and whether the pre-offset was applied.

</details>
