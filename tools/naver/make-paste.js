#!/usr/bin/env node
// 네이버 요약판 "붙여넣기 화면" 만들기
// 사용: node tools/naver/make-paste.js {요약판.txt} {카드 PNG 폴더} [출력.html]
// 요약판 txt(naver-summary 스킬 형식)와 card-1.png… 를 읽어, 버튼으로
// 제목·본문(서식 포함)·태그를 복사하고 카드를 한 번에(zip) 받는 HTML 한 장을 만든다.
// 외부 라이브러리 없이 동작하고, 만든 HTML은 인터넷 없이 PC 브라우저에서 연다.
'use strict';
const fs = require('fs');
const path = require('path');

const [, , txtPath, cardDir, outArg] = process.argv;
if (!txtPath || !cardDir) {
  console.error('사용: node tools/naver/make-paste.js {요약판.txt} {카드 폴더} [출력.html]');
  process.exit(1);
}
const outPath = outArg || path.join(cardDir, '붙여넣기.html');
const raw = fs.readFileSync(txtPath, 'utf8').replace(/\r/g, '');

// ---------- txt 나누기 ----------
const bodyMark = raw.search(/■ 본문[^\n]*\n/);
if (bodyMark < 0) { console.error('"■ 본문" 줄을 찾지 못했습니다.'); process.exit(1); }
const head = raw.slice(0, bodyMark);
let body = raw.slice(bodyMark).split('\n').slice(1).join('\n');
body = body.replace(/^=+\n/, '').trim();

function section(name) {
  const m = head.match(new RegExp('■ ' + name + '[^\\n]*\\n([\\s\\S]*?)(?=\\n■ |\\n=+|$)'));
  return m ? m[1].trim() : '';
}
const titles = section('제목 후보').split('\n')
  .map(l => l.match(/^([A-Z])\.\s*(.+)$/)).filter(Boolean)
  .map(m => ({ key: m[1], text: m[2].replace(/\s*\(추천\)\s*$/, '').trim(), rec: /\(추천\)\s*$/.test(m[2]) }));
const tagLine = (head.match(/■ 태그:\s*(.+)/) || [])[1] || '';
const tags = tagLine.split(/[,，]/).map(s => s.trim().replace(/^#/, '')).filter(Boolean);
const category = ((head.match(/■ 카테고리:\s*(.+)/) || [])[1] || '').trim();
const notes = head.split('\n').filter(l => /^※/.test(l)).map(l => l.replace(/^※\s*/, ''));

// ---------- 본문 → 네이버 편집기용 HTML ----------
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const linkify = s => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
const blocks = body.split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
const cardCount = (body.match(/\[카드 \d+ 넣기\]/g) || []).length;
const htmlParts = [];
for (const b of blocks) {
  const lines = b.split('\n');
  const card = b.match(/^\[카드 (\d+) 넣기\]$/);
  if (card) {
    htmlParts.push(`<p class="slot" data-slot="${card[1]}" style="text-align:center;color:#d9480f;font-weight:bold;">📷 [카드 ${card[1]} 넣기]</p>`);
  } else if (lines.every(l => /^·\s?/.test(l))) {
    htmlParts.push('<ul>' + lines.map(l => `<li>${linkify(l.replace(/^·\s?/, ''))}</li>`).join('') + '</ul>');
  } else if (lines.length === 1 && lines[0].length <= 45 && !/[.!?:]$/.test(lines[0]) && !/^[※▶]/.test(lines[0]) && !/https?:/.test(lines[0])) {
    // 소제목: 마침표 없이 끝나는 짧은 한 줄 (예: "1. ...", "부부가 함께 확인할 것")
    htmlParts.push(`<p><b style="font-size:1.15em;">${esc(lines[0])}</b></p>`);
  } else if (/^▶/.test(lines[0])) {
    htmlParts.push(`<p><b>${linkify(lines[0])}</b>` + (lines.length > 1 ? '<br>' + lines.slice(1).map(linkify).join('<br>') : '') + '</p>');
  } else if (/^※/.test(lines[0])) {
    htmlParts.push(`<p style="color:#868e96;font-size:0.9em;">${lines.map(linkify).join('<br>')}</p>`);
  } else {
    htmlParts.push('<p>' + lines.map(linkify).join('<br>') + '</p>');
  }
}
const bodyHtml = htmlParts.join('\n');

// ---------- 카드 PNG + zip(무압축) ----------
const cards = fs.readdirSync(cardDir).filter(f => /^card-\d+\.png$/.test(f))
  .sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));
