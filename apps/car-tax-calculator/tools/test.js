/* 자동차세 연납 계산기 — spec 8장 테스트 1~17 + FAQ·JSON-LD 일치 검사
 * 실행: node apps/car-tax-calculator/tools/test.js
 */
var path = require('path');
var fs = require('fs');
var ct = require(path.join(__dirname, '..', 'app.js'));

var fails = 0;
var passes = 0;

function eq(name, got, want) {
  if (got === want) { passes++; return; }
  fails++;
  console.log('FAIL ' + name + ': got ' + got + ', want ' + want);
}

function ok(name, cond) {
  if (cond) { passes++; return; }
  fails++;
  console.log('FAIL ' + name);
}

function run(name, input, want) {
  var r = ct.calculate(input);
  if (r.error) { fails++; console.log('FAIL ' + name + ': ' + r.error); return r; }
  Object.keys(want).forEach(function (k) {
    var got = k.indexOf('.') > 0 ? r[k.split('.')[0]][k.split('.')[1]] : r[k];
    eq(name + ' ' + k, got, want[k]);
  });
  return r;
}

function periodOf(r, key) {
  return r.periods.filter(function (x) { return x.key === key; })[0];
}

// 1~9: 블로그 글 숫자
run('#1 1598cc 2026 1월', { cc: 1598, firstYear: 2026, period: 'jan' },
  { carTax: 223720, deduction: 10235, annualTotal: 290836, discount: 13306, pay: 277530 });
run('#2 1999cc 2026 1월', { cc: 1999, firstYear: 2026, period: 'jan' },
  { carTax: 399800, deduction: 18292, annualTotal: 519740, discount: 23780, pay: 495960 });
run('#3 2497cc 2026 1월', { cc: 2497, firstYear: 2026, period: 'jan' },
  { carTax: 499400, deduction: 22849, annualTotal: 649220, discount: 29704, pay: 619516 });
run('#4 전기차 1월', { isEv: true, firstYear: 2026, period: 'jan' },
  { carTax: 100000, deduction: 4575, annualTotal: 130000, discount: 5948, pay: 124052 });
run('#4b 전기차 오래돼도 경감 없음', { isEv: true, firstYear: 2015, period: 'jan' },
  { reductionPct: 0, carTax: 100000, annualTotal: 130000 });
run('#5 1999cc 2023 1월', { cc: 1999, firstYear: 2023, period: 'jan' },
  { age: 5, reductionPct: 15, carTax: 339830, deduction: 15548, annualTotal: 441779, discount: 20213, pay: 421566 });
run('#6 1999cc 3월', { cc: 1999, firstYear: 2026, period: 'mar' },
  { deduction: 15060, annualTotal: 519740, discount: 19578, pay: 500162 });
run('#7 1999cc 6월', { cc: 1999, firstYear: 2026, period: 'jun' },
  { deduction: 9995, annualTotal: 519740, discount: 12994, pay: 506746 });
run('#8 1999cc 9월', { cc: 1999, firstYear: 2026, period: 'sep' },
  { deduction: 4997, annualTotal: 519740, discount: 6497, pay: 513243 });
run('#9 998cc 1월', { cc: 998, firstYear: 2026, period: 'jan' },
  { carTax: 79840, deduction: 3652, annualTotal: 103792, discount: 4748, pay: 99044 });

// 10~14: 경계·차령
run('#10 1000cc', { cc: 1000, firstYear: 2026, period: 'jan' },
  { carTax: 80000, annualTotal: 104000, discount: 4758, pay: 99242 });
run('#11 1600cc', { cc: 1600, firstYear: 2026, period: 'jan' },
  { carTax: 224000, annualTotal: 291200, discount: 13323, pay: 277877 });
run('#12 1601cc', { cc: 1601, firstYear: 2026, period: 'jan' },
  { carTax: 320200, annualTotal: 416260, discount: 19045, pay: 397215 });
run('#13 1999cc 2015 (50% 상한)', { cc: 1999, firstYear: 2015, period: 'jan' },
  { age: 13, reductionPct: 50, carTax: 199900, annualTotal: 259870, discount: 11890, pay: 247980 });
run('#14 1999cc 2025 (5%)', { cc: 1999, firstYear: 2025, period: 'jan' },
  { age: 3, reductionPct: 5, carTax: 379810, annualTotal: 493753, discount: 22591, pay: 471162 });

// 비교표(periods)가 단독 계산과 같은지
var all = ct.calculate({ cc: 1999, firstYear: 2026, period: 'jan' });
eq('비교표 3월 할인', periodOf(all, 'mar').discount, 19578);
eq('비교표 6월 낼 금액', periodOf(all, 'jun').pay, 506746);
eq('비교표 9월 할인', periodOf(all, 'sep').discount, 6497);
eq('비교표 행 수', all.periods.length, 4);

