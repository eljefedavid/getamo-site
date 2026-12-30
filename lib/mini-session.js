// AMO Mini reference phone/display state machine. No Bluetooth implementation,
// cryptographic pairing, real laser, credential access or network endpoint.
// Native transport MUST authenticate/encrypt peers and create a fresh session.
// The simulator below does not constitute secure pairing.
import { companionFrame } from './companion.js';
const fail = msg => { throw Error(msg); };
const id = v => typeof v === 'string' && /^[A-Za-z0-9_-]{32}$/.test(v);
const validSeq = v => Number.isSafeInteger(v) && v>0;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===keys.split(',').sort().join(',');
const reactions=new Set(['love','ack']);
const duration=15*60*1000;
function channel({sessionId, authenticated, now}) {
  if (!id(sessionId)||typeof authenticated!=='function'||authenticated()!==true) fail('Authenticated paired transport required');
  const deadline=now()+duration; let open=true, seq=0;
  return {
    check(){ if (!open||now()>=deadline||authenticated()!==true){open=false;fail('Mini session closed');} },
    next(){if(seq===Number.MAX_SAFE_INTEGER)fail('Sequence exhausted');return ++seq;},
    accept(n){if(!validSeq(n)||n!==seq+1)fail('Unexpected sequence');seq=n;},
    close(){open=false;}
  };
}
export function createMiniPhone({sessionId,authenticated,now=Date.now,publicOrigin,isPublicCode=()=>false}={}) {
  const out=channel({sessionId,authenticated,now}), incoming=channel({sessionId,authenticated,now});
  return Object.freeze({
    display(input){out.check();const frame=companionFrame(input,{now:now(),publicOrigin,isPublicCode});return Object.freeze({v:1,sessionId,seq:out.next(),frame});},
    receive(input){incoming.check();if(!exact(input,'v,sessionId,seq,event')||input.v!==1||input.sessionId!==sessionId||!reactions.has(input.event))fail('Unexpected reaction');
      incoming.accept(input.seq);return Object.freeze({event:input.event});},
    close(){out.close();incoming.close();}
  });
}
export function createMiniDisplay({sessionId,authenticated,now=Date.now,publicOrigin,isPublicCode=()=>false}={}) {
  const incoming=channel({sessionId,authenticated,now}), outgoing=channel({sessionId,authenticated,now});let frame=null;
  return Object.freeze({
    receive(input){incoming.check();if(!exact(input,'v,sessionId,seq,frame')||input.v!==1||input.sessionId!==sessionId)fail('Unexpected display packet');
      const checked=companionFrame(input.frame,{now:now(),publicOrigin,isPublicCode});incoming.accept(input.seq);frame=checked;return frame;},
    view(){try {incoming.check();}catch{frame=null;return null;}if(frame&&frame.expiresAt<=now())frame=null;return frame;},
    press(event){outgoing.check();if(!reactions.has(event))fail('Unsupported reaction');return Object.freeze({v:1,sessionId,seq:outgoing.next(),event});},
    reset(){frame=null;incoming.close();outgoing.close();}
  });
}
