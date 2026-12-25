(* Plant model for simulation: belt, gantry, vacuum, pallet. Fixed step of 20 ms, units m and s. *)
PROGRAM PRG_Plant
VAR CONSTANT
    T_STEP     : REAL := 0.02;
    BOX_LEN    : REAL := 0.24;    // along the belt, five boxes = 1.2 m
    BOX_HEIGHT : REAL := 0.2;
    BELT_TOP   : REAL := 0.6;
    PALLET_TOP : REAL := 0.5;
    X_PLACE    : REAL := 1.9;
    Z_UP       : REAL := 1.45;
    Z_MIN      : REAL := 0.55;
    ACC        : REAL := 2.5;
END_VAR
VAR
    arBox      : ARRAY[1..14] OF REAL;    // distance of the box front to the end stop
    iBoxes     : INT := 0;
    rFeedTime  : REAL := 0.0;
    rX         : REAL := 0.6;             // starts away from home on purpose
    rVx        : REAL;
    rZ         : REAL := 1.2;             // height of the suction cups
    rVz        : REAL;
    rVacuum    : REAL;                    // 0..1
    xCarry     : BOOL;
    iDropped   : INT;                     // rows lost
    xPallet    : BOOL;
    rPallet    : REAL := -3.2;            // pallet centre, 0 = below the place position
    aiStack    : ARRAY[1..4] OF INT;      // boxes on top of each other in every row
    iSlot      : INT := 1;                // pallet row below the gripper
    arStop     : ARRAY[1..4] OF REAL := [-0.3, -0.1, 0.1, 0.3];
    rFloor     : REAL;
    rTarget    : REAL;
    rNew       : REAL;
    rLimit     : REAL;
    xRowOnBelt : BOOL;
    i          : INT;
END_VAR

// 1. Infeed belt. New boxes arrive every 0.9 s
rFeedTime := rFeedTime + T_STEP;
IF rFeedTime >= 0.9 AND NOT xFltNoBoxes AND iBoxes < 13 AND Q_Belt THEN
    IF iBoxes = 0 THEN
        rLimit := 0.0;
    ELSE
        rLimit := arBox[iBoxes] + BOX_LEN;
    END_IF
    IF rLimit <= 2.9 THEN
        iBoxes := iBoxes + 1;
        arBox[iBoxes] := 2.9;
        rFeedTime := 0.0;
    END_IF
END_IF
IF Q_Belt THEN
    rLimit := 0.0;
    FOR i := 1 TO iBoxes DO
        IF NOT (Q_Clamp AND i > BOXES_PER_ROW) THEN
            arBox[i] := MAX(rLimit, arBox[i] - 0.4 * T_STEP);
        END_IF
        rLimit := arBox[i] + BOX_LEN;
    END_FOR
END_IF
B_RowFront := FALSE;
B_RowRear  := FALSE;
FOR i := 1 TO iBoxes DO
    IF arBox[i] < 0.005 THEN
        B_RowFront := TRUE;
    END_IF
    IF arBox[i] <= 1.08 AND arBox[i] + BOX_LEN >= 1.08 THEN
        B_RowRear := TRUE;
    END_IF
END_FOR
xRowOnBelt := FALSE;
IF iBoxes >= BOXES_PER_ROW THEN
    xRowOnBelt := arBox[BOXES_PER_ROW] < 0.97;
END_IF

// 2. Horizontal axis with end cushioning
rTarget := 0.0;
IF Q_ToPlace AND NOT xFltGantry THEN
    rTarget := MIN(1.0, SQRT(2.0 * ACC * MAX(0.0, X_PLACE - rX)) + 0.03);
ELSIF Q_ToPick AND NOT xFltGantry THEN
    rTarget := -MIN(1.0, SQRT(2.0 * ACC * MAX(0.0, rX)) + 0.03);
END_IF
rVx := rVx + LIMIT(-2.0 * ACC * T_STEP, rTarget - rVx, 2.0 * ACC * T_STEP);
rX  := LIMIT(0.0, rX + rVx * T_STEP, X_PLACE);
IF xExtAxes THEN
    rX  := LIMIT(0.0, rExtX, X_PLACE);
    rVx := 0.0;
END_IF
S_GantryPick  := rX <= 0.002;
S_GantryPlace := rX >= X_PLACE - 0.002;

