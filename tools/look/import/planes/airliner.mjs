// 747-400. The fin and nacelles use new paint, all applied lettering and logo meshes are omitted.
const place = (x,y,z) => [(x-13.5683)*2.375,(y+.0872)*2.4-3.2,(z+24.1)*2.42];
const sides=[1,-1], fans=[[4.746,1.342,-24.81],[18.52,.977,-21.45],[8.619,.977,-21.45],[22.39,1.342,-24.81]];
const legs = [[13.568,-14.237,0],[15.79,-24.52,1],[11.337,-24.52,2],[14.29,-25.96,1],[12.84,-25.96,2]];
const hinges = [
  ...legs.flatMap(([x,z,index],k)=>[
    {name:'gear'+k,at:place(x,1.48,z)},
    ...[0,1].slice(0,k?2:1).map(j=>({name:'wheel'+k+j,at:place(x,k?.175:.145,z+(k?(j?-.33:.33):0)),wheel:['gear'+k,index]})),
  ]),
  ...fans.map((p,i)=>({name:'fan'+i,at:place(...p),axis:[0,0,1]})),
  {name:'rudder1',at:place(13.568,4,-38),axis:[0,1,-.27],cut:[(x,y)=>y-6.7,(x,y,z)=>-33.5-(y-6.7)*.27-z,x=>.78-Math.abs(x)]},
  ...sides.flatMap(s=>[
    {name:'tail'+s,at:[1.55*s,5,-34.65],axis:[1,s*.1,-s*.23],cut:[x=>s*x-1.55,(x,y,z)=>-34.65-.23*(s*x-1.55)-z,(x,y)=>y-3]},
    ...[[6.6,20.3,'flap',-3.4,-.475],[20.3,30.4,'roll',-10.3,-.57]].map(([a,b,k,z,slope])=>({
      name:k+s,at:[s*a,.48+.099*a,z],axis:[1,s*.099,s*slope],
      cut:[x=>s*x-a,x=>b-s*x,(x,y,t)=>z+slope*(s*x-a)-t,(x,y,t)=>t+19],
    })),
  ]),
];
export default {
  place, hinges, levels:[.9,.24,.039],
  share:i=>i===129?[.78,.18,0]:i===116?[.48,.18,.025]:undefined,
  bone(i,x,y,z) {
    if (i<52 || i>=61&&i<=86 || i>=90&&i<=115) return 'fan'+(i<26?0:i<52?1:i<87?2:3);
    if (i===116 || i===120 || i===123 || i===119 && y<-.93 && Math.abs(x)<6.45) {
      const k=z>10?0:z<-2.4?(x>0?3:4):(x>0?1:2);
      if (i===116 || (i===120||i===119) && y<-2.19) return 'wheel'+k+(k && z<place(0,0,legs[k][1])[2]?1:0);
      return 'gear'+k;
    }
  },
  hide:(i,x,y,z)=>z>19 && Math.abs(x)<4.4,
  colour(i,x,y,z,bone) {
    if (i<116) return bone?'steel':i===52||i===55||i===58||i===87?'hot':'black';
    if (i===116) return 'tyre';
    if (i===118 || i===120 || i===123) return 'steel';
    if (i===122 || i===129) return 'glass';
    if (i===126 || i===127 || i===128 || Math.abs(x)>30.9) return 'stripe';
    if (i===131) return 'grey';
    if (i===119) return 'white';
    return 'skin';
  },
  fittings:{
    blob:[64.45,70.52], chase:1.96, wreckFit:[.47,.52,.50,2.3,-2.3], eye:[5.5,26.25,.57], lamp:.14,
    tips:[32.19,5,-18.15], head:sides.map(s=>[s*6.1,1.4,8.09]),
    nav:{left:[32.19,5,-18.15],right:[-32.19,5,-18.15],tail:[0,5.602,-36.866],strobe:[0,6.96,16]},
    panels:sides.map(s=>[2.12,1.65,s*15.6,2.29,-3.8,-Math.PI/2,-s*.10]),
  },
};
