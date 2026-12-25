// Generate one AR Create idea-board rendering through Codex (ChatGPT sign-in) image generation.
// Usage: node gen.mjs <id> ; ids defined below. Copies the newest generated PNG to OUT.
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync, copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import os from 'node:os';

const HERE = new URL('..', import.meta.url).pathname; // design/2026-12-idea-board/
const OUT = join(os.homedir(), 'Pictures', 'ar-create-idea-board');
const GEN = join(os.homedir(), '.codex', 'generated_images');

const STYLE = `A photorealistic screenshot of a beautiful, calm desktop web app called AR Create, shown flat and full-frame, as if captured from a large high-resolution monitor (no device frame, no desk, no perspective). Warm off-white paper background, generous whitespace, refined serif headings in a Lora-like typeface, small clean sans-serif labels. Deep green accent marks Tea ideas, warm ochre accent marks the Art idea. Cards use real-looking photography: aged pu-erh tea cakes, celadon cups, unglazed clay teapots, cast iron kettles, glowing charcoal embers, amber tea liquor in bowls, a lit awards hall. Show small voice-note waveforms and small counts like "14 photos" and "3 clips". The ideas on the board are exactly: "Macau tea awards", "Storage and palates", "Social or meditative tea", a Water series in four parts "1. Water", "2. Kettle", "3. Cup", "4. Pot", "The beauty of charcoal", "Old versus new tea", and one Art idea "The deer in the wheel". All text must be spelled correctly and legible. Never use em dashes in any text. Top navigation reads: Ideas, Desk, Research, Looks, Library, with Find and Capture at the right.`;

const D = {
  '01': ['01 Tea table', '01-tea-table.jpg', 'Layout: a calm grid of idea cards grouped into two streams, a Tea stream and an Art stream, each with a small heading. Each card has a photo, the title in serif, a one-line spoken quote, and counts.'],
  '02': ['02 Studio wall', '02-studio-wall.jpg', 'Layout: a linen studio wall background with photo prints pinned by small brass pins, handwritten-looking paper labels, and fine red thread linking related ideas (the four Water series prints are threaded together, Old versus new tea threads to Storage and palates).'],
  '03': ['03 Flow lanes', '03-flow-lanes.jpg', 'Layout: four kanban lanes titled Idea, Drafting, Made, Posted. Photo cards sit in the lanes; most are in Idea, Macau tea awards is in Drafting, one Water card is in Made. Each lane shows a count.'],
  '04': ['04 Constellation', '04-constellation.jpg', 'Layout: a dark, deep charcoal constellation map. Each idea is a glowing node with its title in serif; around each node float small circular photo thumbnails and tiny voice-note waveform pills, joined by thin luminous lines. Still the same top navigation in light text.'],
  '05': ['05 Magazine', '05-magazine.jpg', 'Layout: a photo-led magazine spread. One very large hero photograph of the Macau tea awards hall with a big serif headline, then an editorial grid of the other ideas with large photos and short serif deck lines.'],
  '06': ['06 Journey', '06-journey.jpg', 'Layout: one horizontal row per idea. Each row shows a small photo and title at left, then a journey track of five steps: Spoken, Gathered, Drafted, Made, Posted, with filled dots for completed steps and small thumbnails of the transcript, photos and draft at each step.'],
  '07': ['07 Lamplight', '07-lamplight.jpg', 'Layout: a dark, lamplit hero screen. A warm pool of light falls on a large photo of glowing charcoal under a cast iron kettle. Big serif title "The beauty of charcoal" labeled "Make this next", a spoken quote, and a single primary button "Start the article". A quiet row of the other ideas sits low in the shadows.'],
  '08': ['08 One at a time', '08-one-at-a-time.jpg', 'Layout: one idea shown large in a white card: "Macau tea awards" with three real photos, the exact spoken quote "The room went quiet when they poured the winner." with its voice-note time, chips for voice notes, photos and clips, format choices Article, Carousel, Video, Art piece, and buttons Keep it, Not now, Let it go. Below it, a shelf of the rest of the ideas as photo tiles.'],
  '09': ['09 Bento', '09-bento.jpg', 'Layout: a bento dashboard of rounded tiles of different sizes: a large Macau tea awards photo tile, a Water series tile showing four small photos, a voice notes tile with waveforms, a This week tile with counts, a deer in the wheel art tile with ochre accent, a Capture tile with a microphone.'],
  '10': ['10 Card drawer', '10-card-drawer.jpg', 'Layout: a warm wooden card-catalogue drawer seen from above, holding cream index cards with tab dividers labelled Tea and Art. The front card is pulled up showing Macau tea awards with a small paper-clipped photo and a typed quote. Other card tabs show the remaining idea titles.'],
  'p1': ['11 Phone one idea', '08-one-at-a-time.jpg', 'Format: a PORTRAIT phone screen (iPhone sized, about 9:19.5), shown flat with no device frame. The same "one idea at a time" design adapted for phone: large photo of the Macau tea awards at top, title, the quote "The room went quiet when they poured the winner.", chips for counts, buttons Keep it, Not now, Let it go, and a small tab bar at the bottom. Ignore the desktop navigation instruction; use a compact header instead.', 'portrait'],
  'p2': ['12 Phone shelf', '08-one-at-a-time.jpg', 'Format: a PORTRAIT phone screen (iPhone sized), shown flat with no device frame. The phone view of the shelf of ideas: a vertical scroll of large photo cards, one per idea, each with serif title, a tiny waveform and counts, and a large round microphone Capture button floating at the bottom. Ignore the desktop navigation instruction; use a compact header.', 'portrait'],
  'p3': ['13 Phone capture', '08-one-at-a-time.jpg', 'Format: a PORTRAIT phone screen (iPhone sized), shown flat with no device frame. The capture moment: a live voice-note waveform in deep green, the words being transcribed as Adrian speaks ("the kettle sings before the water is ready"), and below it a suggestion "Add to Water series, part 2. Kettle?" with buttons Add and New idea. Ignore the desktop navigation instruction.', 'portrait'],
};

