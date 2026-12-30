// Extra 330SC. The source is banked and pulling up. The first row is the
// main wheel axle, the third the prop shaft. Set both tyres and the tail
// wheel on the same plane at the game's parked pitch (0.19 radians).
const local = (a,b,c) => [a*.692,(b+.274)*.743-1.45,c*.71+.90];
const place = (x,y,z) => local(
  .93748912*x+.31325970*y-.15159986*z-.46895014,
  -.34653021*x+.88045714*y-.3235924*z+1.0871998,
  .03210872*x+.35589828*y+.93397293*z-2.59580459);
const hinges = [
  {name:'prop',at:local(0,1.584,1.945),axis:[0,0,1]},
  {name:'rudder1',at:local(0,1.79,-6.25),axis:[0,1,-.19]},
  {name:'tail1',at:local(0,1.967,-5.86)},
  ...[1,-1].map(s=>({name:'roll'+s,at:local(s*1.45,1.35,-1.47),axis:[1,0,.165*s]})),
  ...[[0,1.076,-6.924],[1.215,0,0],[-1.215,0,0]].map((p,i)=>({name:'wheel'+i,at:local(...p),wheel:[null,i]})),
];
export default {
  place, hinges, levels:[.108,.035,.006],
  share:i=>i===1?[.19,.056,.009]:i===9||i===10||i===15?[.035,.013,.003]:undefined,
  lines:i=>[4,5,32,34].includes(i)?[x=>Math.abs(x)-3.35]:null,
  bone(i,x) {
    if (i>=25 && i<=28) return 'prop';
    if (i===9 || i===10) return x>0?'wheel1':'wheel2';
    if (i===14 || i===15) return 'wheel0';
    if (i===36) return 'rudder1';
    if (i>=29 && i<=31) return 'tail1';
    if (i>=32 && i<=35) return i<34?'roll1':'roll-1';
  },
  hide:(i,x,y,z)=>i===1 || i===0 || i===2 || i>=12 && i<=24,
  colour(i,x,y,z) {
    if (i===9 || i===14) return 'tyre';
    if ([6,10,13,15].includes(i)) return 'steel';
    if ([12,17,19,20,21].includes(i)) return 'dark';
    if (i===16) return 'suit';
    if (i===24) return 'glass';
    if (i>=26 && i<=28) return Math.hypot(x,y+.07)>.91?'stripe':'dark';
    if (Math.abs(x)>3.35 || [3,7,18,22,23,25,31,33,35,36].includes(i)) return 'stripe';
    return 'skin';
  },
  surfaces:{suit:['fixed','satin','#81533a']},
  fittings:{
    blob:[7.56,7.1],eye:[.49,-.89],propScale:1.02,shorten:.665,flaperons:true,
    tips:[3.76,-.2,.37],
    nav:{left:[3.76,-.2,.37],right:[-3.76,-.2,.37],tail:[-.095,.259,-4.245],strobe:[0,1.29,-3.88]},
    panels:[1,-1].map(s=>[.64,.43,s*2.46,-.135,.57,-Math.PI/2]),
  },
};