// 3. Pallet row below the gripper and height of the surface below the cups
iSlot := 0;
FOR i := 1 TO 4 DO
    IF xPallet AND ABS(rPallet - arStop[i]) < 0.02 THEN
        iSlot := i;
    END_IF
END_FOR
rFloor := 0.0;
IF rX < 0.1 AND xRowOnBelt AND NOT xCarry THEN
    rFloor := BELT_TOP + BOX_HEIGHT;
ELSIF rX > X_PLACE - 0.1 AND iSlot > 0 THEN
    rFloor := PALLET_TOP + INT_TO_REAL(aiStack[MAX(1, iSlot)]) * BOX_HEIGHT;
    IF xCarry THEN
        rFloor := rFloor + BOX_HEIGHT;
    END_IF
END_IF

// 4. Lift
rTarget := 0.0;
IF Q_LiftDown AND NOT xFltLift THEN
    rTarget := -0.6;
ELSIF Q_LiftUp AND NOT xFltLift THEN
    rTarget := 0.6;
END_IF
rVz := rVz + LIMIT(-2.0 * ACC * T_STEP, rTarget - rVz, 2.0 * ACC * T_STEP);
rNew := rZ + rVz * T_STEP;
IF xExtAxes THEN
    rNew := rExtZ;
    rVz  := 0.0;
END_IF
rZ  := LIMIT(MAX(Z_MIN, rFloor), rNew, Z_UP);
S_LiftUp  := rZ >= Z_UP - 0.002;
S_Contact := rFloor > 0.0 AND rZ <= rFloor + 0.002;

// 5. Vacuum
IF Q_Vacuum THEN
    rTarget := 0.3;
    IF (S_Contact OR xCarry) AND NOT xFltLeak AND (xExtVacuum OR NOT xExtAxes) THEN
        rTarget := 1.0;
    END_IF
    rVacuum := rVacuum + (rTarget - rVacuum) * T_STEP / 0.15;
ELSIF Q_BlowOff THEN
    rVacuum := rVacuum - rVacuum * T_STEP / 0.08;
ELSE
    rVacuum := rVacuum - rVacuum * T_STEP / 0.3;
END_IF
S_Vacuum := rVacuum > 0.7;

IF NOT xCarry AND S_Vacuum AND S_Contact AND rX < 0.1 AND xRowOnBelt THEN
    // The row leaves the belt
    xCarry := TRUE;
    FOR i := 1 TO iBoxes - BOXES_PER_ROW DO
        arBox[i] := arBox[i + BOXES_PER_ROW];
    END_FOR
    iBoxes := iBoxes - BOXES_PER_ROW;
ELSIF xCarry AND rVacuum < 0.5 THEN
    xCarry := FALSE;
    IF S_Contact AND iSlot > 0 THEN
        aiStack[MAX(1, iSlot)] := aiStack[MAX(1, iSlot)] + 1;
    ELSE
        iDropped := iDropped + 1;
    END_IF
END_IF

// 6. Pallet conveyor
IF NOT xPallet AND NOT xFltNoPallet THEN
    xPallet := TRUE;
    rPallet := -3.2;                      // empty pallets arrive below the infeed belt
    FOR i := 1 TO 4 DO
        aiStack[i] := 0;
    END_FOR
END_IF
IF xPallet AND NOT xFltPallet THEN
    IF Q_PalletFwd THEN
        rNew := rPallet + 0.5 * T_STEP;
        FOR i := 1 TO 4 DO
            IF Q_Stopper[i] AND rPallet <= arStop[i] + 0.0001 AND rNew > arStop[i] THEN
                rNew := arStop[i];
            END_IF
        END_FOR
        rPallet := rNew;
    ELSIF Q_PalletRev THEN
        rPallet := MAX(-3.2, rPallet - 0.5 * T_STEP);
    END_IF
    IF rPallet > 2.4 THEN
        xPallet := FALSE;
    END_IF
END_IF
S_PalletHome := xPallet AND ABS(rPallet + 0.6) < 0.015;
S_PalletExit := xPallet AND rPallet >= 1.4 AND rPallet <= 2.2;
FOR i := 1 TO 4 DO
    S_PalletStop[i] := xPallet AND Q_Stopper[i] AND ABS(rPallet - arStop[i]) < 0.002;
END_FOR
END_PROGRAM
