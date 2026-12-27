export function setupLiquidFullscreen({stage,canvas,button,documentRef,onChange=()=>{}}){
  const supported=Boolean(
    stage&&canvas&&button&&documentRef?.fullscreenEnabled&&
    typeof stage.requestFullscreen==="function"&&
    typeof documentRef.exitFullscreen==="function"
  );

  if(!supported){
    if(button)button.hidden=true;
    return {supported:false,initialAttempt:Promise.resolve(false),destroy(){}};
  }

  let gestureRetryUsed=false;
  let disposed=false;
  const isActive=()=>documentRef.fullscreenElement===stage;

  function syncControl(){
    const active=isActive();
    button.hidden=false;
    button.textContent=active?"Shrink view":"Full screen";
    button.setAttribute("aria-label",active?"Exit fullscreen mode":"Enter fullscreen mode");
    button.setAttribute("aria-pressed",String(active));
    onChange(active);
  }

  async function enterFullscreen(){
    if(disposed||isActive())return isActive();
    try{
      await stage.requestFullscreen({navigationUI:"hide"});
      return isActive();
    }catch{
      return false;
    }
  }

  async function toggleFullscreen(){
    if(isActive()){
      try{
        await documentRef.exitFullscreen();
        return !isActive();
      }catch{
        return false;
      }
    }
    return enterFullscreen();
  }

  function retryOnFirstCanvasGesture(){
    if(gestureRetryUsed||isActive())return;
    gestureRetryUsed=true;
    void enterFullscreen();
  }

  documentRef.addEventListener("fullscreenchange",syncControl);
  canvas.addEventListener("pointerdown",retryOnFirstCanvasGesture,true);
  button.addEventListener("click",toggleFullscreen);
  syncControl();

  const initialAttempt=enterFullscreen();

  return {
    supported:true,
    initialAttempt,
    enterFullscreen,
    toggleFullscreen,
    destroy(){
      disposed=true;
      documentRef.removeEventListener("fullscreenchange",syncControl);
      canvas.removeEventListener("pointerdown",retryOnFirstCanvasGesture,true);
      button.removeEventListener("click",toggleFullscreen);
    }
  };
}