D.h1 = ['14 Canvas with open idea', '04-constellation.jpg', 'Layout: a HYBRID. Warm paper infinite canvas (not dark) filling the screen, like a zoomable second-brain knowledge graph: ideas are photo cards floating in loose clusters (a Tea cluster, a Water series cluster of four linked cards, an Art corner in ochre), joined by thin hand-drawn-looking lines, with small voice-note waveform pills, transcript snippets and video clip thumbnails orbiting the ideas they belong to. A zoom control and minimap sit bottom right. On the right, a docked panel opens the selected idea "Macau tea awards" large: photos, the quote "The room went quiet when they poured the winner.", counts, and format choices Article, Carousel, Video, Art piece.'];
D.h2 = ['15 Canvas zoomed in', '04-constellation.jpg', 'Layout: a HYBRID, zoomed deep into one region of a warm paper infinite canvas. The Water series is shown up close: four large photo cards "1. Water", "2. Kettle", "3. Cup", "4. Pot" linked in a row by a drawn line, each surrounded by its material: transcript excerpts on small paper slips, voice-note waveform pills, photos, a video clip thumbnail with a play icon. Under each card a tiny journey track of five dots: Spoken, Gathered, Drafted, Made, Posted. Faint other idea clusters are visible at the canvas edges, slightly blurred. A breadcrumb at top reads "All ideas / Tea / Water series" and a zoom control sits bottom right.'];
D.h3 = ['16 Canvas with lanes', '03-flow-lanes.jpg', 'Layout: a HYBRID of an infinite canvas and flow lanes. The upper two thirds is a warm paper zoomable canvas where idea photo cards are linked by thin lines into clusters, with voice notes and transcript slips attached. The bottom third is a docked strip of four slim lanes Idea, Drafting, Made, Posted showing the same ideas as small thumbnails, so dragging a card from the canvas into a lane moves it forward. One card is mid-drag with a soft shadow.'];

function newestPng(since) {
  let best = null;
  for (const d of readdirSync(GEN)) {
    const p = join(GEN, d);
    if (!statSync(p).isDirectory()) continue;
    for (const f of readdirSync(p)) {
      if (!f.endsWith('.png')) continue;
      const fp = join(p, f); const m = statSync(fp).mtimeMs;
      if (m > since && (!best || m > best.m)) best = { fp, m };
    }
  }
  return best?.fp;
}

const id = process.argv[2];
const [name, ref, layout, orient] = D[id];
mkdirSync(OUT, { recursive: true });
const size = orient === 'portrait' ? '1024x1536 portrait' : '1536x1024 landscape';
const prompt = `Use your image generation tool to create exactly ONE image, ${size}. The attached image is a rough layout mockup: keep its structure and composition but make it look like a finished, polished, real product with real photographs instead of blurry placeholders.\n\n${STYLE}\n\n${layout}\n\nGenerate the image once, then reply only with the word done. Do not write any files or run commands.`;
const start = Date.now();
const r = spawnSync('codex', ['exec', '--skip-git-repo-check', '-s', 'read-only', prompt, '-i', join(HERE, 'directions', ref)], { encoding: 'utf8', timeout: 600000, stdio: ['ignore', 'pipe', 'pipe'] });
const sid = ((r.stderr || '') + (r.stdout || '')).match(/session id:\s*([0-9a-f-]{36})/i)?.[1];
let png = null;
if (sid && existsSync(join(GEN, sid))) {
  const fs = readdirSync(join(GEN, sid)).filter(f => f.endsWith('.png')).map(f => join(GEN, sid, f));
  png = fs.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}
if (!png && !sid) png = newestPng(start);
if (!png) { console.log(`FAIL ${id}: no image. exit=${r.status}\n${(r.stderr || '').slice(-800)}\n${(r.stdout || '').slice(-400)}`); process.exit(1); }
const dest = join(OUT, `${name}.png`);
copyFileSync(png, dest);
console.log(`OK ${id} -> ${dest} (${Math.round((Date.now() - start) / 1000)}s)`);
