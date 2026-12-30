// Shared 240x240 LCD reference layout. The native display driver draws this model.
// It does not contain a laser, scanner, Bluetooth stack, font driver or power control.
import { cameraMatrix } from './camera.js';
import { companionFrame } from './companion.js';
const palette=Object.freeze({love:'#ff4387',joy:'#ffce42',calm:'#5ee1de',focus:'#a78bfa',energy:'#a4f442',gratitude:'#ff9b58',comfort:'#f7a6ce'});
const blank=()=>Object.freeze({width:240,height:240,kind:'blank',background:'#000000'});
export function miniScreen(frame,options={}){
  if(!frame)return blank();
  let f;try{f=companionFrame(frame,options);}catch{return blank();}
  const base={width:240,height:240,background:'#10101a',kind:f.kind,expiresAt:f.expiresAt};
  if(f.kind==='heart')return Object.freeze({...base,icon:'heart',color:palette.love,label:'LOVE'});
  if(f.kind==='vibe')return Object.freeze({...base,icon:'heart',color:palette[f.vibe],label:f.vibe.toUpperCase()});
  if(f.kind==='message') {
    // Keep message text separate from markup; real font fit/graphemes are a driver test.
    return Object.freeze({...base,color:'#ffffff',label:'MESSAGE',text:f.message});
  }
  try {
    const matrix=cameraMatrix(f.code),modules=matrix.length,scale=Math.floor(208/(modules+8)),size=(modules+8)*scale;
    if(scale<4)return blank();
    const x=Math.floor((240-size)/2),y=8;
    return Object.freeze({...base,label:'SCAN AMO',qr:Object.freeze({x,y,size,scale,quiet:4,matrix:Object.freeze(matrix.map(row=>Object.freeze(row))),ink:'#000000',paper:'#ffffff'})});
  } catch {return blank();}
}
