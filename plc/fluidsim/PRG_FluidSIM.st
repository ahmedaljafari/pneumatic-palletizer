(* Runs before PLC_PRG. With FluidSIM connected, the push buttons, the two pneumatic axes and the
   vacuum come from the circuit. Belt, boxes and pallet stay in PRG_Plant. *)
PROGRAM PRG_FluidSIM
VAR
    xWasConnected : BOOL;
END_VAR

xExtAxes := bFromFluid2.7;
IF xExtAxes THEN
    tStepLimit := T#15S;                     // the OPC link can stop for a few seconds
    I_Start    := bFromFluid1.0;
    I_Stop     := bFromFluid1.1;
    I_Reset    := bFromFluid1.2;
    I_EStopOK  := bFromFluid1.3;             // normally closed contact

    // Horizontal axis: 1S1 at the belt, 1S2 at the pallet
    IF bFromFluid1.4 THEN
        rExtX := 0.0;
    ELSIF bFromFluid1.5 THEN
        rExtX := 1.9;
    ELSE
        rExtX := 0.95;
    END_IF

    // Lift: 2S1 up, 2S2..2S5 are the heights at which the cups can meet a load
    IF bFromFluid1.6 THEN
        rExtZ := 1.45;
    ELSIF bFromFluid2.3 THEN
        rExtZ := 0.7;                        // 2S5, first layer
    ELSIF bFromFluid2.2 THEN
        rExtZ := 0.8;                        // 2S4, belt
    ELSIF bFromFluid2.1 THEN
        rExtZ := 0.9;                        // 2S3, second layer
    ELSIF bFromFluid2.0 THEN
        rExtZ := 1.1;                        // 2S2, third layer
    ELSE
        rExtZ := 1.3;
    END_IF
    xExtVacuum := bFromFluid1.7;             // 3S1
ELSIF xWasConnected THEN
    I_Start   := FALSE;
    I_Stop    := FALSE;
    I_Reset   := FALSE;
    I_EStopOK := TRUE;
    tStepLimit := T#6S;
END_IF
xWasConnected := xExtAxes;

bToFluid1.0 := Q_ToPlace;
bToFluid1.1 := Q_ToPick;
bToFluid1.2 := Q_LiftDown;
bToFluid1.3 := Q_LiftUp;
bToFluid1.4 := Q_Vacuum;
bToFluid1.5 := Q_Clamp;
bToFluid1.6 := Q_Belt;
bToFluid1.7 := Q_PalletFwd;
bToFluid2.0 := Q_PalletRev;
bToFluid2.1 := Q_Stopper[1];
bToFluid2.2 := Q_Stopper[2];
bToFluid2.3 := Q_Stopper[3];
bToFluid2.4 := Q_Stopper[4];
bToFluid2.5 := Q_LampRun;
bToFluid2.6 := Q_LampAlarm;
bToFluid2.7 := Q_LampDone;
END_PROGRAM
