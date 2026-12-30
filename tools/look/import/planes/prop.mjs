// 172 high-wing trainer. Leave out the interior controls and switches: the
// game's instrument panel, working yoke and pilot are fitted from the seat.
const place = (x,y,z) => [x*.875,(y+.0066)*.915-1.35,z*.88+.66];
const line = (x,y,z)=>y+.043*z+.125;
const hinges = [
  {name:'prop', at:place(0,1.539,2.455),axis:[0,0,1]},
  {name:'rudder1',at:place(0,1.41,-5.65),axis:[0,1,-.3],cut:[(x,y,z)=>-4.30-.3*(y+.06)-z,x=>.07-Math.abs(x)]},
  ...[1,-1].flatMap(s=>[
    {name:'tail'+s,at:place(s*.1,1.17,-5.29),axis:[1,0,s*.094]},
    {name:'flap'+s,at:place(s*.7,2.048,-.71)},
    {name:'roll'+s,at:place(s*2.94,2.055,-.705),axis:[1,s*.045,s*.047]},
  ]),
  ...[[0,.197,1.649],[1.444,.230,-.215],[-1.444,.230,-.215]].map((p,i)=>({name:'wheel'+i,at:place(...p),wheel:[null,i]})),
];
export default {
  place, hinges, levels:[1,.55,.17], separate:[45,46,47], road:-1.35,
  skip:i=>i<23 && ![3,7].includes(i),
  share:i=>i<23?[.091,.029,0]:undefined,
  lines:i=>[23,42].includes(i)?[line,(...p)=>line(...p)-.118]:[26,28].includes(i)?[x=>Math.abs(x)-5.16]:null,
  bone(i,x) {
    if (i===25) return 'prop';
    if (i>=36 && i<=41) return (i<=37?'tail':i<=39?'roll':'flap')+(x>0?1:-1);
  },
  hide:(i,x,y,z)=>i<25 || i===30 || i===48,
  colour(i,x,y,z,bone) {
    if (bone?.startsWith('wheel')) return 'tyre';
    if (i<23) return 'dark';
    if (i===24) return 'glass';
    if (i===25) return Math.abs(y-.064)>.89?'white':'dark';
    if (i===32 || i===48 || Math.abs(x)>5.16) return 'stripe';
    if (i===33) return 'red';
    if (i===43 || i===44) return 'steel';
    if ((i===23 || i===42) && line(x,y,z)>0 && line(x,y,z)<.118) return 'stripe';
    return 'skin';
  },
  fittings:{
    blob:[11.03,8.32],eye:[.45,.75,.24],propScale:1.08,shorten:.34,
    tips:[5.48,.72,.81],
    nav:{left:[5.48,.72,.81],right:[-5.48,.72,.81],tail:[0,1.17,-5.15],strobe:[0,1.36,-4.59]},
    panels:[1,-1].map(s=>[.83,.54,s*3.8,.805,.61,-Math.PI/2]),
  },
};
