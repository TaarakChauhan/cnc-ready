const CONFIG = {
  startCash: 5,
  player: { speed: 6.3, radius: 0.42, carry: 4 },
  transfer: 0.10,
  interact: 0.84,
  cam: { x: 14.8, y: 20.8, z: 14.8, fov: 43, lookZ: 0.42 },
  deburrMult: 1.55,
  inspectTip: 0.28,
  crateBonus: 1.8,
  cutSpeed: 0.7,
  changeover: 0.6,
  starterTray: 4,
  starterCart: { slots: 2 },
  prestigeStep: 0.25,
  prestigeGate: 10000,
  parts: {
    bracket:  { visual: 'angle-bracket', name: 'Aluminum Bracket', price: 8,  time: 2.3,  color: '#dfe6ea' },
    shaft:    { name: 'Steel Shaft',      price: 18, time: 3.4,  color: '#6d7b86' },
    flange:   { name: 'Flange',           price: 26, time: 4.0,  color: '#d4a373' },
    gear:     { name: 'Gear',             price: 42, time: 3.2,  color: '#f4b942' },
    housing:  { name: 'Engine Housing',   price: 74, time: 7.2,  color: '#3d5a80' },
    impeller: { name: 'Turbine Impeller', price: 160, time: 11.5, color: '#1abc9c' }
  },
  upgrades: [
    { id: 'speed', name: 'Move Speed', max: 8, base: 25, growth: 1.62, blurb: 'Faster steps' },
    { id: 'carry', name: 'Carry Capacity', max: 8, base: 35, growth: 1.7, blurb: '+1 item in the stack' },
    { id: 'spindle', name: 'Spindle Speed', max: 10, base: 45, growth: 1.58, blurb: 'Shorter cycle time' },
    { id: 'output', name: 'Parts / Cycle', max: 3, base: 140, growth: 2.05, blurb: '+1 part each cycle' },
    { id: 'price', name: 'Sell Price', max: 8, base: 60, growth: 1.72, blurb: '+15% payout' },
    { id: 'clients', name: 'Client Flow', max: 6, base: 55, growth: 1.68, blurb: 'Quicker arrivals, more patience' },
    { id: 'workerSpeed', name: 'Crew Speed', max: 6, base: 80, growth: 1.66, blurb: 'Workers move faster' },
    { id: 'workerCarry', name: 'Crew Capacity', max: 4, base: 100, growth: 1.8, blurb: 'Workers carry +1' }
  ],
  // Floor pads. `requires` are flags. Costs climb so the loop teaches itself.
  unlocks: [
    { id: 'boot', name: 'Work Boots', blurb: 'Move faster', cost: 12, requires: [], type: 'stat', stat: 'speed', amount: 1, x: 0, z: 2.55 },
    { id: 'carry', name: 'Carry Vest', blurb: '+2 carry slots', cost: 30, requires: ['boot'], type: 'stat', stat: 'carry', amount: 2, x: -2.4, z: 2.55 },
    { id: 'saw', name: 'Manual Saw', blurb: 'Cut stock so cycles run faster', cost: 45, requires: ['boot'], type: 'station', station: 'saw', x: -3.45, z: -4.65 },
    { id: 'lathe', name: 'CNC Lathe', blurb: 'Shafts, flanges, and gear finishing', cost: 90, requires: ['carry'], type: 'machine', machine: 'lathe', x: 5.15, z: -4.7 },
    { id: 'operator', name: 'Hire Operator', blurb: 'Loads raw stock into machines', cost: 150, requires: ['lathe'], type: 'hire', role: 'operator', x: 2.4, z: 2.55 },
    { id: 'workshop', name: 'Workshop Wing', blurb: 'Open the west wing', cost: 260, requires: ['operator'], type: 'zone', zone: 'workshop', x: -6.7, z: 2.35, pan: [-15, 1] },
    { id: 'deburr', name: 'Deburr Station', blurb: 'Finished parts sell for more', cost: 400, requires: ['workshop'], type: 'station', station: 'deburr', x: -15.2, z: -4.7 },
    { id: 'hauler', name: 'Hire Hauler', blurb: 'Carries finished parts', cost: 380, requires: ['workshop'], type: 'hire', role: 'hauler', x: -17.6, z: 0.4 },
    { id: 'gear', name: 'Gear Program', blurb: 'Mill a blank, finish it on the lathe', cost: 650, requires: ['deburr'], type: 'flag', x: -12.4, z: 3.5 },
    { id: 'inspection', name: 'Inspection', blurb: 'Quality check adds a tip', cost: 720, requires: ['deburr'], type: 'station', station: 'inspection', x: -15.2, z: -1.15 },
    { id: 'cashier', name: 'Hire Cashier', blurb: 'Serves the counter and grabs cash', cost: 900, requires: ['hauler'], type: 'hire', role: 'cashier', x: -17.6, z: 3.5 },
    { id: 'housing', name: 'Housing Fixture', blurb: 'Mill can cut engine housings', cost: 1200, requires: ['gear'], type: 'flag', x: -15.2, z: 5.15 },
    { id: 'factory', name: 'Factory Floor', blurb: 'Open the north bay', cost: 1800, requires: ['housing'], type: 'zone', zone: 'factory', x: 0, z: -2.05, pan: [0, -13] },
    { id: 'packing', name: 'Packing Station', blurb: 'Box parts into crates', cost: 2200, requires: ['factory'], type: 'station', station: 'packing', x: 0.2, z: -9.7 },
    { id: 'mill2', name: 'Second Mill', blurb: 'Another spindle on the floor', cost: 2600, requires: ['factory'], type: 'machine', machine: 'mill', x: 4.35, z: -13.35 },
    { id: 'fiveaxis', name: '5-Axis Cell', blurb: 'Slow, high-value impellers', cost: 3000, requires: ['factory'], type: 'machine', machine: 'fiveaxis', x: -5.25, z: -13.4 },
    { id: 'industrial', name: 'Industrial Plant', blurb: 'Open the east plant', cost: 4500, requires: ['fiveaxis'], type: 'zone', zone: 'industrial', x: 6.35, z: 1.35, pan: [16, 2] },
    { id: 'dock', name: 'Loading Dock', blurb: 'Corporate trucks buy crates', cost: 5200, requires: ['industrial', 'packing'], type: 'dock', x: 13.2, z: 3.3 },
    { id: 'forklift', name: 'AGV Forklift', blurb: 'Hauls crates onto the truck', cost: 6000, requires: ['dock'], type: 'hire', role: 'forklift', x: 12.2, z: 5.4 },
    { id: 'office', name: 'Front Office', blurb: 'Passive income from the shop', cost: 8000, requires: ['industrial'], type: 'office', x: 14.4, z: -2.15 }
  ],
  zones: {
    garage:     { x0: -9, x1: 9,  z0: -7, z1: 9,  vx0: -9, vx1: 9,  vz0: -7, vz1: 9 },
    workshop:   { x0: -21, x1: -6.15, z0: -7, z1: 9, vx0: -21, vx1: -9, vz0: -7, vz1: 9, flag: 'workshop' },
    factory:    { x0: -9, x1: 9, z0: -19, z1: -4.55, vx0: -9, vx1: 9, vz0: -19, vz1: -7, flag: 'factory' },
    industrial: { x0: 6.15, x1: 23, z0: -8, z1: 9, vx0: 9, vx1: 23, vz0: -8, vz1: 9, flag: 'industrial' }
  },
  levels: [0, 40, 120, 280, 650, 1400, 2800, 5500, 10000, 18000, 32000, 52000]
};

export { CONFIG };
