(* Test scenario that runs both in CODESYS and in Node: one pallet with a lost row and an
   emergency stop. Every change of a station state is logged. *)
PROGRAM PRG_Scenario
VAR
    iPhase    : INT := 0;
    iWait     : INT := 0;
    xFinished : BOOL;
    iScan     : INT := 0;
    aiStation : ARRAY[1..250] OF INT;    // 1 mode, 2 alarm, 3 gantry, 4 pallet
    aiValue   : ARRAY[1..250] OF INT;    // pallet: state + 100 * row + 1000 * layer
    aiScan    : ARRAY[1..250] OF INT;
    iCount    : INT := 0;
    aiNow     : ARRAY[1..4] OF INT;
    aiLast    : ARRAY[1..4] OF INT := [-1, -1, -1, -1];
    i         : INT;
END_VAR

aiNow[1] := iMode;
aiNow[2] := iAlarm;
aiNow[3] := PRG_Palletizer.fbGantry.iStep;
aiNow[4] := PRG_Palletizer.fbPallet.iState + 100 * PRG_Palletizer.fbPallet.iRow + 1000 * PRG_Palletizer.fbPallet.iLayer;
FOR i := 1 TO 4 DO
    IF aiNow[i] <> aiLast[i] AND iCount < 250 THEN
        iCount := iCount + 1;
        aiStation[iCount] := i;
        aiValue[iCount]   := aiNow[i];
        aiScan[iCount]    := iScan;
        aiLast[i] := aiNow[i];
    END_IF
END_FOR
IF NOT xFinished THEN
    iScan := iScan + 1;
END_IF

CASE iPhase OF
    0:  // small pallet: 2 rows, 2 layers
        iSetRows   := 2;
        iSetLayers := 2;
        I_Start    := TRUE;
        iPhase     := 1;
    1, 5, 9:
        IF iMode = MODE_RUNNING THEN
            I_Start := FALSE;
            iPhase  := iPhase + 1;
        END_IF
    2:  // the cups leak while the second row is carried
        IF iRowsPlaced = 1 AND aiNow[3] = GS_TO_PLACE THEN
            xFltLeak := TRUE;
            iPhase   := 3;
        END_IF
    3:
        IF iMode = MODE_ALARM THEN
            xFltLeak := FALSE;
            I_Reset  := TRUE;
            iPhase   := 4;
        END_IF
    4, 8:
        IF iMode = MODE_STOPPED THEN
            I_Reset := FALSE;
            I_Start := TRUE;
            iPhase  := iPhase + 1;
        END_IF
    6:  // emergency stop with a row on the cups
        IF iRowsPlaced = 2 AND aiNow[3] = GS_PLACE_DOWN THEN
            I_EStopOK := FALSE;
            iPhase    := 7;
        END_IF
    7:
        iWait := iWait + 1;
        IF iWait > 50 THEN
            I_EStopOK := TRUE;
            I_Reset   := TRUE;
            iPhase    := 8;
        END_IF
    10:
        IF iPalletsDone = 1 THEN
            I_Stop := TRUE;
            iPhase := 11;
        END_IF
    11:
        IF iMode = MODE_STOPPED THEN
            I_Stop    := FALSE;
            xFinished := TRUE;
            iPhase    := 12;
        END_IF
END_CASE
END_PROGRAM
