// Draws the cell. Every position comes from the variables of PRG_Plant, nothing is animated on its own
// except the stroke of the small stopper cylinders and boxes that fell down.
// World axes: x = gantry and pallet travel, y = up, z = along the infeed belt. Units: m.
const RGB = (h) => [16, 8, 0].map((s) => (((h >> s) & 255) / 255) ** 1.12);
const COL = {
  floor: RGB(0xc9cfd3), frame: RGB(0x2f3e46), alu: RGB(0xb9c2c7), steel: RGB(0x8d989e), dark: RGB(0x23292d), belt: RGB(0x3b4347),
  valve: RGB(0x1f7a8c), carton: RGB(0xc79a63), wood: RGB(0xd9b382), wood2: RGB(0xc49a68), yellow: RGB(0xf2b705), red: RGB(0xd7263d), green: RGB(0x1f9d55), off: RGB(0x5a6468),
};
export const BACKGROUND = RGB(0xe6eaec);
const BOX = [.196, .196, .236], X_PLACE = 1.9, ROLLER_TOP = .356;

export function createScene(r, m) {
  const P = (n) => m.get('PRG_Plant.' + n);
  const stroke = [0, 0, 0, 0];
  let fallen = [], dropped = 0, carry = [0, 0], clamp = 0;

  const carton = (x, y, z, o) => r.box([x, y, z], BOX, COL.carton, { kind: 1, gloss: .02, ...o });
  const lamp = (pos, on, color) => r.box(pos, [.04, .04, .04], on ? color : COL.off, { glow: on ? 1 : 0, shadow: false });

  // Top of whatever lies below a falling box
  function ground(x, z) {
    const c = X_PLACE + P('rPallet');
    if (P('xPallet') && Math.abs(x - c) < .4 && Math.abs(z) < .6) return .5 + .2 * P('aiStack')[Math.max(0, Math.min(3, Math.round((c + .3 - x) / .2)))];
    if (Math.abs(x) < .16 && z < .64) return .6;
    return Math.abs(z) < .62 && x > -1.8 && x < 4.55 ? ROLLER_TOP : 0;
  }

  // Called once per PLC scan
  function step(dt) {
    const q = m.get('Q_Stopper');
    for (let i = 0; i < 4; i++) stroke[i] += Math.max(-dt * 6, Math.min(dt * 6, (q[i] ? 1 : 0) - stroke[i]));
    clamp += Math.max(-dt * 8, Math.min(dt * 8, (m.get('Q_Clamp') ? 1 : 0) - clamp));
    if (P('iDropped') !== dropped) {
      dropped = P('iDropped');
      for (let i = 0; i < 5; i++) fallen.push({ x: carry[0], y: carry[1] - .1, z: .48 - i * .24, vx: .25 * Math.sin(i * 2.4), vz: .15 * Math.cos(i * 1.7), vy: 0, yaw: 0, tilt: 0, w: 1.5 * Math.sin(i * 1.3 + 1), age: 0 });
    }
    carry = [P('rX'), P('rZ')];
    for (const f of fallen) {
      f.age += dt; f.vy -= 9.81 * dt; f.y += f.vy * dt;
      const low = ground(f.x, f.z) + .1;
      if (f.y < low) { f.y = low; f.vy = f.vy < -1 ? -f.vy * .25 : 0; f.vx *= .8; f.vz *= .8; f.w *= .7; }
      f.x += f.vx * dt; f.z += f.vz * dt; f.yaw += f.w * dt;
    }
    // The operator clears the floor before the restart
    if (m.get('iMode') === 1) fallen = [];
  }

  function draw() {
    r.box([1, -.02, -.4], [24, .04, 24], COL.floor, { kind: 3, gloss: 0, shadow: false });
    belt(); conveyor(); pallet(); gantry(); tower();
    for (const f of fallen) carton(f.x, f.y, f.z, { yaw: f.yaw });
  }

  function belt() {
    const n = P('iBoxes'), pos = P('arBox'), len = 3.05, zc = .62 - len / 2;
    r.box([0, .575, zc], [.25, .05, len], COL.belt, { kind: 2, gloss: .05, shift: beltShift() });
    for (const s of [-1, 1]) r.box([s * .145, .575, zc], [.03, .09, len + .04], COL.alu);
    for (const z of [.72, -.86, -2.35]) {
      for (const s of [-1, 1]) r.box([s * .13, z > .7 ? .29 : .265, z], [.05, z > .7 ? .58 : .53, .05], COL.frame);
      r.box([0, .16, z], [.22, .04, .04], COL.frame);
    }
    r.box([0, .69, .625], [.26, .14, .02], COL.steel);                                    // end stop
    r.box([.22, .55, -2.3], [.13, .13, .22], COL.valve);                                  // motor
    for (let i = 0; i < n; i++) carton(0, .7, .6 - pos[i] - .12);
    r.box([-.33, .69, -.72], [.2, .07, .07], COL.valve); r.box([-.33, .33, -.72], [.05, .66, .05], COL.frame); // clamp cylinder
    r.cyl([-.2 + clamp * .035, .69, -.72], .025, .14, COL.steel, { axis: 'x', gloss: .4 });
    r.box([-.125 + clamp * .027, .69, -.72], [.015, .08, .12], COL.dark);
    for (const [z, v] of [[.52, 'B_RowFront'], [-.48, 'B_RowRear']]) { r.box([.19, .69, z], [.05, .06, .05], COL.dark); lamp([.19, .74, z], m.get(v), COL.yellow); }
  }
  let shift = 0, lastBelt = 0;
  function beltShift() { // follows simulated time while the belt runs
    if (m.get('Q_Belt')) shift = (shift + .4 * (m.plc.time - lastBelt) / 1000) % 1;
    lastBelt = m.plc.time;
    return shift;
  }

  function conveyor() {
    for (let x = -1.72; x < 4.5; x += .17) r.cyl([x, ROLLER_TOP - .035, 0], .07, 1.16, COL.steel, { axis: 'z', gloss: .35 });
    for (const s of [-1, 1]) {
      r.box([1.38, .31, s * .62], [6.35, .13, .05], COL.frame);
      for (const x of [-1.6, .5, 2.6, 4.4]) r.box([x, .125, s * .62], [.07, .25, .07], COL.frame);
    }
    const stop = P('arStop');
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
      const x = X_PLACE + stop[i] + .4 + .022, h = stroke[i];
      r.box([x, .2, s * .4], [.06, .16, .06], COL.valve);
      r.cyl([x, .27 + h * .13, s * .4], .036, .16, i === m.get('PRG_Palletizer.fbPallet.iRow') - 1 ? COL.yellow : COL.steel, { gloss: .4 });
    }
  }

  function pallet() {
    if (!P('xPallet')) return;
    const c = X_PLACE + P('rPallet'), y = ROLLER_TOP, h = P('aiStack');
    for (const x of [-.35, 0, .35]) { r.box([c + x, y + .011, 0], [.1, .022, 1.2], COL.wood2, { gloss: 0 }); for (const z of [-.53, 0, .53]) r.box([c + x, y + .061, z], [.1, .078, .14], COL.wood2, { gloss: 0 }); }
    for (const z of [-.53, 0, .53]) r.box([c, y + .111, z], [.8, .022, .14], COL.wood2, { gloss: 0 });
    for (const x of [-.34, -.17, 0, .17, .34]) r.box([c + x, y + .133, 0], [.12, .022, 1.2], COL.wood, { gloss: 0 });
    for (let row = 0; row < 4; row++) for (let k = 0; k < h[row]; k++) for (let i = 0; i < 5; i++) carton(c - P('arStop')[row], .6 + k * .2, .48 - i * .24);
  }

  function gantry() {
    const x = P('rX'), z = P('rZ');
    for (const px of [-.55, 2.62]) { for (const s of [-1, 1]) { r.box([px, 1.12, s * .88], [.1, 2.24, .1], COL.frame); r.box([px, .01, s * .88], [.2, .02, .2], COL.dark); } r.box([px, 2.2, 0], [.1, .1, 1.86], COL.frame); }
    r.box([1.035, 2.2, -.1], [3.27, .14, .12], COL.alu, { gloss: .3 });                    // rodless linear unit
    r.box([1.035, 2.2, -.037], [3.0, .03, .008], COL.dark);
    r.box([x, 2.2, .03], [.3, .22, .1], COL.valve);                                       // slide
    for (const s of [-1, 1]) {                                                             // twin lift
      r.box([x, 2.02, .03 + s * .25], [.13, .44, .11], COL.valve);
      for (const g of [-.035, .035]) r.cyl([x + g, z + .52, .03 + s * .25], .024, .78, COL.steel, { gloss: .5 });
      r.box([x, z + .92, .03 + s * .25], [.13, .03, .11], COL.alu);
    }
    r.box([x, 2.12, .03], [.12, .08, .5], COL.valve);
    r.box([x, z + .115, 0], [.1, .035, 1.16], COL.alu, { gloss: .3 });
    const press = m.get('S_Contact') || P('xCarry') ? .012 : 0;
    for (let i = 0; i < 5; i++) { const zz = .48 - i * .24; r.cyl([x, z + .07, zz], .022, .08, COL.steel); r.cyl([x, z + .016 - press / 2, zz], .085 + press, .032 - press, COL.dark, { gloss: .05 }); }
    if (P('xCarry')) for (let i = 0; i < 5; i++) carton(x, z - .1, .48 - i * .24);
    lamp([-.03, 2.3, -.1], m.get('S_GantryPick'), COL.yellow); lamp([X_PLACE + .03, 2.3, -.1], m.get('S_GantryPlace'), COL.yellow);
    lamp([x, z + .16, .03], m.get('S_Vacuum'), COL.green);
  }

  function tower() {
    const p = [2.62, 0, .88];
    r.cyl([p[0], 2.3, p[2]], .03, .12, COL.steel);
    [['Q_LampRun', COL.green], ['Q_LampDone', COL.yellow], ['Q_LampAlarm', COL.red]].forEach(([v, c], i) => r.cyl([p[0], 2.4 + i * .095, p[2]], .085, .09, m.get(v) ? c : c.map((k) => k * .45 + .12), { glow: m.get(v) ? 1 : 0 }));
  }
  return { step, draw };
}
