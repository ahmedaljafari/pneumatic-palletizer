(* Process image. On a real machine these variables are mapped to the I/O modules. *)
VAR_GLOBAL
    // Operator panel
    I_Start       : BOOL;
    I_Stop        : BOOL;
    I_Reset       : BOOL;
    I_EStopOK     : BOOL := TRUE;            // normally closed, FALSE = pressed

    // Sensors
    B_RowFront    : BOOL;                    // box at the end of the infeed belt
    B_RowRear     : BOOL;                    // box at the last place of the row
    S_GantryPick  : BOOL;
    S_GantryPlace : BOOL;
    S_LiftUp      : BOOL;
    S_Contact     : BOOL;                    // cup carrier compressed: load is resting
    S_Vacuum      : BOOL;                    // vacuum switch
    S_PalletHome  : BOOL;
    S_PalletStop  : ARRAY[1..4] OF BOOL;     // pallet rests against stopper i
    S_PalletExit  : BOOL;

    // Actuators
    Q_Belt        : BOOL;
    Q_Clamp       : BOOL;                    // holds back the box behind the row
    Q_ToPlace     : BOOL;                    // 5/3 closed-centre valve: both off = hold
    Q_ToPick      : BOOL;
    Q_LiftDown    : BOOL;                    // 5/3 closed-centre valve: both off = hold
    Q_LiftUp      : BOOL;
    Q_Vacuum      : BOOL;
    Q_BlowOff     : BOOL;
    Q_PalletFwd   : BOOL;
    Q_PalletRev   : BOOL;
    Q_Stopper     : ARRAY[1..4] OF BOOL;
    Q_LampRun     : BOOL;
    Q_LampAlarm   : BOOL;                    // flashing
    Q_LampDone    : BOOL;                    // batch complete
END_VAR
