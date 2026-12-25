(* Fault injection and external axes for the plant model. *)
VAR_GLOBAL
    xFltLeak     : BOOL;     // suction cups leak
    xFltGantry   : BOOL;     // horizontal axis is stuck
    xFltLift     : BOOL;     // lift is stuck
    xFltPallet   : BOOL;     // pallet conveyor is jammed
    xFltNoBoxes  : BOOL;     // no product
    xFltNoPallet : BOOL;     // pallet magazine is empty

    // TRUE: positions and vacuum come from a pneumatic simulation, not from the model
    xExtAxes     : BOOL;
    rExtX        : REAL := 0.0;
    rExtZ        : REAL := 1.45;
    xExtVacuum   : BOOL;
END_VAR
