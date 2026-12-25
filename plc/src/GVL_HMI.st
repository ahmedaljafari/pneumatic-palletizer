(* Recipe and status. *)
VAR_GLOBAL
    iSetRows     : INT := 4;     // rows per layer, 1..MAX_ROWS
    iSetLayers   : INT := 2;     // layers per pallet, 1..MAX_LAYERS
    iSetBatch    : INT := 0;     // pallets per batch, 0 = endless

    iMode        : INT := 0;
    iAlarm       : INT := 0;
    iPalletsDone : INT := 0;
    iRowsPlaced  : INT := 0;
    xBatchDone   : BOOL;
    tStepLimit   : TIME := T#6S; // longest time for one gantry step

    xSimulation  : BOOL := TRUE; // TRUE: PRG_Plant drives the sensors
END_VAR
