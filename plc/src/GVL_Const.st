(* State, mode and alarm codes. Shared by the PLC program, the tests and the 3D view. *)
VAR_GLOBAL CONSTANT
    // Operating modes
    MODE_STOPPED   : INT := 0;
    MODE_RUNNING   : INT := 1;
    MODE_STOPPING  : INT := 2;    // finishes the current row, then stops
    MODE_ALARM     : INT := 3;    // motion frozen, a held row stays on the cups

    // Gantry steps
    GS_RETURN      : INT := 0;    // power-up and recovery: lift up, then drive to pick
    GS_IDLE        : INT := 10;
    GS_PICK_DOWN   : INT := 20;
    GS_GRIP        : INT := 30;
    GS_PICK_UP     : INT := 40;
    GS_WAIT_PALLET : INT := 50;
    GS_TO_PLACE    : INT := 60;
    GS_PLACE_DOWN  : INT := 70;
    GS_RELEASE     : INT := 80;
    GS_PLACE_UP    : INT := 90;

    // Pallet states
    PS_INDEX       : INT := 0;    // forward against the stopper of the current row
    PS_READY       : INT := 10;
    PS_REWIND      : INT := 20;   // back to home, a new layer starts at row 1
    PS_EJECT       : INT := 30;
    PS_LEAVE       : INT := 40;

    // Alarms, the first one is latched
    AL_NONE        : INT := 0;
    AL_ESTOP       : INT := 1;
    AL_LIFT        : INT := 2;
    AL_GANTRY      : INT := 3;
    AL_VACUUM      : INT := 4;    // vacuum not built up or not released in time
    AL_ROW_LOST    : INT := 5;    // vacuum lost while carrying a row
    AL_PALLET      : INT := 6;

    BOXES_PER_ROW  : INT := 5;
    MAX_ROWS       : INT := 4;    // one pneumatic stopper per row
    MAX_LAYERS     : INT := 3;
END_VAR
