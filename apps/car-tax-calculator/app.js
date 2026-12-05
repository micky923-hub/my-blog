/* 자동차세 연납 계산기
 * - calculate(): DOM·날짜와 분리된 순수 함수 (Node에서 require 가능)
 * - 아래 IIFE: 화면 입력 처리, 오늘 날짜로 연납 시기 자동 선택, 결과 표시
 * - 정수 곱셈을 먼저 하고 마지막에 나눈다(원 미만 버림).
 */

var CT_RULES = {
  CT_TAX_YEAR: 2027,
  CT_RATE_SMALL: 80,     // 1,000cc 이하, cc당
  CT_RATE_MID: 140,      // 1,600cc 이하, cc당
  CT_RATE_LARGE: 200,    // 1,600cc 초과, cc당
  CT_EV_TAX: 100000,     // 그 밖의 승용(전기·수소), 1년
  CT_EDU_RATE: 30,       // 지방교육세 % (자동차세의 30%)
  CT_INTEREST: 5,        // 연납 이자율 %
  // num/den: 납부기한 다음 날부터 12월 31일까지의 일수 / 기간 일수, base: year = 연세액, half = 2기분(연세액 ÷ 2)
  CT_PERIODS: {
    jan: { num: 334, den: 365, base: 'year', month: 1, endDay: 31, label: '1월', rateLabel: '4.57%' },
    mar: { num: 275, den: 365, base: 'year', month: 3, endDay: 31, label: '3월', rateLabel: '3.77%' },
    jun: { num: 184, den: 184, base: 'half', month: 6, endDay: 30, label: '6월', rateLabel: '2.5%' },
    sep: { num: 92, den: 184, base: 'half', month: 9, endDay: 30, label: '9월', rateLabel: '1.25%' }
  },
  CT_PERIOD_KEYS: ['jan', 'mar', 'jun', 'sep'],
  CT_ROUND_UNIT: 1,      // 끝전 단위(1 또는 10). 사용자 결정: 원 단위
  CT_DEPOSIT_RATE: 3,    // 예금 금리 기본값 %
  CT_INTEREST_TAX: 154,  // 이자소득세 15.4% (천분율)
  // 예금 비교: 상반기분·하반기분을 각각 예금에 두는 개월 수
  CT_PREPAY_MONTHS: { jan: [5, 11], mar: [3, 9], jun: [0, 6], sep: [0, 3] },
  CT_YEAR_MIN: 1990,
  CT_CC_MAX: 9999,
  CT_AGE_FREE: 2,        // 차령 2년까지는 경감 없음
  CT_AGE_STEP: 5,        // 매년 5%
  CT_AGE_MAX_STEPS: 10   // 최대 50%
};

function ctRound(v) {
  var u = CT_RULES.CT_ROUND_UNIT;
  return u > 1 ? Math.floor(v / u) * u : v;
}

function ctIsBlank(v) {
  return v === '' || v === null || v === undefined;
}

// 자동차세 금액 → 교육세 포함 합계
function ctWithEdu(carTax) {
  var a = ctRound(carTax);
  var edu = ctRound(Math.floor(a * CT_RULES.CT_EDU_RATE / 100));
  return { carTax: a, eduTax: edu, total: a + edu };
}

// 연납 공제액(자동차세분)
function ctDeduction(carTax, key) {
  var p = CT_RULES.CT_PERIODS[key];
  var denom = (p.base === 'half' ? 2 : 1) * p.den * 100;
  return Math.floor(carTax * p.num * CT_RULES.CT_INTEREST / denom);
}

/**
 * @param {Object} input
 * @param {number|string} [input.cc]        배기량 (isEv가 아니면 1~9,999 정수)
 * @param {boolean} [input.isEv]            전기·수소차(배기량 없음)
 * @param {number|string} input.firstYear   최초 등록 연도 (1990~CT_TAX_YEAR)
 * @param {'jan'|'mar'|'jun'|'sep'} input.period  연납 시기
 * @param {number|string} [input.depositRate]     예금 금리 % (0~10, 소수 둘째 자리, 기본 3)
 */
