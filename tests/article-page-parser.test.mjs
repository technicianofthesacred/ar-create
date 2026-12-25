import test from 'node:test';
import assert from 'node:assert/strict';
import {parseReadableArticle} from '../runtime/services/local-article.mjs';

// parse5 before 8.1.1 threw on two low surrogates in a row (GHSA-wp8c-jm64-5g84).
// jsdom 25 asks for parse5 7, so an override in runtime/package.json holds the repaired one.
test('a web page with a broken character is still read as an article',async()=>{
 const words='Invented words about carrying tea over a hill, long enough to be read as an article.';
 const page=await parseReadableArticle(String.fromCharCode(0xDC00,0xDC00)+'<article><h1>Invented</h1>'+('<p>'+words+'</p>').repeat(5)+'</article>','https://example.com/invented');
 assert.ok(page.textContent.includes(words));
});