// 15~16: 예금 비교
run('#15 예금 1월 3%', { cc: 1999, firstYear: 2026, period: 'jan', depositRate: 3 },
  { 'deposit.gross': 10395, 'deposit.tax': 1601, 'deposit.net': 8794, 'deposit.ratio': 2.7 });
run('#15b 금리 빈칸 = 기본 3%', { cc: 1999, firstYear: 2026, period: 'jan', depositRate: '' },
  { 'deposit.net': 8794 });
run('#16 예금 3월', { cc: 1999, firstYear: 2026, period: 'mar', depositRate: 3 }, { 'deposit.net': 6595 });
run('#16 예금 6월', { cc: 1999, firstYear: 2026, period: 'jun', depositRate: 3 }, { 'deposit.net': 3298 });
run('#16 예금 9월', { cc: 1999, firstYear: 2026, period: 'sep', depositRate: 3 }, { 'deposit.net': 1649 });
run('예금 0%', { cc: 1999, firstYear: 2026, period: 'jan', depositRate: 0 }, { 'deposit.net': 0, 'deposit.ratio': null });

// 17: 입력 오류
['0', 0, 10000, '', null, undefined, 1.5, 'abc'].forEach(function (v) {
  var r = ct.calculate({ cc: v, firstYear: 2026, period: 'jan' });
  ok('#17 cc ' + JSON.stringify(v) + ' → error', !!r.error && r.error === '배기량을 1~9,999cc로 넣어 주세요');
});
ok('#17 연도 2028 → error', !!ct.calculate({ cc: 1999, firstYear: 2028, period: 'jan' }).error);
ok('#17 연도 1989 → error', !!ct.calculate({ cc: 1999, firstYear: 1989, period: 'jan' }).error);
ok('#17 시기 없음 → error', !!ct.calculate({ cc: 1999, firstYear: 2026, period: 'feb' }).error);
ok('#17 금리 11 → error', ct.calculate({ cc: 1999, firstYear: 2026, period: 'jan', depositRate: 11 }).error === '0~10% 사이로 넣어 주세요');
ok('#17 금리 -1 → error', !!ct.calculate({ cc: 1999, firstYear: 2026, period: 'jan', depositRate: -1 }).error);
ok('#17 전기차는 cc 빈칸 허용', !ct.calculate({ isEv: true, cc: '', firstYear: 2026, period: 'jan' }).error);

// 퍼센트 검산 (spec 9장 3)
function pct2(r) { return Math.floor(r.discount * 10000 / r.annualTotal) / 100; }
eq('1월 비율', pct2(ct.calculate({ cc: 1999, firstYear: 2026, period: 'jan' })), 4.57);
eq('6월 비율', pct2(ct.calculate({ cc: 1999, firstYear: 2026, period: 'jun' })), 2.5);

// FAQ 화면 문안 = JSON-LD 문안, JSON.parse 성공
var html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
var m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
ok('JSON-LD 블록 있음', !!m);
if (m) {
  var ld = null;
  try { ld = JSON.parse(m[1]); } catch (e) { console.log('JSON.parse 실패: ' + e.message); }
  ok('JSON-LD 파싱', !!ld);
  ok('JSON-LD 안에 < 없음', m[1].indexOf('<') === -1);
  if (ld) {
    var faq = ld['@graph'].filter(function (g) { return g['@type'] === 'FAQPage'; })[0];
    var app = ld['@graph'].filter(function (g) { return g['@type'] === 'WebApplication'; })[0];
    var qs = [];
    var re = /<summary class="ct-faq-q">([^<]*)<\/summary>\s*<p class="ct-faq-a">([^<]*)<\/p>/g;
    var mm;
    while ((mm = re.exec(html))) qs.push({ q: mm[1], a: mm[2] });
    eq('FAQ 개수', qs.length, faq.mainEntity.length);
    eq('FAQ 6개', qs.length, 6);
    faq.mainEntity.forEach(function (it, i) {
      eq('FAQ ' + (i + 1) + ' 질문', qs[i] && qs[i].q, it.name);
      eq('FAQ ' + (i + 1) + ' 답', qs[i] && qs[i].a, it.acceptedAnswer.text);
    });
    var desc = html.match(/<meta name="description" content="([^"]*)">/);
    eq('description = JSON-LD', desc && desc[1], app.description);
  }
}

// 화면 코드가 localStorage·fetch를 쓰지 않는지
var src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
ok('app.js localStorage 없음', src.indexOf('localStorage') === -1);
ok('app.js fetch 없음', !/\bfetch\s*\(/.test(src) && src.indexOf('XMLHttpRequest') === -1);

console.log((fails ? 'FAILED' : 'OK') + ': ' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
