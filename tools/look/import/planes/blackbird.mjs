// SR-71. Both nacelles have independent outer elevons. Inner elevons combine
// pitch and flap. The upper fins pivot around their canted roots.
const sides = [1,-1], scale = 1.12, place = (x,y,z) => [-z*scale,(y-.0445)*scale-1.8,x*scale+3.25];
const legs = [[0,5.465,0],[2.067,-4.942,1],[-2.067,-4.942,2]].flatMap(([x,z,i]) => [
  {name:'gear'+i, at:place(z,1.75,-x)},
  {name:'wheel'+i, at:place(z,.33,-x), wheel:['gear'+i,i]},
]);
export default {
  place, finish:'coated', levels:[1,.38,.075],
  hinges:[...legs,...sides.flatMap(s=>[
    {name:'roll'+s, at:place(-10.78,2.09,-4.5), axis:[1,-s*.02,s*.02]},
    {name:'tail'+s, at:place(-11.76,2.19,-1.45)},
    {name:'rudder'+s, at:place(-10.45,3.73,-3.49), axis:[-s*.31,1,0]},
  ])],
  bone(i,x,y,z) {
    const side = x>0?1:-1;
    if (i===4 || i===5) return 'roll'+side;
    if (i===10) return 'tail'+side;
    if (i===7) return 'rudder'+side;
    if (y<-.36 && (z>7.6 || z<-.8 && z>-3.25 && Math.abs(x)<2.85)) {
      const n=z>0?0:x>0?1:2;
      return (i===2 || y< -1.25 && i===6 ? 'wheel':'gear')+n;
    }
  },
  hide:(i,x,y,z)=>z>9.1 && Math.abs(x)<1.95,
  colour(i,x,y,z,bone) {
    if (bone?.startsWith('wheel')) return i===2?'tyre':'steel';
    if (bone?.startsWith('gear')) return 'steel';
    const a=Math.abs(x);
    if (z>11 && y>1.01 && a<.43 && y<1.49 && (z<12.5 || z>13.33 && z<14.73)) return 'glass';
    if (z<-8.75 && a>3.16 && a<5.12 && y<2.24) return z<-9.65?'hot':'dark';
    if (a>3.38 && a<4.94 && z>3.85) return 'stripe';
    if (i===4 || i===5 || i===10 || i===7 || i===9) return 'stripe';
    return 'skin';
  },
  fittings:{
    elevons:true, blob:[16.5,32.7], chase:1.55, wreckFit:[.62,.67,.61,.56,2], eye:[1.36,13.55],
    burners:[4.13,.85,-10.18,.75,4.3], tips:[8.19,.4,-9.36],
    nav:{left:[8.19,.4,-9.36],right:[-8.19,.4,-9.36],tail:[0,.84,-13.405],strobe:[0,1.562,4.2]},
    panels:sides.map(s=>[.95,.71,s*6.6,.47,-7.82,-Math.PI/2]),
  },
};
