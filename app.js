(function () {
  const C = window.CARD, K = window.Calc;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const digits = C.phone.replace(/\D/g, "");

  const usd = (n) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");
  const usd2 = (n) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const num = (v) => { const n = parseFloat(String(v).replace(/[$,%\s]/g, "")); return isFinite(n) && n > 0 ? n : 0; };
  const read = (form) => Object.fromEntries(new FormData(form));
  const rows = (list) => "<dl>" + list.filter(Boolean).map(([a, b]) => "<div><dt>" + a + "</dt><dd>" + b + "</dd></div>").join("") + "</dl>";
  const head = (label, value) => '<div class="lab">' + label + '</div><div class="big">' + value + "</div>";
  const warn = (t) => '<p class="warn">' + t + "</p>";
  const note = (t) => '<p class="note">' + t + "</p>";

  /* ---------- Optional details from config.js ---------- */
  if (C.officePhone) {
    $("#officeLine").hidden = false;
    const a = $("#officeLink"); a.textContent = C.officePhone; a.href = "tel:" + C.officePhone.replace(/[^\d+]/g, "");
  }
  if (C.reviewsUrl) {
    Object.assign($("#reviewBtn"), { href: C.reviewsUrl, target: "_blank", rel: "noopener", textContent: "Read client reviews" });
    $("#reviewText").textContent = "See what past clients have said.";
  } else {
    $("#reviewBtn").closest(".panel").remove();
    $("#share h2").textContent = "Connect & share";
    $("#share .two").style.gridTemplateColumns = "minmax(0,1fr)";
  }
  if (C.mpiUrl) {
    const b = $("#mpiBtn");
    Object.assign(b, { href: C.mpiUrl, target: "_blank", rel: "noopener", textContent: "Learn about mortgage protection" });
    b.removeAttribute("data-topic");
  } else {
    // Hidden until there is a real link; adding mpiUrl in config.js brings it back.
    $("#mpiBtn").closest(".panel").remove();
    $('#topic option[value="mpi"]').remove();
    $("#lending .two").style.gridTemplateColumns = "minmax(0,1fr)";
  }
  [["facebookUrl", "Facebook"], ["instagramUrl", "Instagram"], ["linkedinUrl", "LinkedIn"]].forEach(([key, label]) => {
    if (!C[key]) return;
    const a = document.createElement("a");
    Object.assign(a, { className: "btn navy", href: C[key], target: "_blank", rel: "noopener", textContent: label });
    $("#social").appendChild(a);
  });

  /* ---------- Navigation ---------- */
  const menu = $("#menuBtn"), nav = $("#nav");
  const setMenu = (open) => { nav.classList.toggle("open", open); menu.setAttribute("aria-expanded", open); };
  menu.addEventListener("click", () => setMenu(!nav.classList.contains("open")));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });

  $$(".tabs button").forEach((btn) => btn.addEventListener("click", () => {
    $$(".tabs button").forEach((b) => b.setAttribute("aria-selected", b === btn));
    $$(".calc").forEach((p) => (p.hidden = p.id !== "tab-" + btn.dataset.tab));
  }));

  /* ---------- Mortgage payment ---------- */
  const mf = $("#f-mortgage");
  let lastLoan = 0, downMode = "pct";
  function mortgage(e) {
    const el = mf.elements;
    const price = num(el.price.value);
    const changed = e && e.target && e.target.name;
    if (changed === "down") downMode = "amt";
    if (changed === "downPct") downMode = "pct";
    if (downMode === "pct") el.down.value = Math.round(price * Math.min(100, num(el.downPct.value)) / 100).toLocaleString("en-US");
    else el.downPct.value = price ? +(Math.min(price, num(el.down.value)) / price * 100).toFixed(2) : 0;

    const d = read(mf), type = d.type;
    $$(".only", mf).forEach((x) => (x.hidden = !x.classList.contains(type)));
    const over = d.miOver.trim() === "" ? null : num(d.miOver);
    const o = { price, down: Math.min(price, num(d.down)), rate: num(d.rate), term: +d.term, type, credit: +d.credit, vaUse: d.vaUse, tax: num(d.tax), ins: num(d.ins), hoa: num(d.hoa), miOver: over };
    const r = K.monthly(o);
    lastLoan = r.loan;
    const dp = price ? 100 - r.ltv : 0;

    let warnings = "";
    if (type === "conv" && dp < 3 && price) warnings += warn("Conventional loans generally require at least 3% down.");
    if (type === "conv" && r.base > K.LIMITS.conforming) warnings += warn("This exceeds the 2027 conforming limit of " + usd(K.LIMITS.conforming) + ". Jumbo loan terms differ.");
    if (type === "fha" && dp < 3.5 && price) warnings += warn("FHA requires at least 3.5% down (10% with a 500 to 579 credit score).");
    if (type === "fha" && r.base > K.LIMITS.fha) warnings += warn("This exceeds the 2027 Maricopa County FHA limit of " + usd(K.LIMITS.fha) + ".");
    if (type === "usda") warnings += note("USDA loans are limited to eligible areas and household incomes. Many East Valley addresses don't qualify.");

    let miNote = "";
    if (over !== null) miNote = "Using your mortgage insurance override.";
    else if (r.mi > 0 && type === "conv") miNote = "PMI is scheduled to end around month " + r.miMonths + " with on-time payments.";
    else if (r.mi > 0 && type === "fha") miNote = r.miMonths < o.term * 12 ? "FHA MIP rate " + r.annualRate.toFixed(2) + "% lasts about 11 years." : "FHA MIP rate " + r.annualRate.toFixed(2) + "% lasts for the whole loan.";

    $("#r-mortgage").innerHTML =
      head("Estimated monthly payment", usd(r.total)) +
      rows([
        ["Principal and interest", usd(r.pi)],
        [over !== null ? "Mortgage insurance (your figure)" : r.miLabel, usd(r.miShown)],
        ["Property tax", usd(r.taxM)],
        ["Home insurance", usd(r.insM)],
        ["HOA", usd(r.hoa)],
        ["Base loan", usd(r.base)],
        r.upfront > 0 && [r.upfrontLabel, usd(r.upfront)],
        ["Total loan amount", usd(r.loan)],
        ["Loan-to-value", r.ltv.toFixed(1) + "%"],
      ]) + warnings + (miNote ? note(miNote) : "") +
      note("Estimate only. Not a loan offer or guaranteed terms.");
  }

  /* ---------- Amortization ---------- */
  const af = $("#f-amort");
  let view = "year";
  const now = new Date();
  af.elements.start.value = new Date(now.getFullYear(), now.getMonth() + 2, 1).toISOString().slice(0, 7);
  function amort() {
    const d = read(af);
    const loan = num(d.loan), rate = num(d.rate), term = Math.min(50, num(d.term));
    const extra = num(d.extra), annual = num(d.annual), once = num(d.once);
    const base = K.schedule(loan, rate, term, 0, 0, 0);
    const fast = K.schedule(loan, rate, term, extra, annual, once);
    const [sy, sm] = (d.start || "2027-01").split("-").map(Number);
    const date = (m) => new Date(sy, sm - 1 + m - 1, 1);
    const fmt = (m) => date(m).toLocaleDateString("en-US", { month: "short", year: "numeric" });
    const saved = base.rows.length - fast.rows.length;

    $("#r-amort").innerHTML = fast.rows.length ?
      head("Principal and interest per month", usd2(fast.pay)) +
      rows([
        ["Total interest, no extra", usd(base.interestTotal)],
        ["Total interest, with extra", usd(fast.interestTotal)],
        ["Interest saved", usd(base.interestTotal - fast.interestTotal)],
        ["Time saved", Math.floor(saved / 12) + " yr " + (saved % 12) + " mo"],
        ["Paid off", fmt(fast.rows.length)],
      ]) + note("Excludes taxes, insurance, HOA and mortgage insurance. Assumes a fixed rate and that your servicer applies extra money to principal.")
      : head("Enter a loan amount and term", "$0");

    let list;
    if (view === "month") list = fast.rows.map((r) => [fmt(r.m), r]);
    else {
      const years = new Map();
      fast.rows.forEach((r) => {
        const y = date(r.m).getFullYear();
        const t = years.get(y) || { principal: 0, interest: 0, balance: 0 };
        t.principal += r.principal; t.interest += r.interest; t.balance = r.balance;
        years.set(y, t);
      });
      list = Array.from(years);
    }
    const f = view === "month" ? usd2 : usd;
    $("#amortTable").innerHTML = "<thead><tr><th>" + (view === "month" ? "Month" : "Year") + "</th><th>Principal</th><th>Interest</th><th>Balance</th></tr></thead><tbody>" +
      list.map(([k, r]) => "<tr><td>" + k + "</td><td>" + f(r.principal) + "</td><td>" + f(r.interest) + "</td><td>" + f(r.balance) + "</td></tr>").join("") + "</tbody>";
  }
  $$(".seg button").forEach((b) => b.addEventListener("click", () => {
    view = b.dataset.view;
    $$(".seg button").forEach((x) => x.classList.toggle("on", x === b));
    amort();
  }));
  $("#useLoan").addEventListener("click", () => {
    const m = read(mf);
    af.elements.loan.value = Math.round(lastLoan).toLocaleString("en-US");
    af.elements.rate.value = m.rate;
    af.elements.term.value = m.term;
    amort();
  });

  /* ---------- Affordability ---------- */
  const hf = $("#f-afford");
  function afford() {
    const d = read(hf), [front, back] = d.dti.split(",").map(Number);
    const o = { income: num(d.income), debts: num(d.debts), down: num(d.down), rate: num(d.rate), term: +d.term, type: d.type, front, back, taxPct: num(d.taxPct), ins: num(d.ins), hoa: num(d.hoa) };
    const r = K.afford(o), x = r.detail;
    if (!x) { $("#r-afford").innerHTML = head("Estimated price range", "$0") + warn("With these numbers there isn't room for a housing payment. Lower debts or a different comfort level may change that. Let's talk it through."); return; }
    let w = "";
    const dp = 100 - x.ltv;
    if (o.type === "conv" && dp < 3) w += warn("Your down payment is under 3% of this price. A conventional lender would need more down or a lower price.");
    if (o.type === "fha" && dp < 3.5) w += warn("Your down payment is under FHA's 3.5% minimum for this price.");
    if (o.type === "fha" && x.base > K.LIMITS.fha) w += warn("The loan is above the Maricopa County FHA limit of " + usd(K.LIMITS.fha) + ".");
    $("#r-afford").innerHTML =
      head("Estimated home price up to", usd(r.price)) +
      rows([
        ["Estimated monthly housing cost", usd(x.total)],
        ["Principal and interest", usd(x.pi)],
        [x.miLabel, usd(x.miShown)],
        ["Tax, insurance and HOA", usd(x.taxM + x.insM + x.hoa)],
        ["Total monthly debt with housing", usd(x.total + o.debts)],
        ["Debt-to-income", ((x.total + o.debts) / r.gross * 100).toFixed(0) + "%"],
      ]) + w + note("This is not a pre-approval. Lenders also review credit, assets, employment and program rules. Closing costs are extra.");
  }

  /* ---------- Cash to close ---------- */
  const cf = $("#f-cash");
  function cash() {
    const d = read(cf), o = {};
    for (const k in d) o[k] = num(d[k]);
    o.downPct = Math.min(100, o.downPct);
    const r = K.cash(o);
    $("#r-cash").innerHTML =
      head(r.due < 0 ? "Estimated refund at closing" : "Estimated cash due at closing", usd(Math.abs(r.due))) +
      rows([
        ["Down payment", usd(r.down)],
        ["Closing costs, prepaids and other", usd(r.costs)],
        ["Credits applied", "-" + usd(r.credits)],
        ["Total cash for the purchase", usd(r.total)],
        ["Earnest money already paid", "-" + usd(o.emd)],
      ]) + (r.unused > 0 ? warn(usd(r.unused) + " in credits is more than your costs and generally can't be taken as cash.") : "") +
      note("Loan programs cap seller credits. Your Loan Estimate and Closing Disclosure show actual figures.");
  }

  /* ---------- Seller net ---------- */
  const nf = $("#f-net");
  function net() {
    const d = read(nf), o = {};
    for (const k in d) o[k] = num(d[k]);
    const r = K.net(o);
    $("#r-net").innerHTML =
      head("Estimated net proceeds", usd(r.net)) +
      rows([
        ["Sale price", usd(o.price)],
        ["Mortgage payoff and liens", "-" + usd(r.debt)],
        ["Listing brokerage fee", "-" + usd(r.listFee)],
        ["Buyer broker fee", "-" + usd(r.buyFee)],
        ["Credits to buyer", "-" + usd(o.concess)],
        ["Title, escrow, HOA, repairs, other", "-" + usd(o.title + o.hoa + o.repairs + o.other)],
      ]) +
      (!o.list && !o.buy ? warn("No brokerage fees entered yet, so this overstates your net if you'll pay any.") : "") +
      (r.net < 0 ? warn("Costs and debt exceed the price. You may need to bring money to closing.") : "") +
      note("Estimate before income taxes. Payoff includes daily interest, so ask your lender for a payoff statement.");
  }

  /* ---------- Equity ---------- */
  const ef = $("#f-equity");
  function equity() {
    const d = read(ef), o = {};
    for (const k in d) o[k] = num(d[k]);
    const r = K.equity(o);
    $("#r-equity").innerHTML =
      head("Estimated equity", usd(r.equity)) +
      rows([
        ["Total debt against the home", usd(r.debt)],
        ["Loan-to-value", r.ltv.toFixed(1) + "%"],
        ["Room below 80% loan-to-value", usd(r.at80)],
      ]) + note("Equity is not cash in hand: selling costs come out of it and borrowing needs lender approval. The home value is your estimate, not an appraisal.");
  }

  [[mf, mortgage], [af, amort], [hf, afford], [cf, cash], [nf, net], [ef, equity]].forEach(([form, fn]) => {
    form.addEventListener("input", fn);
    form.addEventListener("change", fn);
    form.addEventListener("submit", (e) => e.preventDefault());
    fn();
  });

  /* ---------- Lead form ---------- */
  const lead = $("#lead"), topic = $("#topic"), done = $("#done"), err = $("#formErr");
  const extras = () => $$(".extra", lead).forEach((f) => (f.hidden = !f.classList.contains(topic.value)));
  topic.addEventListener("change", extras);
  extras();
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-topic]");
    if (a) { topic.value = a.dataset.topic; extras(); done.hidden = true; }
  });

  if (C.formEndpoint) {
    $("#emailBtn").textContent = "Send my request";
    $("#textBtn").hidden = true;
    $("#sendHint").hidden = true;
    $("#privacyRoute").textContent = "your submission is delivered to Stephanie's email through " + (C.formService || "a form delivery service") + ", which processes it on her behalf.";
  }

  function compose() {
    const d = read(lead);
    const label = topic.options[topic.selectedIndex].text;
    const fields = [["Request", label], ["Name", d.name], ["Phone", d.phone], ["Email", d.email]];
    const vis = (cls) => topic.value === cls;
    if (vis("search")) fields.push(["Areas", d.areas], ["Price range", d.budget], ["Beds/baths", d.beds]);
    if (vis("value")) fields.push(["Property address", d.address]);
    if (vis("buyer") || vis("seller")) fields.push(["Preferred date", d.date], ["Preferred time", d.time]);
    fields.push(["Message", d.message], ["Consent to follow up", "Yes, " + new Date().toLocaleString("en-US")]);
    return { label, data: d, text: fields.filter((f) => f[1]).map((f) => f[0] + ": " + f[1]).join("\n") };
  }

  lead.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = ""; done.hidden = true;
    if (!lead.elements.phone.value.trim() && !lead.elements.email.value.trim()) { err.textContent = "Please add a phone number or an email so I can reply."; return; }
    const m = compose();
    if (m.data._honey) return;
    const subject = "Website request: " + m.label;

    if (C.formEndpoint) {
      const btn = $("#emailBtn"); btn.disabled = true;
      try {
        const res = await fetch(C.formEndpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ _subject: subject, name: m.data.name, email: m.data.email, phone: m.data.phone, message: m.text }) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || String(body.success) === "false") throw new Error("send failed");
        lead.reset(); extras();
        done.textContent = "Thank you. Your request was sent.";
      } catch (x) {
        done.textContent = "Your request did not send. Please call or text " + C.phone + ".";
      }
      btn.disabled = false; done.hidden = false;
      return;
    }

    const asText = e.submitter && e.submitter.value === "text";
    const url = asText ? "sms:+1" + digits + "?&body=" + encodeURIComponent(m.text)
      : "mailto:" + C.email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(m.text);
    window.location.href = url;
    done.innerHTML = "<b>Almost done.</b> Press Send in your " + (asText ? "messaging" : "email") + ' app. Nothing opened? <button type="button" class="link" id="copyMsg">Copy the message</button> and send it to ' + C.phone + " or " + C.email + ".";
    done.hidden = false;
    $("#copyMsg").addEventListener("click", (ev) => copy(m.text).then((ok) => (ev.target.textContent = ok ? "Copied" : "Copy failed")));
  });

  /* ---------- Sharing ---------- */
  function copy(text) {
    return navigator.clipboard ? navigator.clipboard.writeText(text).then(() => true, () => false) : Promise.resolve(false);
  }
  const msg = $("#shareMsg");
  const copyLink = () => copy(C.siteUrl).then((ok) => (msg.textContent = ok ? "Link copied." : "Copy this link: " + C.siteUrl));
  $("#copyBtn").addEventListener("click", copyLink);
  $("#shareBtn").addEventListener("click", () => {
    if (navigator.share) navigator.share({ title: C.name + " | East Valley AZ Real Estate", url: C.siteUrl }).catch(() => {});
    else copyLink();
  });
})();
