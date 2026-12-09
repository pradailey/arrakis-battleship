# Audio credits

All sound files are by **Kenney** (www.kenney.nl) and released under **Creative Commons Zero (CC0 1.0)**: https://creativecommons.org/publicdomain/zero/1.0/. Credit is not required, but it is given gladly. The original OGG files were converted to MP3 (mono, 44.1 kHz, 96 kbps) without other changes.

| File (`src/assets/audio/`)       | Used for                               | Pack                 | Source URL                                | Author | License |
| -------------------------------- | -------------------------------------- | -------------------- | ----------------------------------------- | ------ | ------- |
| `click_001.mp3`                  | Most buttons (default click)           | Interface Sounds 1.0 | https://kenney.nl/assets/interface-sounds | Kenney | CC0 1.0 |
| `confirmation_001.mp3`           | Start Match / Start Battle             | Interface Sounds 1.0 | https://kenney.nl/assets/interface-sounds | Kenney | CC0 1.0 |
| `back_001.mp3`                   | Close / Main menu / Clear              | Interface Sounds 1.0 | https://kenney.nl/assets/interface-sounds | Kenney | CC0 1.0 |
| `drop_001.mp3`                   | Placing and rotating ships             | Interface Sounds 1.0 | https://kenney.nl/assets/interface-sounds | Kenney | CC0 1.0 |
| `error_001.mp3`                  | Invalid placement or shot              | Interface Sounds 1.0 | https://kenney.nl/assets/interface-sounds | Kenney | CC0 1.0 |
| `thrusterFire_000.mp3`           | Firing a shot, artillery launch        | Sci-Fi Sounds 1.0    | https://kenney.nl/assets/sci-fi-sounds    | Kenney | CC0 1.0 |
| `lowFrequency_explosion_000.mp3` | Hit body; sink explosion, pitched down | Sci-Fi Sounds 1.0    | https://kenney.nl/assets/sci-fi-sounds    | Kenney | CC0 1.0 |
| `lowFrequency_explosion_001.mp3` | Hit: initial blast                     | Sci-Fi Sounds 1.0    | https://kenney.nl/assets/sci-fi-sounds    | Kenney | CC0 1.0 |

## Hit and sink layering

The hit plays both explosion files together, at reduced gain and faded out by 0.88 s, under `heavyExplosion`. A ship sinking (by a shot, the worm or a special weapon) plays the bigger sink explosion instead: `lowFrequency_explosion_000.mp3` at 0.6x speed (lower and longer), faded out by 1.55 s, under `sinkBlast`. `sandSink` starts when it ends, 1.6 s later. Both are levelled so the sequence peaks below -0.5 dBFS (checked in `e2e/audio-levels.spec.ts`).

## Synthesized sounds

These are not files. They are generated at runtime with the Web Audio API in `src/audio/synth.ts`, are original to this project, and are covered by its license.

| Function             | Used for                                                                |
| -------------------- | ----------------------------------------------------------------------- |
| `startAmbientBed`    | Looping desert wind and low drone (music channel)                       |
| `windGust`           | Wind gust previewing the volume sliders                                 |
| `launchWhoosh`       | Projectile launch, layered over `thrusterFire_000.mp3`                  |
| `sandHiss`           | Shot into open sand (miss)                                              |
| `rockCrack`          | Shot into a boulder (wasted)                                            |
| `heavyExplosion`     | Hit: thump, low crunch and debris tail over both explosion files        |
| `sinkBlast`          | Ship sunk: deep falling boom, shockwave and a long debris tail          |
| `sandSink`           | Ship sunk: low rumble and sub-bass, played after the sink explosion     |
| `sandPour`           | Pouring sand inside `sandSink`                                          |
| `wormWarning`        | Worm sign warning: pulsing tremor under the banner                      |
| `wormApproach`       | Worm approach: low sand rumble swelling as the ripples close in         |
| `wormAttack`         | Worm strike: sand crash, growling roar and falling sub-bass             |
| `winJingle`          | Victory end screen                                                      |
| `loseJingle`         | Defeat end screen                                                       |
| `maulaClick`         | Maula Pistol launch: spring click, metal twang and a thin air streak    |
| `artilleryThump`     | Harkonnen Artillery launch: heavy low thump over `thrusterFire_000.mp3` |
| `powerUnlockedChime` | Special weapon unlocked: short bright rising chime                      |
| `powerStinger`       | Special-move stinger: swelling low chord and shimmer as a power starts  |
| `thumperPulse`       | Thumper Strike: repeating deep thumps over a growing rumble             |
| `thumperRoar`        | Thumper Strike: the worm's deep bellow as it erupts                     |
| `thumperImpact`      | Thumper Strike: heavy sub-bass impact and falling sand                  |
| `lasgunCharge`       | Lasgun Strike: rising charge hum with a quickening flutter              |
| `lasgunSweep`        | Lasgun Strike: sustained beam tone sweeping across the line             |
| `lasgunSizzle`       | Lasgun Strike: crackling sizzle on the impacted cells                   |

Total audio on disk: about 62 KB.