function calculate(input) {
  var p = input || {};
  var R = CT_RULES;
  var isEv = p.isEv === true;

  var cc = 0;
  if (!isEv) {
    cc = Number(p.cc);
    if (ctIsBlank(p.cc) || !isFinite(cc) || Math.floor(cc) !== cc || cc < 1 || cc > R.CT_CC_MAX) {
      return { error: '배기량을 1~9,999cc로 넣어 주세요', field: 'cc' };
    }
  }

  var firstYear = Number(p.firstYear);
  if (ctIsBlank(p.firstYear) || !isFinite(firstYear) || Math.floor(firstYear) !== firstYear ||
      firstYear < R.CT_YEAR_MIN || firstYear > R.CT_TAX_YEAR) {
    return { error: '최초 등록 연도를 ' + R.CT_YEAR_MIN + '~' + R.CT_TAX_YEAR + '년에서 골라 주세요', field: 'firstYear' };
  }

  var period = R.CT_PERIODS[p.period] ? p.period : null;
  if (!period) {
    return { error: '연납할 달을 골라 주세요', field: 'period' };
  }

  var rateBp; // 금리 × 100 (정수)
  if (ctIsBlank(p.depositRate)) {
    rateBp = R.CT_DEPOSIT_RATE * 100;
  } else {
    var rate = Number(p.depositRate);
    if (!isFinite(rate) || rate < 0 || rate > 10) {
      return { error: '0~10% 사이로 넣어 주세요', field: 'depositRate' };
    }
    rateBp = Math.round(rate * 100);
  }

  // 1) 차령·경감률
  var age = Math.max(R.CT_TAX_YEAR - firstYear + 1, 1);
  var reductionPct = isEv ? 0 : Math.min(Math.max(age - R.CT_AGE_FREE, 0), R.CT_AGE_MAX_STEPS) * R.CT_AGE_STEP;

  // 2) 자동차세 A
  var ccRate = 0;
  var baseTax;
  var carTax;
  if (isEv) {
    baseTax = R.CT_EV_TAX;
    carTax = R.CT_EV_TAX;
  } else {
    ccRate = cc <= 1000 ? R.CT_RATE_SMALL : (cc <= 1600 ? R.CT_RATE_MID : R.CT_RATE_LARGE);
    baseTax = cc * ccRate;
    carTax = Math.floor(cc * ccRate * (100 - reductionPct) / 100);
  }

  // 3) 연 세액 합계 T
  var year = ctWithEdu(carTax);
  carTax = year.carTax;
  var annualTotal = year.total;

  // 4~6, 8) 시기별 공제·낼 금액
  var periods = R.CT_PERIOD_KEYS.map(function (key) {
    var d = ctDeduction(carTax, key);
    var after = ctWithEdu(carTax - d);
    return {
      key: key,
      deduction: d,
      discount: annualTotal - after.total,
      pay: after.total
    };
  });
  var chosen = periods.filter(function (x) { return x.key === period; })[0];

  // 9) 예금 비교: 반기 금액 H = T ÷ 2, 세전 이자 = round(H × 금리 × 개월 ÷ 12)
  var m = R.CT_PREPAY_MONTHS[period];
  var months = m[0] + m[1];
  var gross = Math.round(annualTotal * rateBp * months / (2 * 12 * 10000));
  var depTax = Math.round(gross * R.CT_INTEREST_TAX / 1000);
  var net = gross - depTax;
  var ratio = net > 0 ? Math.round(chosen.discount * 10 / net) / 10 : null;

  return {
    isEv: isEv,
    cc: cc,
    ccRate: ccRate,
    age: age,
    reductionPct: reductionPct,
    baseTax: baseTax,
    reduction: baseTax - carTax,
    carTax: carTax,
    eduTax: year.eduTax,
    annualTotal: annualTotal,
    period: period,
    deduction: chosen.deduction,
    discount: chosen.discount,
    pay: chosen.pay,
    periods: periods,
    deposit: { rate: rateBp / 100, months: months, gross: gross, tax: depTax, net: net, ratio: ratio }
  };
}

