(* Machine control: modes, alarms, recipe and the handshake between the three stations. *)
PROGRAM PRG_Palletizer
VAR
    fbInfeed    : FB_Infeed;
    fbGantry    : FB_Gantry;
    fbPallet    : FB_Pallet;
    rtStart     : R_TRIG;
    rtReset     : R_TRIG;
    xEnable     : BOOL;
    xLastPallet : BOOL;
    iRows       : INT := 4;
    iLayers     : INT := 2;
    iBatch      : INT := 0;
    tonLampOn   : TON;
    tonLampOff  : TON;
END_VAR

rtStart(CLK := I_Start);
rtReset(CLK := I_Reset);

// 1. Modes
IF NOT I_EStopOK AND iAlarm = AL_NONE THEN
    iAlarm := AL_ESTOP;
END_IF
IF iAlarm <> AL_NONE THEN
    iMode := MODE_ALARM;
    IF rtReset.Q AND I_EStopOK THEN
        iAlarm := AL_NONE;
        iMode  := MODE_STOPPED;
    END_IF
ELSIF I_Stop THEN
    IF iMode = MODE_RUNNING THEN
        iMode := MODE_STOPPING;
    END_IF
ELSIF rtStart.Q THEN
    IF xBatchDone THEN
        xBatchDone   := FALSE;
        iPalletsDone := 0;
    END_IF
    iMode := MODE_RUNNING;
END_IF
xEnable := iMode = MODE_RUNNING OR iMode = MODE_STOPPING;

// 2. The recipe is taken over only for a new pallet
IF fbPallet.iRow = 1 AND fbPallet.iLayer = 1 AND fbPallet.iState = PS_INDEX THEN
    iRows   := LIMIT(1, iSetRows, MAX_ROWS);
    iLayers := LIMIT(1, iSetLayers, MAX_LAYERS);
END_IF
iBatch := MAX(0, iSetBatch);

// 3. Stations. No row is picked ahead once the last pallet of the batch is full
xLastPallet := iBatch > 0 AND iPalletsDone + 1 >= iBatch
               AND (fbPallet.iState = PS_EJECT OR fbPallet.iState = PS_LEAVE);
fbGantry(xEnable      := xEnable,
         xStart       := iMode = MODE_RUNNING AND fbInfeed.xRowReady AND NOT xLastPallet,
         xPalletReady := fbPallet.xReady);
fbInfeed(xEnable := xEnable, xRowTaken := fbGantry.xRowTaken);
fbPallet(xEnable    := xEnable,
         xClear     := S_LiftUp OR S_GantryPick,
         xRowPlaced := fbGantry.xRowPlaced,
         iRows      := iRows,
         iLayers    := iLayers);

// 4. Counters and end of batch
IF fbGantry.xRowPlaced THEN
    iRowsPlaced := iRowsPlaced + 1;
END_IF
IF fbPallet.xPalletDone THEN
    iPalletsDone := iPalletsDone + 1;
    IF iBatch > 0 AND iPalletsDone >= iBatch THEN
        xBatchDone := TRUE;
        iMode      := MODE_STOPPING;
    END_IF
END_IF
IF iMode = MODE_STOPPING AND fbGantry.iStep = GS_IDLE AND fbPallet.iState = PS_READY THEN
    iMode := MODE_STOPPED;
END_IF

// 5. Alarms: the first one stops the machine in the same scan
IF fbGantry.iAlarm <> AL_NONE THEN
    iAlarm := fbGantry.iAlarm;
ELSIF fbPallet.iAlarm <> AL_NONE THEN
    iAlarm := fbPallet.iAlarm;
END_IF
IF iAlarm <> AL_NONE THEN
    iMode := MODE_ALARM;
END_IF
xEnable := iMode = MODE_RUNNING OR iMode = MODE_STOPPING;

// 6. Outputs. The lift must be up before the gantry moves sideways
Q_Belt      := fbInfeed.xBelt AND xEnable;
Q_Clamp     := fbInfeed.xClamp;
Q_ToPlace   := fbGantry.xToPlace AND S_LiftUp AND xEnable;
Q_ToPick    := fbGantry.xToPick AND S_LiftUp AND xEnable;
Q_LiftDown  := fbGantry.xDown AND xEnable;
Q_LiftUp    := fbGantry.xUp AND xEnable;
Q_Vacuum    := fbGantry.xVacuum;            // kept in an alarm: never drop a row
Q_BlowOff   := fbGantry.xBlowOff AND xEnable;
Q_PalletFwd := fbPallet.xFwd AND xEnable;
Q_PalletRev := fbPallet.xRev AND xEnable;
Q_Stopper   := fbPallet.axStopper;

// 7. Signal lamps
tonLampOn(IN := NOT tonLampOff.Q, PT := T#500MS);
tonLampOff(IN := tonLampOn.Q, PT := T#500MS);
Q_LampRun   := xEnable;
Q_LampAlarm := iMode = MODE_ALARM AND NOT tonLampOn.Q;
Q_LampDone  := xBatchDone;
END_PROGRAM
