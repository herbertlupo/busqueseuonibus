// Compatibility adapter for the pinned rotation plugin with Leaflet 1.9.4.
// Canvas.onAdd calls Renderer.onAdd without a map argument; Leaflet has already
// installed this._map at that point. The upstream plugin requires the argument.
export function installMapRotationCompatibility(L){
 const proto=L?.Renderer?.prototype;
 if(!proto||!L.Map?.prototype?.setBearing||proto.bsoRotationCompatible)return;
 const onAdd=proto.onAdd;
 proto.onAdd=function(map){return onAdd.call(this,map||this._map);};
 proto.bsoRotationCompatible=true;
 // Reproject markers after a manual or programmatic pan, including after
 // rotated camera motion. Never move the map as a side effect.
 L.Map.addInitHook(function(){
  if(!this.options.rotate)return;
  this.on('moveend rotateend',()=>{
   if(!this.getBearing?.())return;
   this.eachLayer(layer=>{if(layer instanceof L.Marker)layer.update();else if(L.DivOverlay&&layer instanceof L.DivOverlay)layer._updatePosition?.();});
  });
 });

 // Upstream's red tip points south and its visual rotation has the opposite
 // sign from the actual rotated map. Make the red north tip follow the map.
 const control=L.Control?.Rotate?.prototype;
 if(control?._updateDisplay){
  const update=control._updateDisplay;
  control._updateDisplay=function(){
   update.call(this);
   if(this._needle){
    this._needle.style.transform='rotate('+(this._map?.getBearing?.()||0)+'deg)';
    const tips=this._needle.querySelectorAll('path');if(tips.length===2){tips[0].setAttribute('fill','#b95358');tips[1].setAttribute('fill','#ebebeb');}
   }
   if(this._link&&this.options.behavior==='reset'){this._link.title='Orientar para o norte';this._link.setAttribute('aria-label','Orientar para o norte');}
  };
 }

 // The rotation plugin suppresses the original popup auto-pan. Use viewport
 // coordinates so the compact traffic/stop popup also stays inside a rotated map.
 const popup=L.Popup?.prototype,adjust=popup?._adjustPan;
 if(popup)popup._adjustPan=function(){
  const map=this._map;
  if(!map?.options?.rotate)return adjust?.call(this);
  if(!this.options.autoPan||!this._container?.isConnected)return;
  const bounds=map.getContainer().getBoundingClientRect(),box=this._container.getBoundingClientRect();
  if(!bounds.width||!bounds.height||!box.width||!box.height)return;
  const tl=L.point(this.options.autoPanPaddingTopLeft||this.options.autoPanPadding||[5,5]);
  const br=L.point(this.options.autoPanPaddingBottomRight||this.options.autoPanPadding||[5,5]);
  let dx=0,dy=0;
  if(box.right>bounds.right-br.x)dx=box.right-bounds.right+br.x;
  if(box.left-dx<bounds.left+tl.x)dx=box.left-bounds.left-tl.x;
  if(box.bottom>bounds.bottom-br.y)dy=box.bottom-bounds.bottom+br.y;
  if(box.top-dy<bounds.top+tl.y)dy=box.top-bounds.top-tl.y;
  if(Math.abs(dx)>1||Math.abs(dy)>1)map.fire('autopanstart').panBy([dx,dy],{animate:false});
 };
}
