// QR Model 2, byte mode, medium error correction. AMO's existing RS encoder
// uses the QR field and generator. Versions 3–6 have one alignment target
// beyond the finders and equal-size blocks. Never truncate a long URL.
import { rsEncode } from './rs.js';

const layouts = [[3, 1, 44, 26], [4, 2, 32, 18], [5, 2, 43, 24], [6, 4, 27, 16]];
const masks = [
  (x,y) => (x+y)%2, (_,y) => y%2, x => x%3, (x,y) => (x+y)%3,
  (x,y) => (Math.floor(y/2)+Math.floor(x/3))%2, (x,y) => x*y%2+x*y%3,
  (x,y) => (x*y%2+x*y%3)%2, (x,y) => ((x+y)%2+x*y%3)%2,
];

function interleave(bytes, count, size, parity) {
  const data = new Uint8Array(count * size);
  let pos = 0;
  const write = (v, bits) => {
    for (let i = bits - 1; i >= 0; --i, ++pos) data[pos >> 3] |= ((v >> i) & 1) << (7 - pos % 8);
  };
  write(4, 4);
  write(bytes.length, 8);
  for (const byte of bytes) write(byte, 8);
  write(0, 4);
  for (let pad = 0; pos < data.length * 8; pad++) write(pad % 2 ? 17 : 236, 8);
  const blocks = Array.from({ length: count }, (_, i) => rsEncode(data.subarray(i*size, (i+1)*size), parity));
  const stream = [];
  for (let i = 0; i < size + parity; i++) for (const b of blocks) stream.push(b[i]);
  return stream;
}

function matrix(n, stream, mask) {
  const rows = Array.from({length:n}, () => Array(n).fill(null));
  const put = (x,y,value) => { if (rows[y] && x >= 0 && x < n) rows[y][x] = Number(value); };
  for (let i=0; i<n; i++) { put(i,6,1-i%2); put(6,i,1-i%2); }
  for (const [x,y] of [[3,3],[3,n-4],[n-4,3],[n-7,n-7]]) {
    const align = x === n-7, radius = align ? 2 : 4;
    for (let i=-radius; i<=radius; i++) for (let j=-radius; j<=radius; j++) {
      const d = Math.max(Math.abs(i), Math.abs(j));
      put(x+i,y+j,align ? d !== 1 : d !== 2 && d !== 4);
    }
  }
  // M format bits have a zero prefix.
  let remainder = mask << 10;
  for (let i=14; i>=10; --i) if (remainder & (1 << i)) remainder ^= 0x537 << (i-10);
  const format = ((mask << 10) | remainder) ^ 0x5412;
  for (let i=0; i<15; ++i) {
    const bit = (format >> i) & 1;
    if (i < 8) put(8, i < 6 ? i : i+1, bit);
    else put(i === 8 ? 7 : 14-i, 8, bit);
    if (i < 8) put(n-1-i,8,bit);
    else put(8,n-15+i,bit);
  }
  put(8,n-8,1);
  let b=0, up=true;
  for (let right=n-1; right>0; right-=2, up=!up) {
    if (right===6) right--;
    for (let k=0; k<n; k++) for (let x=right; x>=right-1; x--) {
      const y=up ? n-1-k : k;
      if (rows[y][x] !== null) continue;
      const bit = ((stream[b >> 3] || 0) >> (7-b%8)) & 1;
      put(x,y,bit ^ Number(masks[mask](x,y)===0));
      b++;
    }
  }
  if (b !== stream.length*8 + 7) throw Error('Invalid QR layout');
  return rows;
}

function score(a) {
  let total=0, dark=0;
  const n=a.length;
  for (let y=0; y<n; y++) {
    for (const line of [a[y],a.map(row=>row[y])]) {
      let run=1;
      for (let i=1; i<n; i++) {
        run = line[i] === line[i-1] ? run+1 : 1;
        if (run >= 5) total += run===5 ? 3 : 1;
      }
      total += 40 * (line.join('').match(/(?=10111010000|00001011101)/g) || []).length;
    }
    for (let x=0; x<n; x++) {
      dark += a[y][x];
      if (x && y && a[y][x] === a[y][x-1] && a[y][x] === a[y-1][x] && a[y][x] === a[y-1][x-1]) total+=3;
    }
  }
  return total + Math.floor(Math.abs(dark*20/(n*n)-10))*10;
}

export function cameraMatrix(url) {
  const bytes = new TextEncoder().encode(url);
  const layout = layouts.find(([,blocks,size]) => bytes.length <= blocks*size-2);
  if (!layout) throw Error('AMO camera links need a shorter public origin');
  const [version,blocks,size,parity] = layout;
  const stream = interleave(bytes,blocks,size,parity);
  let best, min = Infinity;
  for (let m=0; m<8; ++m) {
    const candidate = matrix(17+version*4,stream,m), cost = score(candidate);
    if (cost<min) { min=cost; best=candidate; }
  }
  return best;
}

// White four-module quiet zone on every side, even on a dark card.
export function cameraSvg(url, size=320, x=0, y=0) {
  const modules=cameraMatrix(url), side=modules.length+8;
  let path='';
  for (const [row,line] of modules.entries()) {
    for (let col=0; col<line.length; col++) if (line[col]) path+='M'+(col+4)+' '+(row+4)+'h1v1h-1z';
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Scan with your camera" x="'+Number(x)+'" y="'+Number(y)+'" width="'+Number(size)+'" height="'+Number(size)+'" viewBox="0 0 '+side+' '+side+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path fill="#000" d="'+path+'"/></svg>';
}