if (!cards.length) { console.error('카드 폴더에 card-1.png… 가 없습니다.'); process.exit(1); }

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0;
});
const crc32 = buf => { let c = 0xFFFFFFFF; for (const x of buf) c = crcTable[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function makeZip(files) {
  const locals = [], centrals = []; let offset = 0;
  for (const { name, data } of files) {
    const n = Buffer.from(name, 'utf8'), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data); centrals.push(ch, n); offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
const slug = path.basename(txtPath).replace(/\.txt$/, '');
const cardFiles = cards.map(f => ({ name: `${slug}-${f}`, data: fs.readFileSync(path.join(cardDir, f)) }));
const zipB64 = makeZip(cardFiles).toString('base64');
const cardImgs = cardFiles.map((c, i) =>
  `<figure><img src="data:image/png;base64,${c.data.toString('base64')}" alt="카드 ${i + 1}"><figcaption>카드 ${i + 1} <a class="one" download="${esc(c.name)}" href="#">받기</a></figcaption></figure>`).join('');

// ---------- 화면 ----------
const titleRows = titles.map(t => `<div class="row"><span class="txt${t.rec ? ' rec' : ''}">${esc(t.text)}${t.rec ? ' <em>추천</em>' : ''}</span><button data-copy="${esc(t.text)}">복사</button></div>`).join('');
const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>네이버 붙여넣기 · ${esc(slug)}</title>
<style>
:root{--bg:#f4f6fb;--card:#fff;--line:#e3e8f0;--text:#1e293b;--muted:#64748b;--accent:#03c75a;--warn:#d9480f}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 -apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif}
main{max-width:860px;margin:0 auto;padding:20px 16px 80px}
h1{font-size:1.4rem;margin:8px 0 4px}.sub{color:var(--muted);margin:0 0 18px}
section{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin:0 0 16px}
h2{font-size:1.05rem;margin:0 0 10px}h2 .n{display:inline-block;background:var(--accent);color:#fff;border-radius:999px;width:24px;height:24px;text-align:center;line-height:24px;font-size:.85rem;margin-right:6px}
.row{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 0;border-top:1px solid var(--line)}.row:first-of-type{border-top:0}
.txt.rec{font-weight:700}em{font-style:normal;background:#fff3bf;color:#8a5a00;border-radius:6px;padding:0 6px;font-size:.8rem;margin-left:4px}
button,.btn{flex:none;border:0;border-radius:10px;background:var(--accent);color:#fff;font-weight:700;font-size:.95rem;padding:10px 16px;min-height:44px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
button.done{background:#1971c2}.big{font-size:1.05rem;padding:12px 22px}
#body{border:2px dashed var(--line);border-radius:10px;padding:14px;margin-top:12px;max-height:420px;overflow:auto;background:#fff}
#body .slot{background:#fff4e6;border-radius:8px;padding:6px}
.tags{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.tags button{background:#e6fcf5;color:#087f5b;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:12px}
figure{margin:0}figure img{width:100%;border-radius:8px;border:1px solid var(--line)}figcaption{font-size:.85rem;color:var(--muted);display:flex;justify-content:space-between}
ol.steps{margin:6px 0 0;padding-left:1.3rem}ol.steps li{margin:4px 0}.note{color:var(--muted);font-size:.9rem;margin:8px 0 0}
#toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#212529;color:#fff;padding:10px 18px;border-radius:999px;opacity:0;transition:opacity .2s}
#toast.on{opacity:1}
</style></head><body><main>
<h1>네이버 블로그 붙여넣기</h1>
<p class="sub">${esc(slug)} · 카드 ${cards.length}장${category ? ' · 카테고리 "' + esc(category) + '"' : ''}</p>

<section><h2><span class="n">1</span>카드 이미지 먼저 받기</h2>
<a class="btn big" download="${esc(slug)}-카드.zip" href="data:application/zip;base64,${zipB64}">카드 ${cards.length}장 한 번에 받기 (zip)</a>
<p class="note">받은 zip을 풀어 두면 네이버 편집기의 사진 버튼에서 한 번에 고를 수 있어요. 낱장은 아래에서 받을 수 있어요.</p>
<div class="grid">${cardImgs}</div></section>

<section><h2><span class="n">2</span>제목 복사</h2>${titleRows || '<p class="note">제목 후보가 없습니다.</p>'}</section>

<section><h2><span class="n">3</span>본문 복사 (서식 그대로)</h2>
<button id="copyBody" class="big">본문 전체 복사</button>
<p class="note">네이버 편집기 본문 칸을 누르고 붙여 넣으세요(Ctrl+V). 주황색 <b style="color:var(--warn)">📷 [카드 N 넣기]</b> 줄 자리에 그 번호 카드를 넣고, 표시 줄은 지우세요.${cardCount !== cards.length ? ` <b style="color:var(--warn)">본문의 카드 자리(${cardCount}곳)와 카드 수(${cards.length}장)가 다릅니다.</b>` : ''}</p>
<div id="body">${bodyHtml}</div></section>

<section><h2><span class="n">4</span>태그</h2>
<button id="copyTags">태그 전체 복사</button>
<div class="tags">${tags.map(t => `<button data-copy="${esc(t)}">#${esc(t)}</button>`).join('')}</div>
<p class="note">네이버 태그 칸에는 하나씩 붙여 넣고 Enter를 누르는 방식이 가장 확실해요.</p></section>

<section><h2><span class="n">5</span>올리기 전 확인</h2><ol class="steps">
<li>카테고리 "${esc(category || '생활 금융 요약')}"를 골랐나요?</li>
<li>📷 표시 줄을 모두 카드로 바꾸고 지웠나요?</li>
<li>[○편 요약판 링크] 자리에 블로그 주소를 넣었나요?</li>
<li>휴대폰 미리보기로 카드 순서와 목록이 맞는지 봤나요?</li></ol>
${notes.length ? '<p class="note">' + notes.map(esc).join('<br>') + '</p>' : ''}</section>
</main><div id="toast"></div>
<script>
function toast(m){var t=document.getElementById('toast');t.textContent=m;t.classList.add('on');clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove('on')},1600)}
function copyText(s,btn){var done=function(){toast('복사했어요');if(btn){btn.classList.add('done')}};
 if(navigator.clipboard&&window.isSecureContext){navigator.clipboard.writeText(s).then(done,function(){fallback(s);done()})}else{fallback(s);done()}}
function fallback(s){var ta=document.createElement('textarea');ta.value=s;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();try{document.execCommand('copy')}catch(e){}document.body.removeChild(ta)}
document.querySelectorAll('figure').forEach(function(f){f.querySelector('a.one').href=f.querySelector('img').src});
document.querySelectorAll('[data-copy]').forEach(function(b){b.addEventListener('click',function(){copyText(b.getAttribute('data-copy'),b)})});
document.getElementById('copyTags').addEventListener('click',function(e){copyText(${JSON.stringify(tags.map(t => '#' + t).join(' '))},e.currentTarget)});
document.getElementById('copyBody').addEventListener('click',function(e){
 var el=document.getElementById('body'),btn=e.currentTarget,ok=false;
 try{var r=document.createRange();r.selectNodeContents(el);var s=window.getSelection();s.removeAllRanges();s.addRange(r);ok=document.execCommand('copy');s.removeAllRanges()}catch(err){}
 if(!ok&&window.ClipboardItem&&navigator.clipboard){navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([el.innerHTML],{type:'text/html'}),'text/plain':new Blob([el.innerText],{type:'text/plain'})})]).then(function(){toast('복사했어요');btn.classList.add('done')},function(){toast('복사가 막혔어요. 본문을 직접 드래그해 복사하세요')})}
 else if(ok){toast('본문을 복사했어요');btn.classList.add('done')}else{toast('복사가 막혔어요. 본문을 직접 드래그해 복사하세요')}
});
</script></body></html>`;
fs.writeFileSync(outPath, html);
console.log(`붙여넣기 화면 → ${outPath} (${(html.length / 1024 / 1024).toFixed(1)}MB, 카드 ${cards.length}장, 본문 카드 자리 ${cardCount}곳, 제목 ${titles.length}개, 태그 ${tags.length}개)`);
