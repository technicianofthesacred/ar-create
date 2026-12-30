import test from 'node:test';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
const run=code=>execFileSync('python3',['-c',code],{cwd:fileURLToPath(new URL('./runtime',import.meta.url)),env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'},encoding:'utf8'}).trim();
const windows=turns=>JSON.parse(run(`import json
from transcription.speech import speech_windows
print(json.dumps(speech_windows([{'start':a,'end':b,'speaker':'S'} for a,b in ${JSON.stringify(turns)}],120)))`));
test('pauses stay inside one speech window while the whole span fits',()=>{
  assert.deepEqual(windows([[1,2],[6,7],[12,20]]),[[0.7,20.3]]);
});
test('speech windows never exceed thirty seconds, overlap or drop speech',()=>{
  const turns=[[1,4],[10,14],[25,33],[40,41],[42,85],[100,101]],result=windows(turns);
  for(const [a,b] of result)assert.ok(b-a<=30.0001,`${a} to ${b}`);
  for(let i=1;i<result.length;i++)assert.ok(result[i][0]>=result[i-1][1]);
  for(const [a,b] of turns)for(let at=a;at<=b;at+=.5)assert.ok(result.some(w=>w[0]<=at&&at<=w[1]),`speech at ${at} is missing`);
});
test('a quiet window is never read as an unrelated language, and Cantonese uses Chinese',()=>{
  assert.equal(run(`from transcription.adapters import spoken_language
print(spoken_language({'nn':.8,'tr':.1,'en':.06,'zh':.04}), spoken_language({'yue':.5,'zh':.2,'en':.3}))`),'en zh');
});
test('a speech window that comes back empty is read once more, keeping only confident words',()=>{
  assert.equal(run(`import sys,types
calls=[]
def transcribe(audio,**options):
    calls.append(options['hallucination_silence_threshold'])
    return {'language':'en','segments':[] if calls[-1] else [{'start':0,'end':1,'text':'kept','avg_logprob':-.5},{'start':1,'end':2,'text':'noise','avg_logprob':-7}]}
sys.modules['mlx_whisper']=types.SimpleNamespace(transcribe=transcribe)
from transcription.adapters import MLXWhisperAdapter
result=MLXWhisperAdapter('m').transcribe('a.wav',language='en',prompt=None,progress=lambda event:None)
print(calls,[row['text'] for row in result['segments']])`),"[2.0, None] ['kept']");
});
