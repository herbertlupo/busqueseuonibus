// Lock settings while installing; restore each control's original disabled state.
export function lockSettings(dialog){
 const controls=[...dialog.querySelectorAll('button,input,select,textarea')];
 const previous=controls.map(control=>[control,control.disabled]);
 for(const control of controls)control.disabled=true;
 return ()=>{for(const [control,disabled] of previous)control.disabled=disabled;};
}
