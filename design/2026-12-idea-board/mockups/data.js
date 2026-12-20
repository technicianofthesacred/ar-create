window.IDEAS=[
 {t:'Macau tea awards',a:'My night at the first awards',s:'tea',img:'hall',st:'Idea',wait:true,next:true,rec:2,ph:14,vid:3,q:'The room went quiet when they poured the winner.',when:'Said 19 Dec'},
 {t:'Storage and palates',a:'How storage and taste meet',s:'tea',img:'mist',st:'Idea',wait:true,rec:1,ph:3,vid:0,q:'Dry storage and wet storage are two different teas.',when:'Said 19 Dec'},
 {t:'Social or meditative tea',a:'Gongfu versus bowl tea',s:'tea',img:'social',st:'Drafting',rec:3,ph:8,vid:1,q:'One is a conversation, the other is a silence.',when:'Said 12 Dec'},
 {t:'Water',a:'What the water carries',s:'tea',img:'water',st:'Idea',series:'Water',part:1,rec:1,ph:6,vid:2,q:'Before the leaf, there is the water.',when:'Said 19 Dec'},
 {t:'Kettle',a:'Iron, clay and glass',s:'tea',img:'ember',st:'Idea',series:'Water',part:2,rec:0,ph:4,vid:0,q:'The kettle decides how the water arrives.',when:'Said 19 Dec'},
 {t:'Cup',a:'The cup changes the tea',s:'tea',img:'cup',st:'Idea',series:'Water',part:3,rec:0,ph:5,vid:1,q:'Thin porcelain and thick clay pour the same tea twice.',when:'Said 19 Dec'},
 {t:'Pot',a:'Why clay remembers',s:'tea',img:'liquor',st:'Idea',series:'Water',part:4,rec:0,ph:2,vid:0,q:'A pot that has made ten thousand cups.',when:'Said 19 Dec'},
 {t:'The beauty of charcoal',a:'Heat as ritual',s:'tea',img:'ember',st:'Made',rec:2,ph:11,vid:4,q:'You cannot rush a fire.',when:'Said 2 Dec'},
 {t:'Old versus new tea',a:'Age is not a promise',s:'tea',img:'cake',st:'Posted',rec:4,ph:9,vid:0,q:'Old is a direction, not a destination.',when:'Said 28 Nov'},
 {t:'The deer in the wheel',a:'The story behind the piece',s:'art',img:'deer',st:'Idea',wait:true,rec:1,ph:7,vid:1,q:'The deer kept turning up in every drawing.',when:'Said 19 Dec'},
];
window.img=n=>`url(img/${n}.jpg)`;
document.addEventListener('DOMContentLoaded',()=>{const m=document.createElement('div');m.className='mock';m.textContent='Mockup · invented lines and stand-in pictures';document.body.append(m);});
window.band=(dark)=>`<header class="band"${dark?' style="background:#17150f;border-color:#2a2720;color:#e7e1d3"':''}><i class="logo"${dark?' style="background:#e7e1d3"':''}></i><a class="on"${dark?' style="color:#e7e1d3"':''}>Ideas</a><a>Desk</a><a>Research</a><a>Looks</a><a>Library</a><span class="grow"></span><a>Find</a><a>Capture</a></header>`;
window.$=s=>document.querySelector(s);
window.tea=IDEAS.filter(i=>i.s==='tea');window.art=IDEAS.filter(i=>i.s==='art');
window.links=i=>`${i.rec?`<span>${i.rec} voice note${i.rec>1?'s':''}</span>`:''}${i.ph?`<span>${i.ph} photos</span>`:''}${i.vid?`<span>${i.vid} clip${i.vid>1?'s':''}</span>`:''}`;
