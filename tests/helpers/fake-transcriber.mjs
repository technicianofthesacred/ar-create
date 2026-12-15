// A stand-in for the transcription interpreter: it answers the readiness question and writes the same files the real one
// writes (progress.json, normalize.json, speech-chunks, transcript.json, transcript.txt) with invented words. The real
// engine is never run. `say(...)` changes what it does from then on:
//   ready       does the readiness question answer yes
//   mode        'done' finishes; 'hold' stops after `chunks` stretches until the mode changes; 'fail' stops there with `error`
//   seconds     the invented length of the recording; chunks: how many of its `of` stretches are finished before stopping
// Also runs on its own for a demo: node tests/helpers/fake-transcriber.mjs <folder> prints the interpreter's path.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const script = control => `#!${process.execPath}
const fs=require('fs'),path=require('path');
const say=()=>JSON.parse(fs.readFileSync(${JSON.stringify(control)},'utf8'));
const args=process.argv.slice(2);
if(args[0]==='-c'){const ok=say().ready;console.log(JSON.stringify({mlx_whisper:ok,torch:ok,pyannote:ok,sherpa_onnx:ok,ffmpeg:ok}));process.exit(0);}
const out=args[args.indexOf('--output')+1],put=(name,value)=>{const f=path.join(out,name);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f+'.tmp',typeof value==='string'?value:JSON.stringify(value));fs.renameSync(f+'.tmp',f);};
const report=(stage,state,extra={})=>put('progress.json',{stage,state,error:null,updated_at:new Date().toISOString(),...extra});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 report('normalize','running');await wait(say().pace||0);
 const total=say().seconds,of=say().of;put('normalize.json',{duration_seconds:total,sample_rate:16000,channels:1});
 for(let i=0;i<of;i++){
  while(i>=say().chunks&&say().mode==='hold'){report('transcribe','running',{completed:i,total:of});await wait(60);}
  if(i>=say().chunks&&say().mode==='fail'){report('transcribe','failed',{error:say().error});process.exit(1);}
  report('transcribe','running',{completed:i,total:of});
  put('speech-chunks/'+String(i).padStart(6,'0')+'.json',{start:total*i/of,end:total*(i+1)/of,result:{}});await wait(say().pace||0);
 }
 const segments=say().segments,result={language:'en',speakers:[...new Set(segments.map(s=>s.speaker).filter(Boolean))].map(id=>({id,name:null})),segments,metadata:{duration_seconds:total,review:{status:'unreviewed'},synthetic:true,warnings:[]}};
 put('transcript.json',result);put('transcript.txt',segments.map(s=>s.text).join('\\n')+'\\n');report('complete','done');
})();
`;
const SEGMENTS = [
  {start: 0, end: 9, speaker: 's1', text: 'The straw goes on twenty days before we pick. Not nineteen.'},
  {start: 9, end: 15, speaker: 's1', text: 'My mother counted on her fingers and so do I.'},
  {start: 15, end: 20, speaker: 's2', text: 'And if the rain comes early?'},
];

export function fakeTranscriber(dir, start = {}) {
  fs.mkdirSync(dir, {recursive: true});
  const control = path.join(dir, 'control.json'), python = path.join(dir, 'python');
  let now = {ready: true, mode: 'done', seconds: 2880, of: 8, chunks: 8, pace: 0, error: 'The speech model stopped.', segments: SEGMENTS, ...start};
  const write = () => { fs.writeFileSync(control + '.tmp', JSON.stringify(now)); fs.renameSync(control + '.tmp', control); };
  write(); fs.writeFileSync(python, script(control), {mode: 0o755});
  return {python, control, say: change => { now = {...now, ...change}; write(); }};
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(fakeTranscriber(path.resolve(process.argv[2]), JSON.parse(process.argv[3] || '{}')).python);
