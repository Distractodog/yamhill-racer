// EC 135. In the source the fuselage faces -Z and the skid bottoms are at -830.241.
// Keep the four-bladed main rotor and the twelve blades inside the tail duct.
const place = (x,y,z) => [-x*.169,(y+830.241)*.169-1.6,(-z-8)*.169];
const stripe = (x,y,z) => y+.11*z+.55;
export default {
  place, levels:[.48,.16,.031], skip:i=>i>=10,
  share:i=>i<3?[1,.6,.22]:i===9?[1,.66,.10]:i===5?[1,.28,.048]:[.13,.026,0],
  hinges:[{name:'main',at:place(0,-811.35,-5.294),axis:[0,1,0]},
    {name:'fanTail',at:place(.665,-817.585,29.518)}],
  bone:i=>i===0?'fanTail':i===1?'main':null,
  lines:i=>i===1?[x=>Math.abs(x)-4.65,(x,y,z)=>Math.abs(z+.457)-4.65]:i===9?[(x,y)=>y-1,stripe,(...p)=>stripe(...p)-.14]:i===5?[(x,y,z)=>z+5.78,(x,y,z)=>z+6.1]:null,
  hide:(i,x,y,z)=>i>1 && i!==5,
  colour(i,x,y,z) {
    if (i===0) return 'dark';
    if (i===1) return Math.hypot(x,z+.457)>4.65?'stripe':'dark';
    if (i===2) return 'glass';
    if (i===5) {
      if (y< -1.08) return 'dark';
      if (z< -7.6 || z< -5.78 && z> -6.1) return 'stripe';
      return 'skin';
    }
    if (i===9) {
      if (stripe(x,y,z)>0 && stripe(x,y,z)<.14 || y>1.0) return 'stripe';
      return 'skin';
    }
    return i===6?'grey':'dark';
  },
  fittings:{
    blob:[3.05,10.48],eye:[.24,1.32,-.37],
    nav:{left:[1.41,.304,-4.885],right:[-1.41,.304,-4.885],tail:[0,2.31,-6.54],strobe:[0,1.38,-1.06]},
    panels:[1,-1].map(s=>[.47,.29,s*.801,-.36,-.22,0,s*Math.PI/2]),
  },
};
