(* Pick-and-place sequence of the gantry: horizontal axis, lift and vacuum cups. *)
FUNCTION_BLOCK FB_Gantry
VAR_INPUT
    xEnable      : BOOL;     // FALSE freezes the sequence, the vacuum stays as it is
    xStart       : BOOL;
    xPalletReady : BOOL;
END_VAR
VAR_OUTPUT
    xToPlace   : BOOL;
    xToPick    : BOOL;
    xDown      : BOOL;
    xUp        : BOOL;
    xVacuum    : BOOL;
    xBlowOff   : BOOL;
    xRowTaken  : BOOL;       // one scan: the row has left the belt
    xRowPlaced : BOOL;       // one scan: the row is on the pallet, lift is up
    iStep      : INT := 0;
    iAlarm     : INT;
END_VAR
VAR
    iTimedStep : INT := -1;
    tonStep    : TON;
    tonGrip    : TON;
    tonBlow    : TON;
    tonLost    : TON;
END_VAR

xToPlace   := FALSE;
xToPick    := FALSE;
xDown      := FALSE;
xUp        := FALSE;
xBlowOff   := FALSE;
xRowTaken  := FALSE;
xRowPlaced := FALSE;
iAlarm     := AL_NONE;

// The step timer restarts on every step change and after a freeze
tonStep(IN := xEnable AND iStep = iTimedStep AND iStep <> GS_IDLE AND iStep <> GS_WAIT_PALLET, PT := tStepLimit);
iTimedStep := iStep;
tonGrip(IN := xEnable AND iStep = GS_GRIP AND S_Vacuum, PT := T#200MS);
tonBlow(IN := xEnable AND iStep = GS_RELEASE, PT := T#400MS);
tonLost(IN := xEnable AND iStep >= GS_PICK_UP AND iStep <= GS_PLACE_DOWN AND NOT S_Vacuum, PT := T#100MS);

IF xEnable THEN
    CASE iStep OF
        GS_RETURN:
            xUp     := NOT S_LiftUp;
            xToPick := S_LiftUp AND NOT S_GantryPick;
            IF S_LiftUp AND S_GantryPick THEN
                iStep := GS_IDLE;
            END_IF

        GS_IDLE:
            IF xStart THEN
                iStep := GS_PICK_DOWN;
            END_IF

        GS_PICK_DOWN:
            xDown := NOT S_Contact;
            IF S_Contact THEN
                iStep := GS_GRIP;
            END_IF

        GS_GRIP:
            xVacuum := TRUE;
            IF tonGrip.Q THEN
                iStep := GS_PICK_UP;
            END_IF

        GS_PICK_UP:
            xUp := NOT S_LiftUp;
            IF S_LiftUp THEN
                xRowTaken := TRUE;
                iStep := GS_WAIT_PALLET;
            END_IF

        GS_WAIT_PALLET:
            IF xPalletReady THEN
                iStep := GS_TO_PLACE;
            END_IF

        GS_TO_PLACE:
            xToPlace := NOT S_GantryPlace;
            IF S_GantryPlace THEN
                iStep := GS_PLACE_DOWN;
            END_IF

        GS_PLACE_DOWN:
            xDown := xPalletReady AND NOT S_Contact;
            IF S_Contact THEN
                iStep := GS_RELEASE;
            END_IF

        GS_RELEASE:
            xVacuum  := FALSE;
            xBlowOff := TRUE;
            IF tonBlow.Q AND NOT S_Vacuum THEN
                iStep := GS_PLACE_UP;
            END_IF

        GS_PLACE_UP:
            xUp := NOT S_LiftUp;
            IF S_LiftUp THEN
                xRowPlaced := TRUE;
                iStep := GS_RETURN;
            END_IF
    END_CASE

    // Supervision
    IF tonLost.Q THEN
        // The boxes are gone: ask for a new row and start over
        iAlarm    := AL_ROW_LOST;
        xVacuum   := FALSE;
        xRowTaken := TRUE;
        iStep     := GS_RETURN;
    ELSIF tonStep.Q THEN
        CASE iStep OF
            GS_PICK_DOWN, GS_PICK_UP, GS_PLACE_DOWN, GS_PLACE_UP:
                iAlarm := AL_LIFT;
            GS_TO_PLACE:
                iAlarm := AL_GANTRY;
            GS_GRIP:
                iAlarm  := AL_VACUUM;
                xVacuum := FALSE;
                iStep   := GS_RETURN;    // the row is still on the belt: try again
            GS_RELEASE:
                iAlarm := AL_VACUUM;
            GS_RETURN:
                IF S_LiftUp THEN
                    iAlarm := AL_GANTRY;
                ELSE
                    iAlarm := AL_LIFT;
                END_IF
        END_CASE
    END_IF
END_IF
END_FUNCTION_BLOCK
