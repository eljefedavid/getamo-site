// AMO Mini protocol boundary: the phone owns identity/authorization. The module only renders
// short-lived display data or generic reactions. No keys, credentials or identity records.
const bad=message=>{throw Object.assign(Error(message),{status:400});};
const emotions=new Set(['love','joy','calm','focus','energy','gratitude','comfort']);
const views=new Set(['heart','vibe','message','public-code']);
const fieldSet=new Set(['v','kind','expiresAt','vibe','message','code']);
export function companionFrame(input,{now=Date.now(),publicOrigin,isPublicCode=()=>false}={}){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!fieldSet.has(k))||input.v!==1||!views.has(input.kind))bad('Invalid frame');
  if(!Number.isSafeInteger(input.expiresAt)||input.expiresAt<=now||input.expiresAt>now+120000)bad('Invalid expiry');
  const result={v:1,kind:input.kind,expiresAt:input.expiresAt};
  const fields=Object.keys(input).sort().join(',');
  const extras={heart:'',vibe:'vibe',message:'message','public-code':'code'}[input.kind];
  if(fields!==['v','kind','expiresAt',...(extras?[extras]:[])].sort().join(','))bad('Unexpected frame data');
  if(input.kind==='vibe'){if(!emotions.has(input.vibe))bad('Unsupported vibe');result.vibe=input.vibe;}
  if(input.kind==='message'){if(typeof input.message!=='string'||!input.message||[...input.message].length>48||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(input.message))bad('Invalid message');result.message=input.message;}
  if(input.kind==='public-code'){
    // A trusted phone integration must independently confirm the mark is public and non-sensitive;
    // URL shape alone does not establish that. Do not expose this as a public relay endpoint.
    if(typeof input.code!=='string'||input.code.length>200||!publicOrigin)bad('Invalid public code');
    let u,origin;try{u=new URL(input.code);origin=new URL(publicOrigin);}catch{bad('Invalid code URL');}
    if(origin.protocol!=='https:'||origin.href!==origin.origin+'/'||u.origin!==origin.origin||u.username||u.password||u.pathname!=='/amo'||u.search||!/^#a=[A-Za-z0-9_-]{24}(?:[A-Za-z0-9_-]{8})?$/.test(u.hash))bad('Invalid public code');
    if(isPublicCode(u.href)!==true)bad('Public mark authorization required');
    result.code=u.href;
  }
  return Object.freeze(result);
}
