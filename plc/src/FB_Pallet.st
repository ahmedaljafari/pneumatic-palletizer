(* Moves the pallet row by row against the stoppers and exchanges full pallets. *)
FUNCTION_BLOCK FB_Pallet
VAR_INPUT
    xEnable    : BOOL;
    xClear     : BOOL;       // lift is up, the pallet may move
    xRowPlaced : BOOL;
    iRows      : INT;
    iLayers    : INT;
END_VAR
VAR_OUTPUT
    xFwd        : BOOL;
    xRev        : BOOL;
    axStopper   : ARRAY[1..4] OF BOOL;
    xReady      : BOOL;
    xPalletDone : BOOL;      // one scan: a full pallet has left
    iState      : INT := 0;
    iRow        : INT := 1;
    iLayer      : INT := 1;
    iAlarm      : INT;
END_VAR
VAR
    iTimedState : INT := -1;
    tonState    : TON;
    i           : INT;
END_VAR

xFwd        := FALSE;
xRev        := FALSE;
xPalletDone := FALSE;
iAlarm      := AL_NONE;

tonState(IN := xEnable AND xClear AND iState = iTimedState AND iState <> PS_READY, PT := T#10S);
iTimedState := iState;

IF xEnable THEN
    CASE iState OF
        PS_INDEX:
            xFwd := NOT S_PalletStop[iRow];
            IF S_PalletStop[iRow] THEN
                iState := PS_READY;
            END_IF

        PS_READY:
            IF xRowPlaced THEN
                IF iRow < iRows THEN
                    iRow   := iRow + 1;
                    iState := PS_INDEX;
                ELSIF iLayer < iLayers THEN
                    iRow   := 1;
                    iLayer := iLayer + 1;
                    iState := PS_REWIND;
                ELSE
                    iState := PS_EJECT;
                END_IF
            END_IF

        PS_REWIND:
            xRev := NOT S_PalletHome;
            IF S_PalletHome THEN
                iState := PS_INDEX;
            END_IF

        PS_EJECT:
            xFwd := TRUE;
            IF S_PalletExit THEN
                iState := PS_LEAVE;
            END_IF

        PS_LEAVE:
            xFwd := TRUE;
            IF NOT S_PalletExit THEN
                xPalletDone := TRUE;
                iRow   := 1;
                iLayer := 1;
                iState := PS_INDEX;
            END_IF
    END_CASE

    IF tonState.Q THEN
        iAlarm := AL_PALLET;
    END_IF
END_IF

// Only the stopper of the current row is raised
FOR i := 1 TO 4 DO
    axStopper[i] := i = iRow AND (iState = PS_INDEX OR iState = PS_READY);
END_FOR
xReady := iState = PS_READY AND S_PalletStop[iRow];

// Interlock
xFwd := xFwd AND xClear;
xRev := xRev AND xClear;
END_FUNCTION_BLOCK
