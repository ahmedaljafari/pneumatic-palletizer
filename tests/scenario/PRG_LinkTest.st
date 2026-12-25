(* Stands in for the FluidSIM circuit: reads bToFluid, moves the two axes and answers in bFromFluid
   with a delay of 0.2 s. Runs before PRG_FluidSIM in the CODESYS simulation. *)
PROGRAM PRG_LinkTest
VAR
    aOut      : ARRAY[0..9] OF BYTE;
    iPos      : INT := 0;
    bOut      : BYTE;
    rX        : REAL := 900.0;     // strokes in mm
    rZ        : REAL := 300.0;
    iPhase    : INT := 0;
    iTime     : INT := 0;
    iMaxLayer : INT := 0;
    iAlarmMax : INT := 0;
    xFinished : BOOL;
    xOk       : BOOL;
END_VAR

// Outputs arrive 10 scans late
bOut := aOut[iPos];
aOut[iPos] := bToFluid1;
iPos := (iPos + 1) MOD 10;

IF bOut.0 THEN rX := MIN(1900.0, rX + 14.0); END_IF
IF bOut.1 THEN rX := MAX(0.0, rX - 14.0); END_IF
IF bOut.2 THEN rZ := MIN(850.0, rZ + 8.0); END_IF
IF bOut.3 THEN rZ := MAX(0.0, rZ - 8.0); END_IF

bFromFluid1.0 := iPhase = 1 OR iPhase = 5;        // START
bFromFluid1.1 := iPhase = 7;                      // STOP
bFromFluid1.2 := iPhase = 4;                      // RESET
bFromFluid1.3 := iPhase <> 3;                     // E-STOP, normally closed
bFromFluid1.4 := rX <= 5.0;
bFromFluid1.5 := rX >= 1895.0;
bFromFluid1.6 := rZ <= 5.0;
bFromFluid1.7 := bOut.4;
bFromFluid2.0 := rZ >= 350.0;
bFromFluid2.1 := rZ >= 550.0;
bFromFluid2.2 := rZ >= 650.0;
bFromFluid2.3 := rZ >= 750.0;
bFromFluid2.7 := TRUE;

iSetRows   := 1;
iSetLayers := 2;
iMaxLayer  := MAX(iMaxLayer, PRG_Palletizer.fbPallet.iLayer);
iAlarmMax  := MAX(iAlarmMax, iAlarm);

iTime := iTime + 1;
CASE iPhase OF
    0: IF iTime > 25 THEN iPhase := 1; END_IF
    1: IF iMode = MODE_RUNNING THEN iPhase := 2; END_IF
    2: IF iRowsPlaced = 1 AND bOut.0 AND rX > 500.0 THEN iPhase := 3; iTime := 0; END_IF
    3: IF iTime > 25 AND iMode = MODE_ALARM THEN iPhase := 4; END_IF
    4: IF iMode = MODE_STOPPED THEN iPhase := 5; END_IF
    5: IF iMode = MODE_RUNNING THEN iPhase := 6; END_IF
    6: IF iPalletsDone = 1 THEN iPhase := 7; END_IF
    7: IF iMode = MODE_STOPPED THEN iPhase := 8; END_IF
    8: xFinished := TRUE;
END_CASE
xOk := xFinished AND iPalletsDone = 1 AND PRG_Plant.iDropped = 0 AND iAlarmMax = AL_ESTOP AND iMaxLayer = 2;
END_PROGRAM
