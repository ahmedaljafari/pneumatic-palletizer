(* Collects a row of five boxes against the end stop of the infeed belt. *)
FUNCTION_BLOCK FB_Infeed
VAR_INPUT
    xEnable   : BOOL;
    xRowTaken : BOOL;
END_VAR
VAR_OUTPUT
    xBelt     : BOOL;
    xClamp    : BOOL;
    xRowReady : BOOL;
END_VAR
VAR
    tonSettled : TON;
END_VAR

// A moving box covers B_RowRear for 0.6 s, a resting one for longer
tonSettled(IN := xEnable AND B_RowFront AND B_RowRear AND NOT xRowReady, PT := T#800MS);
IF tonSettled.Q THEN
    xRowReady := TRUE;
END_IF
IF xRowTaken THEN
    xRowReady := FALSE;
END_IF

xClamp := xRowReady;
xBelt  := xEnable AND NOT xRowReady;
END_FUNCTION_BLOCK
