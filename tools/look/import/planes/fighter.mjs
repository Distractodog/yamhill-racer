// Super Hornet. Source +X is forward. The original is shown cleanly gear-up.
// Its wing tips have stores, so leave out the weapons and their markings.
const sides = [1,-1], hinges = sides.flatMap(s => [
  { name:'tail'+s, at:[s*1.2,.09,-6.25], cut:[x=>s*x-1.04, (x,y,z)=>-4.78-z, (x,y)=>.25-y, (x,y)=>y+.14] },
  { name:'rudder'+s, at:[s*1.23,.45,-5.44], axis:[s*.31,1,-.33],
    cut:[x=>s*x-.89, (x,y)=>y-.44, (x,y,z)=>-5.44-.33*(y-.45)-z] },
  ...[[1.65,3.83,'flap',-3.36],[3.83,6.25,'roll',-3.55]].map(([a,b,k,d]) => ({
    name:k+s, at:[s*a,.23-.055*a,d], axis:[1,-s*.055,s*.05],
    cut:[x=>s*x-a, x=>b-s*x, (x,y,z)=>z+4.43, (x,y,z)=>d+.05*(s*x-a)-z, (x,y)=>y+.055*s*x-.035],
  })),
]);
export default {
  place:(x,y,z)=>[-z,y-.30,x+1.8], finish:'coated', levels:[1,.37,.07], hinges,
  skip:i=>[10,16,20,21,22,23,24,25,26,27].includes(i),
  hide:(i,x,y,z)=>z>1.25 && Math.abs(x)<1.25,
  colour(i,x,y,z,bone) {
    if (Math.abs(x)>6.37 || Math.abs(x)>2.8 && (y<-.16 || i===0)) return null;
    if (i===29 || i===28) return 'glass';
    if (i===17) return 'hot';
    if ([18,19,14,15].includes(i)) return 'black';
    if ([2,3,5,8,9,30].includes(i)) return 'dark';
    if (i===12) return 'steel';
    if (i===6) return 'grey';
    if (z>7.2 || y>2.40 || bone?.startsWith('roll')) return 'stripe';
    return 'skin';
  },
  fittings:{
    blob:[13.6,18.1], chase:1.28, wreckFit:[.73,.78,.70,0,0], eye:[1.14,4.33], gear:[[0,4.9],[1.54,-1.33],[-1.54,-1.33]],
    burners:[.48,.03,-8.04,.38,3.2], tips:[6.35,.036,-3.55],
    nav:{left:[6.35,.036,-3.55],right:[-6.35,.036,-3.55],tail:[0,.16,-7.76],strobe:[0,1.055,.48]},
    guns:[[.23,.14,8.6]], missiles:[[3,.05,-1.8]],
    panels:sides.map(s=>[1,.81,s*3.5,.213,-2.41,-Math.PI/2,s*.055]),
  },
};
