(* Link to FluidSIM over OPC. One bit per signal, see PRG_FluidSIM. *)
VAR_GLOBAL
    {attribute 'symbol' := 'readwrite'}
    bFromFluid1 : BYTE;
    {attribute 'symbol' := 'readwrite'}
    bFromFluid2 : BYTE;
    {attribute 'symbol' := 'read'}
    bToFluid1   : BYTE;
    {attribute 'symbol' := 'read'}
    bToFluid2   : BYTE;
END_VAR
