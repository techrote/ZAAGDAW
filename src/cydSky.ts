import type { CydScene } from './cydScenes.ts'

// Source IDs point into CYD-VISI0NS' December release atlas. A preset selects
// geometry as well as motion, light and the palette that best suits its shape.
export const skyScenes: CydScene[] = [
  {
    id: 25,
    source: 'voxelworld',
    name: 'Skyline',
    presets: [
      ['Lumenopolis', 88, 56, 42, 0],
      ['Spire District', 52, 74, 16, 2],
      ['Rush Hour', 166, 34, 87, 3],
    ],
  },
  {
    id: 26,
    source: 'solarflux',
    name: 'Solar Flux',
    presets: [
      ['Crown Arc', 63, 72, 36, 3],
      ['Active Meridian', 119, 53, 78, 4],
      ['Flare Braid', 155, 68, 84, 2],
    ],
  },
  {
    id: 27,
    source: 'hydro-mirror',
    name: 'Mirror Seas',
    presets: [
      ['Mirror Fjords', 49, 67, 22, 4],
      ['Sunfire Lagoon', 86, 34, 45, 3],
      ['Moonlit Tides', 119, 72, 85, 6],
    ],
  },
  {
    id: 28,
    source: 'aether-storm',
    name: 'Aether Storms',
    presets: [
      ['Rainlit Coast', 110, 40, 53, 4],
      ['Blizzard Basin', 87, 73, 65, 7],
      ['Sirocco Dunes', 159, 47, 82, 3],
    ],
  },
  {
    id: 29,
    source: 'stormglass-v2l',
    name: 'Lantern Gorge',
    presets: [
      ['Blue Hour', 100, 61, 35, 4],
      ['Seep Lanterns', 86, 37, 71, 1],
      ['Ember Strata', 141, 78, 64, 3],
    ],
  },
  {
    id: 30,
    source: 'radiance-nebula',
    name: 'Nebular Realms',
    presets: [
      ['Helium Gardens', 61, 35, 41, 5],
      ['Violet Nebula', 80, 79, 66, 6],
      ['Stellar Estuary', 105, 52, 83, 0],
    ],
  },
  {
    id: 31,
    source: 'saltglass',
    name: 'Saltglass Dunes',
    presets: [
      ['Roseglass Dawn', 75, 58, 38, 6],
      ['Blue Salt Moon', 47, 79, 25, 2],
      ['Verdigris Mirage', 154, 33, 92, 5],
    ],
  },
  {
    id: 32,
    source: 'volume-relics',
    name: 'Skybound Relics',
    presets: [
      ['Aether Arches', 118, 65, 53, 1],
      ['Floating Citadel', 75, 45, 18, 2],
      ['Halo Gate', 156, 71, 85, 6],
    ],
  },
  {
    id: 33,
    source: 'strata-depths',
    name: 'Crystal Caves',
    presets: [
      ['Lapis Grotto', 72, 40, 57, 4],
      ['Ember Vault', 120, 84, 36, 3],
      ['Spore Cathedral', 51, 63, 86, 5],
    ],
  },
  {
    id: 34,
    source: 'kinetic-life',
    name: 'Kinetic Life',
    presets: [
      ['Medusa Sea', 67, 63, 46, 6],
      ['Helix Gardens', 95, 55, 72, 1],
      ['Manta Drift', 119, 77, 62, 4],
    ],
  },
  {
    id: 35,
    source: 'nimbus-climes',
    name: 'Floating Climes',
    presets: [
      ['Skyglass Archipelago', 81, 43, 55, 4],
      ['Thunderhead Basin', 111, 81, 73, 2],
      ['Emerald Stratus', 57, 67, 34, 5],
    ],
  },
  {
    id: 36,
    source: 'atlas-voyager',
    name: 'Voyager Atlas',
    presets: [
      ['Terraced Eden', 84, 63, 48, 5],
      ['Megalith Causeway', 135, 72, 57, 2],
      ['Shardfall Pass', 165, 43, 82, 0],
    ],
  },
]
