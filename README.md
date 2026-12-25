# Pneumatic palletizing cell

A PLC program in Structured Text for a pneumatic gantry that stacks boxes on a pallet, with a 3D simulation that runs **the same source files** in the browser.

![One pallet, 6x speed](docs/demo.gif)

The control program and the machine model are plain `.st` files. CODESYS compiles them, and a small compiler in this repository translates them to JavaScript for the 3D view and the automated tests. There is no second, hand-written copy of the logic.

**Try it:** [open the simulation in your browser](https://ahmedaljafari.github.io/pneumatic-palletizer/), or download [docs/index.html](docs/index.html). It is one file, without libraries or a server. Press **Start**, change the recipe, or tick a fault and see how the program reacts.

**Video:** [watch one linked run](https://ahmedaljafari.github.io/pneumatic-palletizer/video.mp4) (69 s, no sound). The circuit was recorded in FluidSIM 6 while it was linked to the PLC program in CODESYS. The 3D view replays the signals logged in the same run.

[![Video: 3D simulation and FluidSIM circuit in the same run](docs/video.jpg)](https://ahmedaljafari.github.io/pneumatic-palletizer/video.mp4)

## What the machine does

1. The infeed belt collects a row of five boxes against an end stop. A small cylinder holds back the next box.
2. Five suction cups on a pneumatic gantry pick up the whole row and place it on the pallet.
3. The pallet moves on by one row, against the next of four stopper cylinders.
4. After the last row of a layer the pallet returns to the start. After the last layer it leaves and an empty one arrives.

The recipe sets 1 to 4 rows, 1 to 3 layers and the number of pallets in a batch (0 = endless).

## Architecture

```mermaid
flowchart LR
  subgraph ST["plc/src (Structured Text)"]
    C["PRG_Palletizer<br>modes, alarms, recipe"] --> I[FB_Infeed]
    C --> G[FB_Gantry]
    C --> P[FB_Pallet]
    M["PRG_Plant<br>machine model"]
  end
  ST --> X[CODESYS project]
  ST --> J["sim/st.mjs<br>ST to JavaScript"]
  J --> T[Automated tests]
  J --> V[3D simulation]
```

| Path | Content |
|---|---|
| `plc/src` | PLC program and machine model |
| `plc/Palletizer.project` | CODESYS project built from `plc/src` |
| `plc/Palletizer.xml` | The same program as PLCopen XML |
| `plc/Palletizer_FluidSIM.circ` | Pneumatic and electrical circuit for FluidSIM 6 |
| `plc/fluidsim` | Link between the program and the circuit, CODESYS only |
| `sim` | ST compiler, WebGL2 renderer, 3D scene, operator panel |
| `tests` | Automated tests and the scenario that also runs in CODESYS |
| `tools` | Build, capture, CODESYS and FluidSIM scripts |

### Gantry sequence

```mermaid
stateDiagram-v2
  [*] --> RETURN
  RETURN --> IDLE: lift up, at pick position
  IDLE --> PICK_DOWN: row ready
  PICK_DOWN --> GRIP: cups touch the boxes
  GRIP --> PICK_UP: vacuum for 200 ms
  PICK_UP --> WAIT_PALLET: lift up
  WAIT_PALLET --> TO_PLACE: pallet in position
  TO_PLACE --> PLACE_DOWN: at place position
  PLACE_DOWN --> RELEASE: boxes touch down
  RELEASE --> PLACE_UP: blow-off done, vacuum gone
  PLACE_UP --> RETURN: lift up
```

### Interlocks and alarms

- The gantry moves sideways only with the lift up.
- The pallet moves only when the lift is up or the gantry is at the pick position.
- A row is lifted only after the vacuum switch has confirmed it.
- An alarm removes every motion output in the same scan. The vacuum stays on, so a carried row is not dropped.
- After Reset and Start the sequence continues at the step where it stopped, except where the table says otherwise.

| Alarm | Cause | Reaction |
|---|---|---|
| 1 | Emergency stop | Freeze, continue after Reset and Start |
| 2 | Lift not in position after 6 s | Freeze, continue after Reset and Start |
| 3 | Gantry not in position after 6 s | Freeze, continue after Reset and Start |
| 4 | No vacuum at pick, or vacuum not released, after 6 s | At pick the row is tried again, at release the step continues |
| 5 | Vacuum lost while carrying | The row is replaced by a new one |
| 6 | Pallet not in position after 10 s | Freeze, continue after Reset and Start |

### Inputs and outputs

| Inputs | | Outputs | |
|---|---|---|---|
| `I_Start`, `I_Stop`, `I_Reset` | Push buttons | `Q_Belt` | Infeed belt |
| `I_EStopOK` | Emergency stop status, FALSE = pressed | `Q_Clamp` | Clamp for the box behind the row |
| `B_RowFront`, `B_RowRear` | First and last box of the row | `Q_ToPlace`, `Q_ToPick` | Gantry, 5/3 valve, closed centre |
| `S_GantryPick`, `S_GantryPlace` | Gantry end positions | `Q_LiftDown`, `Q_LiftUp` | Lift, 5/3 valve, closed centre |
| `S_LiftUp`, `S_Contact` | Lift up, cups resting on a load | `Q_Vacuum`, `Q_BlowOff` | Suction cups |
| `S_Vacuum` | Vacuum switch | `Q_PalletFwd`, `Q_PalletRev` | Pallet conveyor |
| `S_PalletHome`, `S_PalletExit` | Pallet at the start, at the exit | `Q_Stopper[1..4]` | Stopper cylinders |
| `S_PalletStop[1..4]` | Pallet against a stopper | `Q_LampRun`, `Q_LampAlarm`, `Q_LampDone` | Signal tower |

## Run it

**Simulation:** open `docs/index.html`.

**Tests and build** (Node.js 20 or newer, no packages to install):

```
npm test
npm run build
```

**CODESYS** (made with V3.5 SP11 Patch 4): open `plc/Palletizer.project`, choose *Online > Simulation*, log in and start the program. Set `GVL_IO.I_Start` to TRUE and back to FALSE, like a push button. After an alarm do the same with `I_Reset`, then with `I_Start`. `xSimulation` in `GVL_HMI` switches the machine model on or off. To rebuild the project from the source files:

```
pwsh tools/codesys.ps1 build
```

## FluidSIM circuit

![The circuit during a linked run, the lift places a row on the pallet](docs/fluidsim.png)

`plc/Palletizer_FluidSIM.circ` is the circuit of the cell: gantry `1A` and lift `2A` on 5/3 valves, the ejector with vacuum switch `3S1`, the clamp `4A`, the stopper cylinders `5A` to `8A`, and the push buttons. The control program stays in CODESYS. The two programs exchange four bytes over OPC:

| Byte in `GVL_FluidSIM` | Direction | Content, bit 0 first |
|---|---|---|
| `bFromFluid1` | to CODESYS | START, STOP, RESET, E-STOP OK, `1S1` pick, `1S2` place, `2S1` lift up, `3S1` vacuum |
| `bFromFluid2` | to CODESYS | `2S2` to `2S5` lift strokes, bit 7 = circuit is running |
| `bToFluid1` | to FluidSIM | to pallet, to belt, lift down, lift up, vacuum, clamp, belt, pallet forward |
| `bToFluid2` | to FluidSIM | pallet back, stoppers 1 to 4, lamps run, alarm, done |

While the circuit runs, it replaces the two axes, the vacuum and the buttons of the machine model. Belt, boxes and pallet are still simulated in `PRG_Plant`. The time limit of a gantry step rises from 6 s to 15 s, because the OPC link can pause for a few seconds.

To run both together you need FluidSIM 6, the CODESYS OPC DA server and a soft PLC:

1. The OPC server needs a PLC named `PLC_GW3` that points to your soft PLC (gateway interface, address 127.0.0.1).
2. In CODESYS open `plc/Palletizer.project`, clear *Online > Simulation*, select the soft PLC, log in and start.
3. In FluidSIM open the circuit and start the simulation. Wait until it runs in real time.
4. Click the suction cup `3A` once, so that it rests on the boxes. Without this the vacuum switch never closes and the program stops with alarm 4.
5. Hold START for about two seconds. OPC does not transfer very short presses.

Without FluidSIM the project runs with its own machine model. After the circuit has stopped, the PLC keeps the last values it received. Choose *Online > Reset warm* before you go on without FluidSIM.

`python tools/fluidsim_build.py` generates the circuit again. It takes the symbols from the examples of an installed FluidSIM 6.

## Tests

The tests cover all 12 recipes, batches, stopping, an emergency stop in each of the 10 gantry steps, stuck cylinders, a leaking vacuum, a lost row, missing boxes and missing pallets. The interlocks are checked in every scan of every test on the machine cell.

One scenario, with a lost row and an emergency stop, also runs inside the CODESYS simulation, which records every change of mode, alarm, gantry step and pallet state. The test compares this log with the JavaScript run: the state sequences must be identical. The log carries a hash of the source files, so it cannot go out of date unnoticed. To record it again:

```
pwsh tools/codesys.ps1 scenario
```

A second CODESYS run checks the FluidSIM link without FluidSIM. `PRG_LinkTest` plays the part of the circuit, with an output delay of 10 scans, and goes through an emergency stop, Reset, Start and a pallet with two layers:

```
pwsh tools/codesys.ps1 link
```

## Limits

- Simulated only. The program has not run on a real machine or a hardware PLC.
- The software emergency stop is not a safety function. A real machine needs a risk assessment and a safety circuit in hardware.
- The first start expects an empty pallet conveyor.
- If the lift sinks while the gantry travels, the gantry stops with alarm 3. The program does not raise the lift again by itself.
- The machine model uses simple motion and no air pressure. Its times are assumptions, not measurements.
- The linked run was checked by hand on one PC with the soft PLC of CODESYS: a pallet with 2 rows and 2 layers without an alarm, an emergency stop with a row on the cups, Reset and Start. Losing a row was not tried with FluidSIM.
- The OPC link is slow. Reading many variables online in CODESYS at the same time can hold it up for more than 15 s, and the gantry then stops with alarm 2 or 3.
- The clamp and stopper cylinders in the circuit give no feedback, and the blow-off valve is not drawn.
- `sim/st.mjs` supports only the part of Structured Text that this project uses and rejects everything else.

## Source

The idea comes from Stefan Hesse, *99 Examples of Pneumatic Applications*, Blue Digest on Automation, Festo, 2000, Example 51, p. 65. The program, the machine model, the 3D scene and the numbers are not from the book. Stacking in several layers, the return movement of the pallet and the contact switch are additions to the example. This project is not affiliated with Festo.

## License

[MIT](LICENSE)
