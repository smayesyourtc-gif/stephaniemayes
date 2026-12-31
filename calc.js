// Pure math only. Rules checked 2026-12-30 (HUD, VA.gov, CFPB, USDA FY2027).
(function (g) {
  const LIMITS = { fha: 557750, conforming: 855400 };
  // Approximate annual PMI %, by credit band [760+,740,720,700,680,660,640,620]
  const PMI = [
    [95, [0.58, 0.70, 0.87, 0.99, 1.21, 1.54, 1.65, 1.86]],
    [90, [0.38, 0.53, 0.66, 0.78, 0.96, 1.28, 1.33, 1.42]],
    [85, [0.28, 0.38, 0.46, 0.55, 0.65, 0.90, 0.91, 0.94]],
    [80, [0.19, 0.20, 0.23, 0.25, 0.28, 0.38, 0.40, 0.44]],
  ];

  function payment(loan, ratePct, months) {
    if (loan <= 0 || months <= 0) return 0;
    const r = ratePct / 1200;
    return r === 0 ? loan / months : (loan * r) / (1 - Math.pow(1 + r, -months));
  }

  function fhaRate(base, ltv, years) {
    const big = base > 726200;
    if (years > 15) {
      if (ltv > 95) return big ? 0.75 : 0.55;
      return big ? 0.70 : 0.50;
    }
    if (!big) return ltv > 90 ? 0.40 : 0.15;
    if (ltv > 90) return 0.65;
    return ltv > 78 ? 0.40 : 0.15;
  }

  // o: price, down, rate, term (years), type, credit (0-7), vaUse
  function loanSetup(o) {
    const base = Math.max(0, o.price - o.down);
    const ltv = o.price > 0 ? (base / o.price) * 100 : 0;
    const months = Math.round(o.term * 12);
    const out = { base, ltv, loan: base, upfront: 0, upfrontLabel: "", annualRate: 0, mi: 0, miLabel: "Mortgage insurance", miMonths: 0 };

    if (o.type === "fha") {
      out.upfront = base * 0.0175;
      out.upfrontLabel = "FHA upfront MIP (1.75%, financed)";
      out.loan = base + out.upfront;
      out.annualRate = base > 0 ? fhaRate(base, ltv, o.term) : 0;
      out.miLabel = "FHA annual MIP";
      out.miMonths = ltv <= 90 ? Math.min(132, months) : months;
    } else if (o.type === "va") {
      const dp = 100 - ltv;
      let pct = 0;
      if (o.vaUse !== "exempt") pct = dp >= 10 ? 1.25 : dp >= 5 ? 1.5 : o.vaUse === "again" ? 3.3 : 2.15;
      out.upfront = (base * pct) / 100;
      out.upfrontLabel = "VA funding fee (" + pct + "%, financed)";
      out.loan = base + out.upfront;
    } else if (o.type === "usda") {
      out.loan = base / 0.99; // 1% fee is charged on the total loan
      out.upfront = out.loan - base;
      out.upfrontLabel = "USDA guarantee fee (1%, financed)";
      out.annualRate = base > 0 ? 0.35 : 0;
      out.miLabel = "USDA annual fee";
      out.miMonths = months;
    } else if (ltv > 80) {
      const row = PMI.find(([min]) => ltv > min);
      out.annualRate = row[1][o.credit === undefined ? 2 : o.credit];
      out.miLabel = "Estimated PMI";
      // month the scheduled balance first reaches 78% of price
      const pay = payment(out.loan, o.rate, months);
      let bal = out.loan, m = 0;
      while (m < months && bal > o.price * 0.78 + 0.005) { bal -= pay - (bal * o.rate) / 1200; m++; }
      out.miMonths = Math.min(m, Math.ceil(months / 2)); // HPA midpoint backstop
    }
    out.mi = (o.type === "usda" ? out.loan : base) * out.annualRate / 100 / 12;
    return out;
  }

  function monthly(o) {
    const s = loanSetup(o);
    const pi = payment(s.loan, o.rate, Math.round(o.term * 12));
    const mi = o.miOver === null || o.miOver === undefined ? s.mi : o.miOver;
    const tax = o.tax / 12, ins = o.ins / 12;
    return Object.assign(s, { pi, miShown: mi, taxM: tax, insM: ins, hoa: o.hoa, total: pi + mi + tax + ins + o.hoa });
  }

  function schedule(loan, ratePct, years, extra, annual, once) {
    const n = Math.round(years * 12), pay = payment(loan, ratePct, n), r = ratePct / 1200;
    const rows = [];
    let bal = loan, interestTotal = 0;
    for (let m = 1; m <= n && bal > 0.005; m++) {
      const interest = bal * r;
      let add = extra + (m % 12 === 0 ? annual : 0) + (m === 1 ? once : 0);
      let principal = pay - interest + add;
      if (principal > bal || m === n) principal = bal;
      bal -= principal;
      interestTotal += interest;
      rows.push({ m, payment: principal + interest, principal, interest, balance: Math.max(0, bal) });
    }
    return { pay, rows, interestTotal };
  }

  // Highest price whose housing cost fits both debt-to-income ratios
  function afford(o) {
    const gross = o.income / 12;
    const budget = Math.max(0, Math.min(gross * o.front / 100, gross * o.back / 100 - o.debts));
    const at = (price) => monthly({ price, down: Math.min(o.down, price), rate: o.rate, term: o.term, type: o.type, credit: 2, vaUse: "first", tax: price * o.taxPct / 100, ins: o.ins, hoa: o.hoa });
    let lo = 0, hi = 20000000;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid).total <= budget) lo = mid; else hi = mid;
    }
    const price = Math.floor(lo / 1000) * 1000;
    return { budget, price, gross, detail: price > 0 ? at(price) : null };
  }

  function cash(o) {
    const down = o.price * o.downPct / 100;
    const costs = o.price * o.costPct / 100 + o.other;
    const asked = o.seller + o.lender;
    const credits = Math.min(asked, costs); // credits can't exceed costs
    const total = down + costs - credits;
    return { down, costs, credits, unused: asked - credits, total, due: total - o.emd };
  }

  function net(o) {
    const listFee = o.price * o.list / 100, buyFee = o.price * o.buy / 100;
    const selling = listFee + buyFee + o.concess + o.title + o.hoa + o.repairs + o.other;
    const debt = o.payoff + o.liens;
    return { listFee, buyFee, selling, debt, net: o.price - selling - debt };
  }

  function equity(o) {
    const debt = o.mortgage + o.second + o.other;
    return { debt, equity: o.value - debt, ltv: o.value > 0 ? debt / o.value * 100 : 0, at80: Math.max(0, o.value * 0.8 - debt) };
  }

  g.Calc = { LIMITS, payment, fhaRate, loanSetup, monthly, schedule, afford, cash, net, equity };
})(typeof window !== "undefined" ? window : globalThis);
