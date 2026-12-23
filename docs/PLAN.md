# Plan

## Done in build 1 (first playable)
- One zone: meadow, pond and stream, mossy ruins, deep woods, boar field, the golem's hollow.
- Placement rules for every object, checked by `test/worldgen.test.mjs`.
- Eat dazed enemies to steal 6 skills, skill levels, 3 evolution stages.
- Stone golem boss with slam, boulders and minions.
- Local co-op for 2 players, gamepad and touch controls, sound effects.

## Done in build 2 (online co-op)
- Room codes for 2 to 5 players through the claude.ai `room` capability, host runs the enemies, host hand-off, progress saved per room.

## Done in build 3
- Web spider (Web Shot) and sand lizard (Tail Whip), 8 skills.
- Evolution branches: stage 2 form follows what you ate most, each with a perk.
- How-to-play screen with a bestiary. Faster drawing (cached glow, bodies and spore clouds).

## Done in build 4
- Zone 2, Frostfen: winter palette swap of the art, frozen lake (slippery ice), snow wolf (Pounce), frost wisp (Frost Breath), the yeti boss (charge, icicles, frost breath, wisps), Blizzard. Portal from zone 1, followed by everyone in an online room.

## Done in build 5
- Chiptune music made in code: meadow, Frostfen and boss tracks (N toggles music).
- Game feel: hit pauses, screen flash on slams and evolving, camera nudge on attacks, slime trails, "Gulp!".
- Balance: evolving needs 240 essence (about 2 to 4 minutes), so the branch reflects how you played. `test/balance.mjs` runs a bot to measure it.

## Next
4. **Saving:** keep stage, skills and levels between visits.
5. **Music:** a short looping chiptune per zone.
