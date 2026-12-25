(* Cyclic task, 20 ms. *)
PROGRAM PLC_PRG
VAR
END_VAR

IF xSimulation THEN
    PRG_Plant();
END_IF
PRG_Palletizer();
END_PROGRAM
