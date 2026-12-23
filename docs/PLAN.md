# Plan

## Done in build 1 (first playable)
- One zone: meadow, pond and stream, mossy ruins, deep woods, boar field, the golem's hollow.
- Placement rules for every object, checked by `test/worldgen.test.mjs`.
- Eat dazed enemies to steal 6 skills, skill levels, 3 evolution stages.
- Stone golem boss with slam, boulders and minions.
- Local co-op for 2 players, gamepad and touch controls, sound effects.

## Next
1. **Online co-op:** room codes, up to 4 players. Likely Supabase Realtime channels (already connected to this project), with one player's browser running the enemies.
2. **Zone 2:** a cave or swamp zone with its own enemies, skills and boss, reached through the hollow.
3. **Evolution paths:** the skills you eat most decide your stage 2 form (horned, winged, spore) instead of one big slime.
4. **Saving:** keep stage, skills and levels between visits.
5. **Music:** a short looping chiptune per zone.