/* ---------- 화면 코드 (브라우저에서만 실행) ---------- */
(function () {
  if (typeof document === 'undefined') return;

  var form = document.getElementById('ct-form');
  if (!form) return;

  var R = CT_RULES;
  var ccInput = document.getElementById('ct-cc');
  var ccField = document.getElementById('ct-cc-field');
  var ccHint = document.getElementById('ct-cc-hint');
  var yearSelect = document.getElementById('ct-year');
  var yearHint = document.getElementById('ct-year-hint');
  var rateInput = document.getElementById('ct-rate');
  var periodHint = document.getElementById('ct-period-hint');

  var resultBody = document.getElementById('ct-result-body');
  var errorBox = document.getElementById('ct-error');
  var out = {
    big: document.getElementById('ct-big'),
    sub: document.getElementById('ct-sub'),
    base: document.getElementById('ct-out-base'),
    baseLabel: document.getElementById('ct-out-base-label'),
    reduction: document.getElementById('ct-out-reduction'),
    reductionLabel: document.getElementById('ct-out-reduction-label'),
    edu: document.getElementById('ct-out-edu'),
    total: document.getElementById('ct-out-total'),
    discount: document.getElementById('ct-out-discount'),
    pay: document.getElementById('ct-out-pay'),
    table: document.getElementById('ct-period-body'),
    deposit: document.getElementById('ct-deposit-text'),
    depositSub: document.getElementById('ct-deposit-sub'),
    steps: document.getElementById('ct-steps')
  };

  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  function won(v) {
    return v.toLocaleString('ko-KR') + '원';
  }

  function digitsOnly(s) {
    return String(s).replace(/[^0-9]/g, '');
  }

  function withCommas(digits) {
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function weekday(y, mo, d) {
    return WEEK[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  }

  // 오늘(한국 시간)을 YYYYMMDD 숫자로
  function todayKst() {
    var now = new Date(Date.now() + 9 * 3600 * 1000);
    return now.getUTCFullYear() * 10000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
  }

  function periodStart(key) {
    return R.CT_TAX_YEAR * 10000 + R.CT_PERIODS[key].month * 100 + 16;
  }

  function periodEnd(key) {
    var p = R.CT_PERIODS[key];
    return R.CT_TAX_YEAR * 10000 + p.month * 100 + p.endDay;
  }

  var today = todayKst();

  function isPast(key) {
    return today > periodEnd(key);
  }

  function isOpen(key) {
    return today >= periodStart(key) && today <= periodEnd(key);
  }

  // 다음 연납 시기: 아직 끝나지 않은 가장 이른 시기 (모두 지났으면 1월)
  function nextPeriod() {
    for (var i = 0; i < R.CT_PERIOD_KEYS.length; i++) {
      if (!isPast(R.CT_PERIOD_KEYS[i])) return R.CT_PERIOD_KEYS[i];
    }
    return 'jan';
  }

  function radioValue(name, fallback) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : fallback;
  }

  function setRadio(name, value) {
    var el = form.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (el) el.checked = true;
  }

  // 쉼표 자동 삽입 + 커서 위치 유지
  function formatCc() {
    var el = ccInput;
    var caret = el.selectionStart == null ? el.value.length : el.selectionStart;
    var before = digitsOnly(el.value.slice(0, caret)).length;
    var digits = digitsOnly(el.value).replace(/^0+(?=\d)/, '');
    if (digits.length > 5) {
      digits = digits.slice(0, 5);
      before = Math.min(before, digits.length);
    }
    var formatted = withCommas(digits);
    el.value = formatted;
    var pos = 0;
    var seen = 0;
    while (pos < formatted.length && seen < before) {
      if (/\d/.test(formatted.charAt(pos))) seen++;
      pos++;
    }
    if (document.activeElement === el) {
      try { el.setSelectionRange(pos, pos); } catch (e) { /* 무시 */ }
    }
  }

  function ccValue() {
    var d = digitsOnly(ccInput.value);
    return d === '' ? '' : Number(d);
  }

  function rateValue() {
    var v = rateInput.value.replace(/,/g, '.').trim();
    if (v === '') return '';
    if (!/^\d{1,2}(\.\d{0,2})?$/.test(v)) return NaN;
    return Number(v);
  }

  function addText(parent, text) {
    parent.appendChild(document.createTextNode(text));
  }

  function addStrong(parent, text) {
    var s = document.createElement('strong');
    s.textContent = text;
    parent.appendChild(s);
  }

  function updateHints(isEv) {
    var cc = ccValue();
    if (isEv) {
      ccHint.textContent = '';
    } else if (cc !== '' && cc >= 1 && cc <= R.CT_CC_MAX) {
      var rate = cc <= 1000 ? R.CT_RATE_SMALL : (cc <= 1600 ? R.CT_RATE_MID : R.CT_RATE_LARGE);
      ccHint.textContent = 'cc당 ' + rate + '원';
    } else {
      ccHint.textContent = '';
    }

    var y = Number(yearSelect.value);
    var age = Math.max(R.CT_TAX_YEAR - y + 1, 1);
    var pct = isEv ? 0 : Math.min(Math.max(age - R.CT_AGE_FREE, 0), R.CT_AGE_MAX_STEPS) * R.CT_AGE_STEP;
    if (isEv) yearHint.textContent = R.CT_TAX_YEAR + '년 차령 ' + age + '년 · 전기·수소차는 차령 경감이 없어요';
    else yearHint.textContent = R.CT_TAX_YEAR + '년 차령 ' + age + '년 · ' + (pct ? pct + '% 경감' : '경감 없음');
  }

  function renderTable(res) {
    out.table.textContent = '';
    res.periods.forEach(function (row) {
      var p = R.CT_PERIODS[row.key];
      var tr = document.createElement('tr');
      if (row.key === res.period) tr.className = 'ct-row-selected';
      if (isPast(row.key)) tr.className += (tr.className ? ' ' : '') + 'ct-row-past';
      var th = document.createElement('th');
      th.scope = 'row';
      th.textContent = p.label + ' 16~' + p.endDay + '일';
      var tag = null;
      if (isPast(row.key)) tag = '지났어요';
      else if (isOpen(row.key)) tag = '지금 신청 기간';
      else if (row.key === nextPeriod()) tag = '다음 기회';
      if (tag) {
        var span = document.createElement('span');
        span.className = 'ct-tag' + (isPast(row.key) ? ' ct-tag-past' : '');
        span.textContent = tag;
        th.appendChild(span);
      }
      var td1 = document.createElement('td');
      td1.textContent = won(row.discount);
      var td2 = document.createElement('td');
      td2.textContent = won(row.pay);
      tr.appendChild(th);
      tr.appendChild(td1);
      tr.appendChild(td2);
      out.table.appendChild(tr);
    });
  }

  function renderDeposit(res) {
    var d = res.deposit;
    var label = R.CT_PERIODS[res.period].label;
    out.deposit.textContent = '';
    var rateText = String(d.rate);
    if (d.net <= 0) {
      addText(out.deposit, '같은 돈을 연 ' + rateText + '% 예금에 두면 세후 이자가 거의 없어요. ' + label + ' 연납 할인 ');
      addStrong(out.deposit, won(res.discount));
      addText(out.deposit, '이 그대로 이득이에요.');
    } else if (d.ratio >= 1) {
      addText(out.deposit, '같은 돈을 연 ' + rateText + '% 예금에 두면 세후 이자 약 ' + won(d.net) + ' → ' + label + ' 연납 할인이 ');
      addStrong(out.deposit, '약 ' + d.ratio + '배');
      addText(out.deposit, ' 커요.');
    } else {
      addText(out.deposit, '같은 돈을 연 ' + rateText + '% 예금에 두면 세후 이자 약 ' + won(d.net) + '이라 ' + label + ' 연납 할인 ' + won(res.discount) + '보다 ');
      addStrong(out.deposit, '예금 이자가 더 커요');
      addText(out.deposit, '.');
    }
    if (d.months === 0) {
      out.depositSub.textContent = '';
    } else {
      var half = won(Math.floor(res.annualTotal / 2));
      var how = R.CT_PREPAY_MONTHS[res.period][0] > 0
        ? '반년 세액(' + half + ')씩 원래 납부 달(6월·12월)까지'
        : '하반기 세액(' + half + ')을 원래 납부 달(12월)까지';
      out.depositSub.textContent = how + ' 예금에 둔다고 가정하고, 세전 이자 ' + won(d.gross) + '에서 이자소득세 15.4%(' + won(d.tax) + ')를 뺐어요.';
    }
  }

  function renderSteps(res) {
    var y = R.CT_TAX_YEAR;
    var p = R.CT_PERIODS[res.period];
    var endW = weekday(y, p.month, p.endDay);
    var payDay = p.endDay;
    if (endW === '토') payDay = p.endDay - 1;
    if (endW === '일') payDay = p.endDay - 2;
    var items = [
      p.label + ' 16일부터 위택스에서 신고할 수 있어요. 서울에 등록된 차는 서울시 이택스에서 해요.',
      '차가 여러 대면 차마다 연납 신고를 하고, 신고한 금액을 바로 내세요.',
      payDay !== p.endDay
        ? y + '년 ' + p.month + '월 ' + p.endDay + '일은 ' + endW + '요일이니 ' + p.month + '월 ' + payDay + '일(' + weekday(y, p.month, payDay) + ')까지 끝내세요. 실제 마감일은 위택스·이택스 공고로 확인하세요.'
        : y + '년 ' + p.month + '월 ' + p.endDay + '일(' + endW + ')까지 끝내세요. 실제 마감일은 위택스·이택스 공고로 확인하세요.'
    ];
    out.steps.textContent = '';
    items.forEach(function (t) {
      var li = document.createElement('li');
      li.textContent = t;
      out.steps.appendChild(li);
    });
  }

  function render() {
    var isEv = radioValue('ct-type', 'cc') === 'ev';
    ccField.hidden = isEv;
    var period = radioValue('ct-period', 'jan');
    updateHints(isEv);
    periodHint.textContent = isPast(period) ? '이 시기는 지났어요. 남은 시기와 비교해 보세요.' : '';

    var res = calculate({
      cc: ccValue(),
      isEv: isEv,
      firstYear: Number(yearSelect.value),
      period: period,
      depositRate: rateValue()
    });

    ccInput.removeAttribute('aria-invalid');
    rateInput.removeAttribute('aria-invalid');

    if (res.error) {
      errorBox.textContent = res.error;
      errorBox.hidden = false;
      resultBody.hidden = true;
      if (res.field === 'cc') ccInput.setAttribute('aria-invalid', 'true');
      if (res.field === 'depositRate') rateInput.setAttribute('aria-invalid', 'true');
      return;
    }

    errorBox.textContent = '';
    errorBox.hidden = true;
    resultBody.hidden = false;

    var label = R.CT_PERIODS[period].label;
    out.big.textContent = '';
    addText(out.big, label + '에 연납하면 ');
    addStrong(out.big, won(res.pay));
    addText(out.big, '을 내요');

    out.sub.textContent = '';
    addText(out.sub, '1년 세액 ' + won(res.annualTotal) + '에서 ');
    addStrong(out.sub, won(res.discount));
    addText(out.sub, ' 덜 내요 (약 ' + R.CT_PERIODS[period].rateLabel + ')');

    out.baseLabel.textContent = res.isEv ? '자동차세 (전기·수소차)' : '자동차세 (' + res.cc.toLocaleString('ko-KR') + 'cc × ' + res.ccRate + '원)';
    out.base.textContent = won(res.baseTax);
    out.reductionLabel.textContent = res.isEv ? '차령 경감 (해당 없음)' : '차령 경감 (' + res.age + '년차, ' + res.reductionPct + '%)';
    out.reduction.textContent = res.reduction ? '−' + won(res.reduction) : '0원';
    out.edu.textContent = won(res.eduTax);
    out.total.textContent = won(res.annualTotal);
    out.discount.textContent = '−' + won(res.discount);
    out.pay.textContent = won(res.pay);

    renderTable(res);
    renderDeposit(res);
    renderSteps(res);
  }

  // 연도 선택지 (1990~과세 연도, 미래 연도 없음)
  if (!yearSelect.options.length) {
    for (var y = R.CT_TAX_YEAR; y >= R.CT_YEAR_MIN; y--) {
      var opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = y + '년';
      if (y === R.CT_TAX_YEAR - 1) opt.selected = true; // 기본: 차령 2년(경감 없음), FAQ·블로그 1,999cc 495,960원과 같게
      yearSelect.appendChild(opt);
    }
  }

  // 오늘(한국 시간) 기준 다음 연납 시기 자동 선택
  setRadio('ct-period', nextPeriod());

  ccInput.addEventListener('input', function () {
    formatCc();
    render();
  });
  rateInput.addEventListener('input', render);
  yearSelect.addEventListener('change', render);
  form.addEventListener('change', function (e) {
    if (e.target && e.target.type === 'radio') render();
  });

  Array.prototype.slice.call(form.querySelectorAll('.ct-chip[data-cc]')).forEach(function (btn) {
    btn.addEventListener('click', function () {
      setRadio('ct-type', 'cc');
      ccInput.value = withCommas(btn.getAttribute('data-cc'));
      render();
    });
  });

  render();
})();

if (typeof module !== 'undefined') module.exports = { calculate: calculate, CT_RULES: CT_RULES };
