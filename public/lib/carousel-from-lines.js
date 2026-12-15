// A first arrangement of slides from the lines he kept, with no AI in it: which words go on which slide, where his
// photographs sit, and which layout holds them. Every word on a slide is an exact slice of the transcript; nothing is
// shortened, joined or reworded. The server makes the arrangement with this, and the page uses the same rules when he puts
// a photograph on a slide or takes one off, so a slide he changes looks like one he was given.
export const SLIDES=Object.freeze({min:2,max:20});
/** The most that is put on one slide: these layouts draw this much in every look with nothing cut off (measured by
    tests/v3-carousel.browser.mjs), and a plan takes three pieces on a slide. */
export const ROOM=200,PIECES=3;
export const WORDS_ONLY='M12',COVER='H6',INNER=Object.freeze(['F1','canvas-N06-box-top-black','H1']);

/** One sentence in pieces that each fit a slide: cut at its last pause that fits, else between two words. Almost always one. */
export function pieces(text,room=ROOM){
 const out=[];let rest=String(text??'').trim();
 while(rest.length>room){
  const head=rest.slice(0,room+1),pause=Math.max(...[', ','; ',': ',' - ',' – ',' — '].map(p=>{const i=head.lastIndexOf(p);return i<0?-1:i+p.trimEnd().length;})),word=head.lastIndexOf(' ');
  const cut=pause>room*.4?pause:word>0?word:room;
  out.push(rest.slice(0,cut).trim());rest=rest.slice(cut).trim();
 }
 if(rest)out.push(rest);return out;
}
const long=words=>words.map(w=>w.text).join('\n\n').length;
/** A kept line as slides: its sentences in order, as many on a slide as it holds. `words`: [{lineId, text}]. */
export function slidesOf(words){
 const out=[];
 for(const w of words)for(const text of pieces(w.text)){
  const last=out.at(-1),next={lineId:w.lineId,text};
  if(last&&last.length<PIECES&&long([...last,next])<=ROOM)last.push(next);else out.push([next]);
 }
 return out;
}
/** The layout for a slide: words alone, a cover, or the next of the three that hold a photograph, never the one before it. */
export function layoutFor({photo,first=false,before=''}={}){
 if(!photo)return WORDS_ONLY;if(first)return COVER;
 return INNER[(INNER.indexOf(before)+1)%INNER.length];
}
export const frameOf=(words,{photoId=null,first=false,before='',credit=''}={})=>({templateId:layoutFor({photo:!!photoId,first,before}),role:first?'cover':'inner',words,label:'',credit,photos:photoId?[{photoId,x:50,y:50}]:[]});
/** Which slide each photograph starts on: the first on the first, the others spread evenly; more photographs than slides wait. */
export function spread(photos,slides){const n=Math.min(photos,slides);return Array.from({length:n},(_,i)=>Math.floor(i*slides/n));}
/**
 * The first arrangement. `lines`: his kept lines in order, each {id, words:[{lineId, text}], credit}. Answers {frames, left}:
 * `left` names the kept lines that found no room, and is never hidden. null when there are not two slides in them.
 */
export function arrange({lines=[],photoIds=[]}={}){
 const slides=[],left=[];
 for(const l of lines){const mine=slidesOf(l.words);if(!mine.length)continue;if(left.length||slides.length+mine.length>SLIDES.max){left.push(l.id);continue;}for(const words of mine)slides.push({words,credit:l.credit||''});}
 if(slides.length===1&&slides[0].words.length>1){const [only]=slides.splice(0);for(const w of only.words)slides.push({words:[w],credit:only.credit});}
 if(slides.length<SLIDES.min)return null;
 const at=new Map(spread(photoIds.length,slides.length).map((slide,i)=>[slide,photoIds[i]]));let before='';
 return {left,frames:slides.map((s,i)=>{const f=frameOf(s.words,{photoId:at.get(i)||null,first:i===0,before,credit:s.credit});if(f.photos.length&&i)before=f.templateId;return f;})};
}
/** A slide with this photograph on it, or (null) with none. `holds`: how many photographs its layout has room for now. A
    layout with room keeps its place; only a slide that cannot show the photograph, or has lost its only one, changes layout. */
export function withPhoto(frame,photoId,{holds=frame.photos.length,first=false,before=''}={}){
 const photos=[...frame.photos];
 if(!photoId){photos.shift();return photos.length?{...frame,photos}:{...frame,photos,templateId:WORDS_ONLY};}
 const next={photoId,x:50,y:50};
 return holds>0?{...frame,photos:[next,...photos.slice(1)]}:{...frame,photos:[next],templateId:layoutFor({photo:true,first,before})};
}
/** A slide moved to another place. The slide goes as it is; only cover, inner and close belong to the places. */
export function moved(frames,from,to){const roles=frames.map(f=>f.role),list=[...frames],[one]=list.splice(from,1);list.splice(to,0,one);return list.map((f,i)=>({...f,role:roles[i]}));}
