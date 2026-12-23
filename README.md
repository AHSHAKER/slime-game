# Slime evolution

A co-op pixel art browser game. You are a jelly slime in a top-down 16-bit world.
Hit enemies until they are dazed, eat them to steal their skills, evolve, open the
stone gate and beat the golem in its hollow.

![Bridge over the stream](docs/screens/bridge.png)
![Golem fight](docs/screens/boss.png)

## Play

Open `index.html` through any static web server, for example:

```
python3 -m http.server 8000
```

then visit http://localhost:8000. Add `?seed=42` to the address for a different map.

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move | W A S D or arrows | Left stick or d-pad |
| Cast skills 1, 2, 3 (hold to repeat) | Q, E, R (or 1, 2, 3) | X, Y, B |
| Cast the last skill again | Space or left click | |
| Aim | Mouse (while it moves) | Move direction |
| Eat or use | F or right click | A or a trigger |
| Skill book | Tab or B | |

Local co-op: while Player 1 plays on the keyboard, press Start on a gamepad to add Player 2; any other button gives that pad to Player 1. With two gamepads, any button on the second one adds Player 2. P pauses, M mutes, N turns music on or off. Phones get an on-screen stick.

### Online co-op (2 to 5 players)

On the title screen, **Host online** gives a 4-letter room code. Friends open the same page, type the code and press **Join room**.
Online play uses the claude.ai `room` capability, so it works when the page is opened on claude.ai by people the page is shared with.
Served anywhere else, rooms only link tabs of the same browser (handy for testing).

- The host's page runs the enemies and the boss and shares a snapshot of them about 20 times a second.
- Everyone moves their own slime on their own page, so movement never lags. Hits, eating and the chest go through the host, so two slimes can't eat the same enemy.
- If the host leaves, the next page takes over from the last snapshot and the game goes on. A dropped phone that comes back rejoins as the same slime.
- Your slime's stage, skills and levels are saved in your browser per room code, so a reload keeps them.

## How it plays

- **Eat to steal:** an enemy at low health gets dazed (stars over its head). Eat it to steal its skill. Eating the same kind again levels the skill up, to level 5.
- **Skills:** Bounce (start), Spore Puff (mushroom), Horn Charge (boar), Bat Wings (bat, also lets you fly over deep water), Water Bullet (frog), Web Shot (spider, roots an enemy), Tail Whip (lizard, spin knockback), Crystal Shards (golem).
- **Evolution branches:** your stage 2 form follows the enemy you ate most: Spore, Horned, Winged, Tide, Silk or Scale slime. Each makes its own skill 40% stronger and adds a perk.
- **Evolve:** eating and essence orbs fill the bar. At full you become a big slime with more hearts, and the gate to the hollow opens. Eating the golem's core makes everyone a crystal slime.
- **Co-op:** a downed slime turns into a puddle; stand next to it to revive. If everyone is down, you reform at the rebirth crystal, which also heals you.
- **Frostfen (zone 2):** after the golem, a portal opens where it stood. Frostfen is a snowy zone with a frozen lake you slide on, snow wolves (Pounce) and frost wisps (Frost Breath). Beat 12 creatures to crack the ice gate, then face the yeti, eaten for Blizzard.
- **Golem:** it slams (jump or fly over the shockwave), throws boulders (watch the red marks), and calls pebble minions. Hit it hard while it rests after a slam.

## Code

Plain ES modules, no build step. All art and sound are made in code.

| File | What it does |
|---|---|
| `src/core.js` | Palette, random numbers, noise, sprite helpers |
| `src/worldgen.js` | Builds the map as data, with placement rules (trees only on grass, reeds only at the shore, and so on) |
| `src/worldart.js` | Draws the ground, animated water and every world object |
| `src/creatureart.js` | Slimes (drawn pixel by pixel so they squash and grow parts) and enemy sprites |
| `src/skills.js` | Skill, enemy, spawn and balance tables |
| `src/game.js` | Game rules: movement, skills, eating, evolving, enemies, the golem |
| `src/render.js` | Draws a frame: depth sorting, effects, cave lighting, sharp text |
| `src/hud.js` | Panels, skill bar, minimap, banners |
| `src/net.js` | Online co-op: room codes, host snapshots, event logs, host hand-off |
| `src/input.js`, `src/audio.js`, `src/main.js` | Controls, sound effects, startup and the game loop |

## Tests

```
node test/worldgen.test.mjs   # placement rules on 5 maps, every place reachable
node test/sim.test.mjs        # 3 minutes of random play, then a full boss fight
node test/net.test.mjs        # 3 players in a fake room: hits, eating, damage, chest, host leaving, zone change
node test/balance.mjs         # a bot plays solo and reports how long evolving takes (for tuning)
```

See `docs/PLAN.md` for what comes next.

`test/gallery.html` shows every slime form side by side (open it through the same web server).
