/* ============================================================================
   hsstats.js — Health Sentinel statistics engine
   ----------------------------------------------------------------------------
   Plain ES5, no dependencies, works offline. Used by the Study Data & Analysis
   tool (datalab.html).

   Every distribution and test in this file is checked against SciPy by
   tests/test-hsstats.js in the project folder (run: node tests/test-hsstats.js).
   If you change anything here, re-run that suite and keep it at 0 failures —
   a p-value a student reports in a dissertation has to be right.

   Conventions
     * Missing values are null/undefined/'' and are dropped pairwise.
     * Quantiles use the linear method (R type 7 / numpy default).
     * Ties get average ranks.
     * p-values are two-sided unless the name says otherwise.
   ========================================================================== */
var HSStats = (function () {
  'use strict';

  /* ---------------------------------------------------------------- helpers */

  function isNum(v) {
    return v !== null && v !== undefined && v !== '' && isFinite(Number(v));
  }
  /** Numeric values only, in order. */
  function nums(arr) {
    var out = [], i;
    for (i = 0; i < arr.length; i++) if (isNum(arr[i])) out.push(Number(arr[i]));
    return out;
  }
  /** Drop rows where either series is missing (pairwise deletion). */
  function pairs(x, y) {
    var a = [], b = [], i, n = Math.min(x.length, y.length);
    for (i = 0; i < n; i++) if (isNum(x[i]) && isNum(y[i])) { a.push(Number(x[i])); b.push(Number(y[i])); }
    return [a, b];
  }
  function sum(a) { var s = 0, i; for (i = 0; i < a.length; i++) s += a[i]; return s; }
  function mean(a) { return a.length ? sum(a) / a.length : NaN; }
  /** Sample variance (n-1). */
  function variance(a) {
    var n = a.length, m, s = 0, i;
    if (n < 2) return NaN;
    m = mean(a);
    for (i = 0; i < n; i++) s += (a[i] - m) * (a[i] - m);
    return s / (n - 1);
  }
  function sd(a) { return Math.sqrt(variance(a)); }
  /** Linear-interpolation quantile, R type 7. p in [0,1]. */
  function quantile(a, p) {
    var s = a.slice().sort(function (x, y) { return x - y; }), n = s.length, h, lo, hi;
    if (!n) return NaN;
    if (n === 1) return s[0];
    h = (n - 1) * p;
    lo = Math.floor(h); hi = Math.ceil(h);
    if (lo === hi) return s[lo];
    return s[lo] + (h - lo) * (s[hi] - s[lo]);
  }
  function median(a) { return quantile(a, 0.5); }
  /** Average ranks, 1-based, ties averaged. Returns {ranks, tieCorrection}. */
  function rank(a) {
    var idx = a.map(function (v, i) { return [v, i]; }), r = new Array(a.length), i, j, avg, tieSum = 0, t;
    idx.sort(function (p, q) { return p[0] - q[0]; });
    i = 0;
    while (i < idx.length) {
      j = i;
      while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      avg = (i + j) / 2 + 1;                       /* mean of ranks i+1 .. j+1 */
      for (t = i; t <= j; t++) r[idx[t][1]] = avg;
      t = j - i + 1;
      if (t > 1) tieSum += t * t * t - t;          /* sum of (t^3 - t) */
      i = j + 1;
    }
    return { ranks: r, tieCorrection: tieSum };
  }

  /* -------------------------------------------------- special functions ----
     Lanczos log-gamma, regularised incomplete gamma and beta. These give the
     normal, t, chi-square and F tail areas that every test below depends on. */

  var LANCZOS = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7
  ];
  function logGamma(z) {
    var x, t, i, s;
    if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
    z -= 1;
    x = 0.99999999999980993;
    for (i = 0; i < LANCZOS.length; i++) x += LANCZOS[i] / (z + i + 1);
    t = z + LANCZOS.length - 0.5;
    s = 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
    return s;
  }

  /** Regularised lower incomplete gamma P(a,x). */
  function gammaP(a, x) {
    var ap, del, s, i, b, c, d, h, an;
    if (x <= 0) return 0;
    if (x < a + 1) {                                     /* series */
      ap = a; del = s = 1 / a;
      for (i = 0; i < 500; i++) {
        ap += 1; del *= x / ap; s += del;
        if (Math.abs(del) < Math.abs(s) * 1e-15) break;
      }
      return s * Math.exp(-x + a * Math.log(x) - logGamma(a));
    }
    b = x + 1 - a; c = 1e300; d = 1 / b; h = d;          /* continued fraction */
    for (i = 1; i <= 500; i++) {
      an = -i * (i - a);
      b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d;
      del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 1e-15) break;
    }
    return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
  }

  /** Continued fraction for the incomplete beta (Lentz's method). */
  function betacf(a, b, x) {
    var qab = a + b, qap = a + 1, qam = a - 1,
        c = 1, d = 1 - qab * x / qap, m, m2, aa, del, h;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    d = 1 / d; h = d;
    for (m = 1; m <= 500; m++) {
      m2 = 2 * m;
      aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; del = d * c; h *= del;
      if (Math.abs(del - 1) < 1e-15) break;
    }
    return h;
  }
  /** Regularised incomplete beta I_x(a,b). */
  function betaI(a, b, x) {
    var bt;
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) +
                  a * Math.log(x) + b * Math.log(1 - x));
    if (x < (a + 1) / (a + b + 2)) return bt * betacf(a, b, x) / a;
    return 1 - bt * betacf(b, a, 1 - x) / b;
  }

  /* ------------------------------------------------------ distributions --- */

  function erf(x) { return x < 0 ? -gammaP(0.5, x * x) : gammaP(0.5, x * x); }
  function normCdf(z) { return 0.5 * (1 + erf(z / Math.SQRT2)); }

  /** Inverse normal CDF (probit). Acklam's approximation, refined with one
   *  Halley step against normCdf, which takes it to about 1e-15. */
  function normInv(p) {
    if (p <= 0) return -Infinity;
    if (p >= 1) return Infinity;
    var a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02,
             1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00],
        b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02,
             6.680131188771972e+01, -1.328068155288572e+01],
        c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00,
             -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00],
        d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00,
             3.754408661907416e+00],
        pl = 0.02425, q, r, x;
    if (p < pl) {
      q = Math.sqrt(-2 * Math.log(p));
      x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
          ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else if (p <= 1 - pl) {
      q = p - 0.5; r = q * q;
      x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
          (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    } else {
      q = Math.sqrt(-2 * Math.log(1 - p));
      x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
           ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    var e = normCdf(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
    return x - u / (1 + x * u / 2);
  }
  function tCdf(t, df) {
    var p = 0.5 * betaI(df / 2, 0.5, df / (df + t * t));
    return t > 0 ? 1 - p : p;
  }
  function chi2Cdf(x, df) { return x <= 0 ? 0 : gammaP(df / 2, x / 2); }
  function fCdf(f, d1, d2) { return f <= 0 ? 0 : betaI(d1 / 2, d2 / 2, d1 * f / (d1 * f + d2)); }

  function pFromZ(z) { return 2 * (1 - normCdf(Math.abs(z))); }
  function pFromT(t, df) { return 2 * (1 - tCdf(Math.abs(t), df)); }
  function pFromChi2(x, df) { return 1 - chi2Cdf(x, df); }
  function pFromF(f, d1, d2) { return 1 - fCdf(f, d1, d2); }

  /** Two-sided normal quantile helper, e.g. zCrit(0.05) = 1.959964. */
  function zCrit(alpha) {
    var lo = 0, hi = 40, mid, target = 1 - alpha / 2, i;
    for (i = 0; i < 200; i++) { mid = (lo + hi) / 2; if (normCdf(mid) < target) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  /** Two-sided t quantile, e.g. tCrit(0.05, 10) = 2.228139. */
  function tCrit(alpha, df) {
    var lo = 0, hi = 400, mid, target = 1 - alpha / 2, i;
    for (i = 0; i < 300; i++) { mid = (lo + hi) / 2; if (tCdf(mid, df) < target) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  /* -------------------------------------------------------- descriptives -- */

  function describe(raw) {
    var a = nums(raw), n = a.length, m = mean(a), s = sd(a);
    return {
      n: n,
      missing: raw.length - n,
      mean: m,
      sd: s,
      se: n ? s / Math.sqrt(n) : NaN,
      min: n ? Math.min.apply(null, a) : NaN,
      q1: quantile(a, 0.25),
      median: median(a),
      q3: quantile(a, 0.75),
      max: n ? Math.max.apply(null, a) : NaN,
      ci95: n > 1 ? [m - tCrit(0.05, n - 1) * s / Math.sqrt(n),
                     m + tCrit(0.05, n - 1) * s / Math.sqrt(n)] : [NaN, NaN]
    };
  }

  /** Frequency table for a categorical column, sorted by descending count. */
  function frequency(raw) {
    var map = {}, order = [], i, v, out = [], total = 0, missing = 0;
    for (i = 0; i < raw.length; i++) {
      v = raw[i];
      if (v === null || v === undefined || v === '') { missing++; continue; }
      v = String(v);
      if (!(v in map)) { map[v] = 0; order.push(v); }
      map[v]++; total++;
    }
    for (i = 0; i < order.length; i++) out.push({ value: order[i], n: map[order[i]] });
    out.sort(function (a, b) { return b.n - a.n || (a.value < b.value ? -1 : 1); });
    for (i = 0; i < out.length; i++) out[i].pct = total ? out[i].n * 100 / total : 0;
    return { rows: out, total: total, missing: missing };
  }

  /* ------------------------------------------------- categorical tests ---- */

  /**
   * Chi-square test of independence on a contingency table (array of rows).
   * Yates' continuity correction is applied to 2x2 tables when yates !== false.
   */
  function chiSquare(table, yates) {
    var R = table.length, C = table[0].length, i, j,
        rowT = [], colT = [], n = 0, exp = [], chi = 0, d, minExp = Infinity, applied;
    for (i = 0; i < R; i++) { rowT[i] = 0; for (j = 0; j < C; j++) rowT[i] += table[i][j]; }
    for (j = 0; j < C; j++) { colT[j] = 0; for (i = 0; i < R; i++) colT[j] += table[i][j]; }
    n = sum(rowT);
    applied = (yates !== false) && R === 2 && C === 2;
    for (i = 0; i < R; i++) {
      exp[i] = [];
      for (j = 0; j < C; j++) {
        exp[i][j] = rowT[i] * colT[j] / n;
        if (exp[i][j] < minExp) minExp = exp[i][j];
        if (exp[i][j] > 0) {
          d = Math.abs(table[i][j] - exp[i][j]);
          if (applied) d = Math.max(0, d - 0.5);
          chi += d * d / exp[i][j];
        }
      }
    }
    var df = (R - 1) * (C - 1);
    return {
      chi2: chi, df: df, p: pFromChi2(chi, df), n: n,
      expected: exp, minExpected: minExp, yates: applied,
      /* Cochran's rule — the usual reason a examiner asks for Fisher instead */
      lowExpectedWarning: minExp < 5
    };
  }

  /** Fisher's exact test for a 2x2 table. Two-sided by summing tables no more
   *  likely than the observed one; also returns the one-sided (greater) p. */
  function fisherExact(a, b, c, d) {
    var r1 = a + b, r2 = c + d, c1 = a + c, c2 = b + d, n = r1 + r2,
        lo = Math.max(0, c1 - r2), hi = Math.min(r1, c1),
        logP0, k, lp, p2 = 0, pGreater = 0, EPS = 1e-9;
    function logProb(x) {
      return logGamma(r1 + 1) + logGamma(r2 + 1) + logGamma(c1 + 1) + logGamma(c2 + 1) -
             logGamma(n + 1) - logGamma(x + 1) - logGamma(r1 - x + 1) -
             logGamma(c1 - x + 1) - logGamma(r2 - c1 + x + 1);
    }
    logP0 = logProb(a);
    for (k = lo; k <= hi; k++) {
      lp = logProb(k);
      if (lp <= logP0 + EPS) p2 += Math.exp(lp);
      if (k >= a) pGreater += Math.exp(lp);
    }
    return { p: Math.min(1, p2), pGreater: Math.min(1, pGreater), n: n };
  }

  /** Odds ratio and risk ratio with 95% CI for a 2x2 table (Woolf / log method).
   *  Cells of zero get the Haldane–Anscombe 0.5 correction. */
  function riskMeasures(a, b, c, d) {
    var A = a, B = b, C = c, D = d, corrected = false, or, se, rr, seRR, z = zCrit(0.05);
    if (a === 0 || b === 0 || c === 0 || d === 0) { A += 0.5; B += 0.5; C += 0.5; D += 0.5; corrected = true; }
    or = (A * D) / (B * C);
    se = Math.sqrt(1 / A + 1 / B + 1 / C + 1 / D);
    rr = (A / (A + B)) / (C / (C + D));
    seRR = Math.sqrt(1 / A - 1 / (A + B) + 1 / C - 1 / (C + D));
    return {
      or: or, orCI: [or * Math.exp(-z * se), or * Math.exp(z * se)],
      rr: rr, rrCI: [rr * Math.exp(-z * seRR), rr * Math.exp(z * seRR)],
      corrected: corrected
    };
  }

  /* ----------------------------------------------------- numeric tests ---- */

  /** Unpaired t-test. welch=true (default) does not assume equal variances. */
  function tTestUnpaired(xRaw, yRaw, welch) {
    var x = nums(xRaw), y = nums(yRaw),
        n1 = x.length, n2 = y.length,
        m1 = mean(x), m2 = mean(y), v1 = variance(x), v2 = variance(y),
        eq = (welch === false), df, se, t, sp;
    if (n1 < 2 || n2 < 2) return { error: 'Each group needs at least 2 values.' };
    if (eq) {
      df = n1 + n2 - 2;
      sp = ((n1 - 1) * v1 + (n2 - 1) * v2) / df;
      se = Math.sqrt(sp * (1 / n1 + 1 / n2));
    } else {
      se = Math.sqrt(v1 / n1 + v2 / n2);
      df = Math.pow(v1 / n1 + v2 / n2, 2) /
           (Math.pow(v1 / n1, 2) / (n1 - 1) + Math.pow(v2 / n2, 2) / (n2 - 1));
    }
    t = (m1 - m2) / se;
    return {
      test: eq ? "Student's t (equal variances)" : "Welch's t",
      n1: n1, n2: n2, mean1: m1, mean2: m2, sd1: Math.sqrt(v1), sd2: Math.sqrt(v2),
      diff: m1 - m2, se: se, t: t, df: df, p: pFromT(t, df),
      diffCI: [(m1 - m2) - tCrit(0.05, df) * se, (m1 - m2) + tCrit(0.05, df) * se]
    };
  }

  /** Paired t-test on matched rows (before/after). */
  function tTestPaired(xRaw, yRaw) {
    var pr = pairs(xRaw, yRaw), x = pr[0], y = pr[1],
        d = [], i, n, m, s, se, t;
    for (i = 0; i < x.length; i++) d.push(x[i] - y[i]);
    n = d.length;
    if (n < 2) return { error: 'Need at least 2 complete pairs.' };
    m = mean(d); s = sd(d); se = s / Math.sqrt(n); t = m / se;
    return {
      test: 'Paired t', n: n, meanDiff: m, sdDiff: s, se: se,
      t: t, df: n - 1, p: pFromT(t, n - 1),
      diffCI: [m - tCrit(0.05, n - 1) * se, m + tCrit(0.05, n - 1) * se]
    };
  }

  /** One-way ANOVA. groups = array of arrays. */
  function anova(groupsRaw) {
    var groups = [], i, j, all = [], grand, ssB = 0, ssW = 0, dfB, dfW, msB, msW, F;
    for (i = 0; i < groupsRaw.length; i++) {
      var g = nums(groupsRaw[i]);
      if (g.length) { groups.push(g); all = all.concat(g); }
    }
    if (groups.length < 2) return { error: 'Need at least 2 groups with data.' };
    if (all.length - groups.length < 1) return { error: 'Not enough observations.' };
    grand = mean(all);
    for (i = 0; i < groups.length; i++) {
      ssB += groups[i].length * Math.pow(mean(groups[i]) - grand, 2);
      for (j = 0; j < groups[i].length; j++) ssW += Math.pow(groups[i][j] - mean(groups[i]), 2);
    }
    dfB = groups.length - 1; dfW = all.length - groups.length;
    msB = ssB / dfB; msW = ssW / dfW; F = msB / msW;
    return {
      test: 'One-way ANOVA', k: groups.length, n: all.length,
      ssBetween: ssB, ssWithin: ssW, dfBetween: dfB, dfWithin: dfW,
      msBetween: msB, msWithin: msW, F: F, p: pFromF(F, dfB, dfW),
      etaSq: ssB / (ssB + ssW)
    };
  }

  /** Mann-Whitney U (Wilcoxon rank-sum), normal approximation with tie and
   *  continuity correction. Matches scipy's method='asymptotic'. */
  function mannWhitney(xRaw, yRaw) {
    var x = nums(xRaw), y = nums(yRaw), n1 = x.length, n2 = y.length,
        r, R1, U1, U2, mu, tie, sigma, z, n = n1 + n2;
    if (!n1 || !n2) return { error: 'Both groups need values.' };
    r = rank(x.concat(y));
    R1 = sum(r.ranks.slice(0, n1));
    U1 = R1 - n1 * (n1 + 1) / 2;
    U2 = n1 * n2 - U1;
    mu = n1 * n2 / 2;
    tie = r.tieCorrection;
    sigma = Math.sqrt(n1 * n2 / 12 * ((n + 1) - tie / (n * (n - 1))));
    z = (Math.max(U1, U2) - mu - 0.5) / sigma;     /* continuity correction */
    return {
      test: 'Mann-Whitney U', n1: n1, n2: n2,
      U: Math.min(U1, U2), U1: U1, U2: U2,
      median1: median(x), median2: median(y),
      z: z, p: sigma > 0 ? pFromZ(z) : 1, ties: tie > 0
    };
  }

  /** Kruskal-Wallis H with tie correction. */
  function kruskal(groupsRaw) {
    var groups = [], all = [], i, r, H = 0, n, off = 0, tie, df;
    for (i = 0; i < groupsRaw.length; i++) {
      var g = nums(groupsRaw[i]);
      if (g.length) { groups.push(g); all = all.concat(g); }
    }
    if (groups.length < 2) return { error: 'Need at least 2 groups with data.' };
    n = all.length;
    r = rank(all);
    for (i = 0; i < groups.length; i++) {
      var Ri = sum(r.ranks.slice(off, off + groups[i].length));
      H += Ri * Ri / groups[i].length;
      off += groups[i].length;
    }
    H = 12 / (n * (n + 1)) * H - 3 * (n + 1);
    tie = r.tieCorrection;
    if (tie > 0) H = H / (1 - tie / (n * n * n - n));
    df = groups.length - 1;
    return {
      test: 'Kruskal-Wallis H', k: groups.length, n: n,
      H: H, df: df, p: pFromChi2(H, df),
      medians: groups.map(median), ties: tie > 0
    };
  }

  /** Pearson correlation with t-test and Fisher z 95% CI. */
  function pearson(xRaw, yRaw) {
    var pr = pairs(xRaw, yRaw), x = pr[0], y = pr[1], n = x.length,
        mx, my, sxy = 0, sxx = 0, syy = 0, i, r, t, zr, se, z;
    if (n < 3) return { error: 'Need at least 3 complete pairs.' };
    mx = mean(x); my = mean(y);
    for (i = 0; i < n; i++) {
      sxy += (x[i] - mx) * (y[i] - my);
      sxx += (x[i] - mx) * (x[i] - mx);
      syy += (y[i] - my) * (y[i] - my);
    }
    if (sxx === 0 || syy === 0) return { error: 'One variable has no variation.' };
    r = sxy / Math.sqrt(sxx * syy);
    t = r * Math.sqrt((n - 2) / (1 - r * r));
    zr = 0.5 * Math.log((1 + r) / (1 - r)); se = 1 / Math.sqrt(n - 3); z = zCrit(0.05);
    return {
      test: 'Pearson correlation', n: n, r: r, r2: r * r,
      t: t, df: n - 2, p: pFromT(t, n - 2),
      ci95: [Math.tanh(zr - z * se), Math.tanh(zr + z * se)]
    };
  }

  /** Spearman rank correlation (Pearson on ranks), t approximation for p. */
  function spearman(xRaw, yRaw) {
    var pr = pairs(xRaw, yRaw), x = pr[0], y = pr[1], n = x.length, rx, ry, res;
    if (n < 3) return { error: 'Need at least 3 complete pairs.' };
    rx = rank(x).ranks; ry = rank(y).ranks;
    res = pearson(rx, ry);
    if (res.error) return res;
    return { test: 'Spearman correlation', n: n, rho: res.r, t: res.t, df: res.df, p: res.p };
  }

  /* --------------------------------------------------------- normality --- */

  /** Sample skewness (G1, the bias-corrected form SPSS reports). */
  function skewness(raw) {
    var a = nums(raw), n = a.length, m = mean(a), s = sd(a), i, s3 = 0;
    if (n < 3 || !s) return NaN;
    for (i = 0; i < n; i++) s3 += Math.pow(a[i] - m, 3);
    return (n / ((n - 1) * (n - 2))) * s3 / Math.pow(s, 3);
  }
  /** Sample excess kurtosis (G2, as SPSS reports it). */
  function kurtosis(raw) {
    var a = nums(raw), n = a.length, m = mean(a), s = sd(a), i, s4 = 0;
    if (n < 4 || !s) return NaN;
    for (i = 0; i < n; i++) s4 += Math.pow(a[i] - m, 4);
    return (n * (n + 1) / ((n - 1) * (n - 2) * (n - 3))) * s4 / Math.pow(s, 4) -
           3 * (n - 1) * (n - 1) / ((n - 2) * (n - 3));
  }

  function poly(cc, x) { var r = cc[0], i, p = 1; for (i = 1; i < cc.length; i++) { p *= x; r += cc[i] * p; } return r; }

  /**
   * Shapiro-Wilk test of normality — Royston's AS R94 (1995), the same
   * algorithm R and SPSS use. Valid for 3 <= n <= 5000.
   * Returns {W, p, n}. A small p means the data are NOT normally distributed.
   */
  function shapiroWilk(raw) {
    var x = nums(raw).slice().sort(function (p, q) { return p - q; }), n = x.length;
    if (n < 3) return { error: 'Shapiro-Wilk needs at least 3 values.' };
    if (n > 5000) return { error: 'Shapiro-Wilk is not reliable above 5000 values.' };
    var C1 = [0, 0.221157, -0.147981, -2.071190, 4.434685, -2.706056],
        C2 = [0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633],
        C3 = [0.5440, -0.39978, 0.025054, -6.714e-4],
        C4 = [1.3822, -0.77857, 0.062767, -0.0020322],
        C5 = [-1.5861, -0.31082, -0.083751, 0.0038915],
        C6 = [-0.4803, -0.082676, 0.0030302],
        nn2 = Math.floor(n / 2), a = new Array(nn2), i, an = n;

    if (n === 3) {
      a[0] = Math.sqrt(0.5);
    } else {
      var an25 = an + 0.25, summ2 = 0;
      for (i = 1; i <= nn2; i++) { a[i - 1] = normInv((i - 0.375) / an25); summ2 += a[i - 1] * a[i - 1]; }
      summ2 *= 2;
      var ssumm2 = Math.sqrt(summ2), rsn = 1 / Math.sqrt(an),
          a1 = poly(C1, rsn) - a[0] / ssumm2, i1, a2, fac;
      if (n > 5) {
        i1 = 3;
        a2 = -a[1] / ssumm2 + poly(C2, rsn);
        fac = Math.sqrt((summ2 - 2 * a[0] * a[0] - 2 * a[1] * a[1]) / (1 - 2 * a1 * a1 - 2 * a2 * a2));
      } else {
        i1 = 2; a2 = 0;
        fac = Math.sqrt((summ2 - 2 * a[0] * a[0]) / (1 - 2 * a1 * a1));
      }
      a[0] = a1;
      if (n > 5) a[1] = a2;
      for (i = i1; i <= nn2; i++) a[i - 1] = -a[i - 1] / fac;
    }

    var rng = x[n - 1] - x[0];
    if (rng === 0) return { error: 'All the values are the same, so normality cannot be tested.' };
    var xm = mean(x), ssq = 0, sa = 0;
    for (i = 0; i < n; i++) ssq += (x[i] - xm) * (x[i] - xm);
    for (i = 0; i < nn2; i++) sa += a[i] * (x[n - 1 - i] - x[i]);
    var W = sa * sa / ssq;
    if (W > 1) W = 1;

    var p, y, m, s;
    if (n === 3) {
      p = 1.909859 * (Math.asin(Math.sqrt(W)) - 1.047198);       /* 6/pi * (asin(sqrt(W)) - asin(sqrt(0.75))) */
      if (p < 0) p = 0; if (p > 1) p = 1;
    } else if (n <= 11) {
      var gma = poly([-2.273, 0.459], an);
      m = poly(C3, an); s = Math.exp(poly(C4, an));
      if (gma - Math.log(1 - W) <= 0) return { W: W, p: 0, n: n };
      y = -Math.log(gma - Math.log(1 - W));
      p = 1 - normCdf((y - m) / s);
    } else {
      var xln = Math.log(an);
      m = poly(C5, xln); s = Math.exp(poly(C6, xln));
      y = Math.log(1 - W);
      p = 1 - normCdf((y - m) / s);
    }
    return { W: W, p: p, n: n };
  }

  /**
   * Should this variable be summarised and tested with parametric methods?
   * Combines Shapiro-Wilk with the sample size, because the test is
   * over-sensitive in large samples and under-powered in small ones.
   */
  function normalityAdvice(raw) {
    var sw = shapiroWilk(raw);
    if (sw.error) return { error: sw.error };
    var n = sw.n, sk = skewness(raw), ku = kurtosis(raw), normal, why;
    if (n < 15) {
      normal = sw.p >= 0.05;
      why = normal
        ? 'With only ' + n + ' values the test cannot detect mild departures from normality, so judge the histogram as well.'
        : 'Shapiro-Wilk is significant (p ' + fmtP(sw.p) + '), so the data are not normally distributed.';
    } else if (n > 300) {
      normal = Math.abs(sk) < 1;
      why = 'With ' + n + ' values Shapiro-Wilk flags even trivial departures, so the judgement here rests on the skewness (' +
            fmt(sk, 2) + ') and the histogram.';
    } else {
      normal = sw.p >= 0.05;
      why = normal
        ? 'Shapiro-Wilk is not significant (p ' + fmtP(sw.p) + '), so a normal distribution is a reasonable assumption.'
        : 'Shapiro-Wilk is significant (p ' + fmtP(sw.p) + '), so the data are not normally distributed.';
    }
    return {
      W: sw.W, p: sw.p, n: n, skewness: sk, kurtosis: ku, normal: normal, reason: why,
      summary: normal ? 'mean and standard deviation' : 'median and interquartile range',
      test: normal ? 'the parametric test (t-test / ANOVA)' : 'the non-parametric test (Mann-Whitney / Kruskal-Wallis)'
    };
  }

  /** Points for a normal Q-Q plot: theoretical vs observed quantiles. */
  function qqPoints(raw) {
    var a = nums(raw).slice().sort(function (p, q) { return p - q; }), n = a.length, out = [], i;
    for (i = 0; i < n; i++) out.push({ theoretical: normInv((i + 1 - 0.375) / (n + 0.25)), observed: a[i] });
    return out;
  }

  /* ------------------------------------------------ more paired tests ----- */

  /**
   * Wilcoxon signed-rank test — the non-parametric partner of the paired
   * t-test. Zero differences are dropped (Wilcoxon's own method) and the
   * normal approximation carries a tie correction.
   */
  function wilcoxon(xRaw, yRaw, continuity) {
    var pr = pairs(xRaw, yRaw), x = pr[0], y = pr[1], d = [], i;
    for (i = 0; i < x.length; i++) if (x[i] - y[i] !== 0) d.push(x[i] - y[i]);
    var n = d.length;
    if (n < 1) return { error: 'Every pair is identical, so there is nothing to test.' };
    var r = rank(d.map(Math.abs)), wp = 0, wm = 0;
    for (i = 0; i < n; i++) { if (d[i] > 0) wp += r.ranks[i]; else wm += r.ranks[i]; }
    var T = Math.min(wp, wm),
        mn = n * (n + 1) / 4,
        se = Math.sqrt(n * (n + 1) * (2 * n + 1) / 24 - r.tieCorrection / 48),
        z = se > 0 ? (T - mn) / se : 0;
    if (continuity && se > 0) z = (T - mn + 0.5) / se;
    return {
      test: 'Wilcoxon signed-rank', n: n,
      dropped: x.length - n, wPlus: wp, wMinus: wm, W: T,
      z: z, p: se > 0 ? pFromZ(z) : 1, ties: r.tieCorrection > 0
    };
  }

  /**
   * McNemar's test for a paired 2x2 table (same people before and after).
   * b and c are the discordant pairs. Uses the exact binomial when b+c is
   * small, where the chi-square approximation is unreliable.
   */
  function mcnemar(a, b, c, d) {
    var nd = b + c, i, p, chi;
    if (nd === 0) return { test: "McNemar's", error: 'No one changed, so there is nothing to test.' };
    if (nd < 25) {
      var k = Math.min(b, c), s = 0;
      for (i = 0; i <= k; i++)
        s += Math.exp(logGamma(nd + 1) - logGamma(i + 1) - logGamma(nd - i + 1) + nd * Math.log(0.5));
      p = Math.min(1, 2 * s);
      return { test: "McNemar's (exact)", b: b, c: c, n: a + b + c + d, discordant: nd, p: p, exact: true };
    }
    chi = Math.pow(Math.abs(b - c) - 1, 2) / nd;                 /* Yates-corrected */
    return { test: "McNemar's", b: b, c: c, n: a + b + c + d, discordant: nd,
             chi2: chi, df: 1, p: pFromChi2(chi, 1), exact: false };
  }

  /* -------------------------------------------------------- post-hoc ------ */

  /**
   * All pairwise comparisons with a Bonferroni correction — what to run after
   * a significant ANOVA or Kruskal-Wallis, which say only that the groups
   * differ somewhere.
   */
  function pairwise(names, groups, nonParametric) {
    var out = [], i, j, k = names.length, m = k * (k - 1) / 2;
    for (i = 0; i < k; i++) for (j = i + 1; j < k; j++) {
      var res = nonParametric ? mannWhitney(groups[i], groups[j]) : tTestUnpaired(groups[i], groups[j], true);
      if (res.error) { out.push({ a: names[i], b: names[j], error: res.error }); continue; }
      out.push({
        a: names[i], b: names[j],
        stat: nonParametric ? res.U : res.t,
        p: res.p, pAdj: Math.min(1, res.p * m),
        diff: nonParametric ? (res.median1 - res.median2) : res.diff
      });
    }
    return { comparisons: out, n: m, method: nonParametric ? 'Mann-Whitney with Bonferroni correction' : "Welch's t with Bonferroni correction" };
  }

  /**
   * Chi-square test for linear trend (Cochran-Armitage) across ordered
   * categories — asks whether the proportion rises or falls in step, which an
   * ordinary chi-square cannot.  table: rows = ordered groups, 2 columns.
   */
  function trendTest(table, scores) {
    var k = table.length, i, s = scores || table.map(function (_, i2) { return i2 + 1; }),
        n = 0, r = 0, sumNS = 0, sumNS2 = 0, sumRS = 0;
    for (i = 0; i < k; i++) {
      var ni = table[i][0] + table[i][1], ri = table[i][1];
      n += ni; r += ri;
      sumNS += ni * s[i]; sumNS2 += ni * s[i] * s[i]; sumRS += ri * s[i];
    }
    if (!n || !r || r === n) return { error: 'A trend test needs both outcomes to occur.' };
    var pbar = r / n,
        num = sumRS - pbar * sumNS,
        den = pbar * (1 - pbar) * (sumNS2 - sumNS * sumNS / n);
    if (den <= 0) return { error: 'A trend test needs at least two groups with data.' };
    var chi = num * num / den;
    return { test: 'Chi-square for trend', chi2: chi, df: 1, p: pFromChi2(chi, 1), n: n,
             direction: num > 0 ? 'rising' : 'falling' };
  }

  /* ----------------------------------------- diagnostic accuracy / ROC ---- */

  /** Wilson score interval — behaves near 0% and 100% where the normal
   *  approximation does not. */
  function wilsonCI(k, n) {
    if (!n) return [NaN, NaN];
    var z = zCrit(0.05), p = k / n, d = 1 + z * z / n,
        c = (p + z * z / (2 * n)) / d,
        h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d;
    return [Math.max(0, c - h), Math.min(1, c + h)];
  }

  /** Sensitivity, specificity and the rest from a 2x2 of test vs truth. */
  function diagnostic(tp, fp, fn, tn) {
    var sens = tp + fn ? tp / (tp + fn) : NaN,
        spec = tn + fp ? tn / (tn + fp) : NaN,
        ppv = tp + fp ? tp / (tp + fp) : NaN,
        npv = tn + fn ? tn / (tn + fn) : NaN,
        n = tp + fp + fn + tn;
    return {
      tp: tp, fp: fp, fn: fn, tn: tn, n: n,
      sensitivity: sens, sensCI: wilsonCI(tp, tp + fn),
      specificity: spec, specCI: wilsonCI(tn, tn + fp),
      ppv: ppv, ppvCI: wilsonCI(tp, tp + fp),
      npv: npv, npvCI: wilsonCI(tn, tn + fn),
      accuracy: n ? (tp + tn) / n : NaN, accCI: wilsonCI(tp + tn, n),
      prevalence: n ? (tp + fn) / n : NaN,
      lrPositive: (1 - spec) > 0 ? sens / (1 - spec) : Infinity,
      lrNegative: spec > 0 ? (1 - sens) / spec : Infinity,
      youden: sens + spec - 1
    };
  }

  /**
   * ROC curve for a continuous measurement against a binary outcome.
   * values[i] goes with positive[i] (true/false). higherIsPositive says which
   * direction counts as a positive test.
   * AUC uses the Mann-Whitney identity, which handles ties correctly.
   */
  function roc(values, positive, higherIsPositive) {
    var pos = [], neg = [], i;
    for (i = 0; i < values.length; i++) {
      if (!isNum(values[i]) || positive[i] === null || positive[i] === undefined) continue;
      var v = Number(values[i]) * (higherIsPositive === false ? -1 : 1);
      (positive[i] ? pos : neg).push(v);
    }
    var n1 = pos.length, n2 = neg.length;
    if (!n1 || !n2) return { error: 'Both outcomes must occur to draw an ROC curve.' };
    var r = rank(pos.concat(neg)), R1 = sum(r.ranks.slice(0, n1)),
        U = R1 - n1 * (n1 + 1) / 2, auc = U / (n1 * n2);
    var cuts = pos.concat(neg).slice().sort(function (a, b) { return a - b; })
                 .filter(function (v, j, arr) { return j === 0 || v !== arr[j - 1]; });
    var points = [{ fpr: 1, tpr: 1, cut: -Infinity }], best = null;
    cuts.forEach(function (c) {
      var tp = 0, fp = 0;
      for (i = 0; i < n1; i++) if (pos[i] >= c) tp++;
      for (i = 0; i < n2; i++) if (neg[i] >= c) fp++;
      var tpr = tp / n1, fpr = fp / n2, j = tpr - fpr;
      points.push({ fpr: fpr, tpr: tpr, cut: c * (higherIsPositive === false ? -1 : 1),
                    sensitivity: tpr, specificity: 1 - fpr, youden: j, tp: tp, fp: fp });
      if (!best || j > best.youden) best = points[points.length - 1];
    });
    points.push({ fpr: 0, tpr: 0, cut: Infinity });
    points.sort(function (a, b) { return a.fpr - b.fpr || a.tpr - b.tpr; });
    /* Hanley & McNeil standard error, for the confidence interval */
    var q1 = auc / (2 - auc), q2 = 2 * auc * auc / (1 + auc),
        se = Math.sqrt((auc * (1 - auc) + (n1 - 1) * (q1 - auc * auc) + (n2 - 1) * (q2 - auc * auc)) / (n1 * n2)),
        z = zCrit(0.05);
    return {
      auc: auc, se: se, ci95: [Math.max(0, auc - z * se), Math.min(1, auc + z * se)],
      p: pFromZ((auc - 0.5) / se), n: n1 + n2, nPositive: n1, nNegative: n2,
      points: points, best: best
    };
  }

  /**
   * Accuracy at a cut-off the user chooses, rather than the one the curve
   * happens to optimise. Youden's index maximises sensitivity + specificity
   * treating both as equally important, which is often not the clinical
   * reality — a screening test usually needs sensitivity above all else.
   */
  function diagnosticAtCut(values, positive, cut, higherIsPositive) {
    var tp = 0, fp = 0, fn = 0, tn = 0, i, v, testPos;
    for (i = 0; i < values.length; i++) {
      if (!isNum(values[i]) || positive[i] === null || positive[i] === undefined) continue;
      v = Number(values[i]);
      testPos = (higherIsPositive === false) ? (v <= cut) : (v >= cut);
      if (testPos && positive[i]) tp++;
      else if (testPos && !positive[i]) fp++;
      else if (!testPos && positive[i]) fn++;
      else tn++;
    }
    var d = diagnostic(tp, fp, fn, tn);
    d.cut = cut;
    d.higherIsPositive = higherIsPositive !== false;
    return d;
  }

  /* ------------------------------------------------------- agreement ------ */

  /**
   * Cohen's kappa — agreement between two observers beyond what chance alone
   * would give. A plain percentage agreement flatters a rating where one
   * category dominates; kappa does not.
   * weights: 'none' | 'linear' | 'quadratic' (use a weighted kappa when the
   * categories are ordered, so near-misses count for something).
   */
  function kappa(table, weights) {
    var k = table.length, i, j, n = 0, rowT = [], colT = [];
    for (i = 0; i < k; i++) { rowT[i] = 0; for (j = 0; j < k; j++) { rowT[i] += table[i][j]; n += table[i][j]; } }
    for (j = 0; j < k; j++) { colT[j] = 0; for (i = 0; i < k; i++) colT[j] += table[i][j]; }
    if (!n) return { error: 'No records have both ratings.' };
    if (k < 2) return { error: 'Kappa needs at least two categories.' };
    var w = [], mode = weights || 'none';
    for (i = 0; i < k; i++) {
      w[i] = [];
      for (j = 0; j < k; j++) {
        if (mode === 'linear') w[i][j] = 1 - Math.abs(i - j) / (k - 1);
        else if (mode === 'quadratic') w[i][j] = 1 - Math.pow((i - j) / (k - 1), 2);
        else w[i][j] = (i === j) ? 1 : 0;
      }
    }
    var po = 0, pe = 0;
    for (i = 0; i < k; i++) for (j = 0; j < k; j++) {
      po += w[i][j] * table[i][j] / n;
      pe += w[i][j] * (rowT[i] / n) * (colT[j] / n);
    }
    if (pe === 1) return { error: 'Both observers used only one category, so agreement beyond chance cannot be measured.' };
    var kap = (po - pe) / (1 - pe),
        se = Math.sqrt(po * (1 - po) / (n * (1 - pe) * (1 - pe))),
        z = zCrit(0.05);
    return {
      kappa: kap, po: po, pe: pe, n: n, weights: mode, se: se,
      ci95: [kap - z * se, kap + z * se],
      strength: kap < 0 ? 'worse than chance' : kap < 0.21 ? 'slight' : kap < 0.41 ? 'fair' :
                kap < 0.61 ? 'moderate' : kap < 0.81 ? 'substantial' : 'almost perfect'
    };
  }

  /**
   * Intraclass correlation, two-way random effects, absolute agreement,
   * single measurement — ICC(2,1). This is the one to quote when two observers
   * measure the same subjects and you care whether they give the same number,
   * not merely numbers that rise and fall together.
   * rows: one array per subject, one value per rater.
   */
  function icc(rows) {
    var clean = rows.filter(function (r) { return r.every(isNum); }).map(function (r) { return r.map(Number); });
    var n = clean.length;
    if (n < 2) return { error: 'Need at least 2 subjects measured by every rater.' };
    var k = clean[0].length, i, j;
    if (k < 2) return { error: 'Need at least 2 raters.' };
    var grand = 0;
    for (i = 0; i < n; i++) for (j = 0; j < k; j++) grand += clean[i][j];
    grand /= (n * k);
    var rowM = clean.map(function (r) { return mean(r); }),
        colM = [], ssR = 0, ssC = 0, ssT = 0;
    for (j = 0; j < k; j++) { var c = 0; for (i = 0; i < n; i++) c += clean[i][j]; colM[j] = c / n; }
    for (i = 0; i < n; i++) ssR += k * Math.pow(rowM[i] - grand, 2);
    for (j = 0; j < k; j++) ssC += n * Math.pow(colM[j] - grand, 2);
    for (i = 0; i < n; i++) for (j = 0; j < k; j++) ssT += Math.pow(clean[i][j] - grand, 2);
    var ssE = ssT - ssR - ssC,
        msR = ssR / (n - 1), msC = ssC / (k - 1), msE = ssE / ((n - 1) * (k - 1));
    if (!isFinite(msE) || msE < 0) return { error: 'The measurements do not vary enough to compute agreement.' };
    var denom = msR + (k - 1) * msE + k * (msC - msE) / n;
    if (denom === 0) return { error: 'The measurements do not vary enough to compute agreement.' };
    var val = (msR - msE) / denom;
    /* Confidence interval for absolute agreement (McGraw & Wong 1996, Table 7).
       The simpler consistency interval is wrong here: it ignores the between-
       rater term and comes out too narrow. */
    var f = msR / msE, df1 = n - 1, df2 = (n - 1) * (k - 1),
        a = k * val / (n * (1 - val)),
        b = 1 + k * val * (n - 1) / (n * (1 - val)),
        v = Math.pow(a * msC + b * msE, 2) /
            (Math.pow(a * msC, 2) / (k - 1) + Math.pow(b * msE, 2) / ((n - 1) * (k - 1))),
        fL = fCrit(0.025, n - 1, v),
        fU = fCrit(0.025, v, n - 1),
        lo = n * (msR - fL * msE) / (fL * (k * msC + (k * n - k - n) * msE) + n * msR),
        hi = n * (fU * msR - msE) / (k * msC + (k * n - k - n) * msE + n * fU * msR);
    if (!isFinite(lo)) lo = NaN;
    if (!isFinite(hi)) hi = NaN;
    return {
      icc: val, n: n, k: k, f: f, df1: df1, df2: df2, p: pFromF(f, df1, df2),
      ci95: [lo, hi],
      strength: val < 0.5 ? 'poor' : val < 0.75 ? 'moderate' : val < 0.9 ? 'good' : 'excellent'
    };
  }
  /** Upper-tail F quantile, by bisection on the CDF. */
  function fCrit(alpha, d1, d2) {
    var lo = 0, hi = 1e6, mid, target = 1 - alpha, i;
    for (i = 0; i < 300; i++) { mid = (lo + hi) / 2; if (fCdf(mid, d1, d2) < target) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  /**
   * Bland-Altman: how far apart two methods are, across the measuring range.
   * A high correlation between two methods says nothing about whether they
   * agree — this does.
   */
  function blandAltman(xRaw, yRaw) {
    var pr = pairs(xRaw, yRaw), x = pr[0], y = pr[1], n = x.length, i,
        diff = [], avg = [];
    if (n < 3) return { error: 'Need at least 3 complete pairs.' };
    for (i = 0; i < n; i++) { diff.push(x[i] - y[i]); avg.push((x[i] + y[i]) / 2); }
    var bias = mean(diff), s = sd(diff),
        lower = bias - 1.96 * s, upper = bias + 1.96 * s,
        seBias = s / Math.sqrt(n), seLimit = Math.sqrt(3 * s * s / n),
        t = tCrit(0.05, n - 1),
        rel = pearson(avg, diff);
    return {
      n: n, bias: bias, sdDiff: s,
      biasCI: [bias - t * seBias, bias + t * seBias],
      lower: lower, lowerCI: [lower - t * seLimit, lower + t * seLimit],
      upper: upper, upperCI: [upper - t * seLimit, upper + t * seLimit],
      points: avg.map(function (a, i2) { return { mean: a, diff: diff[i2] }; }),
      /* a slope here means the gap changes with the size of the measurement */
      trend: rel.error ? null : { r: rel.r, p: rel.p }
    };
  }

  /* --------------------------------------- three or more time points ------ */

  /**
   * One-way repeated-measures ANOVA (the same subjects measured k times),
   * with the Greenhouse-Geisser correction, which matters because the
   * uncorrected test is too liberal whenever sphericity does not hold.
   * rows: one array per subject, one value per time point.
   */
  function repeatedAnova(rows) {
    var clean = rows.filter(function (r) { return r.every(isNum); }).map(function (r) { return r.map(Number); });
    var n = clean.length;
    if (n < 2) return { error: 'Need at least 2 subjects with every time point recorded.' };
    var k = clean[0].length, i, j;
    if (k < 3) return { error: 'Use the paired comparison for two time points.' };
    var grand = 0;
    for (i = 0; i < n; i++) for (j = 0; j < k; j++) grand += clean[i][j];
    grand /= (n * k);
    var rowM = clean.map(mean), colM = [], ssS = 0, ssC = 0, ssT = 0;
    for (j = 0; j < k; j++) { var c = 0; for (i = 0; i < n; i++) c += clean[i][j]; colM[j] = c / n; }
    for (i = 0; i < n; i++) ssS += k * Math.pow(rowM[i] - grand, 2);
    for (j = 0; j < k; j++) ssC += n * Math.pow(colM[j] - grand, 2);
    for (i = 0; i < n; i++) for (j = 0; j < k; j++) ssT += Math.pow(clean[i][j] - grand, 2);
    var ssE = ssT - ssS - ssC,
        dfC = k - 1, dfE = (n - 1) * (k - 1),
        msC = ssC / dfC, msE = ssE / dfE, F = msC / msE;
    /* Greenhouse-Geisser epsilon from the covariance matrix of the time points */
    var S = [], a, b;
    for (a = 0; a < k; a++) {
      S[a] = [];
      for (b = 0; b < k; b++) {
        var s2 = 0;
        for (i = 0; i < n; i++) s2 += (clean[i][a] - colM[a]) * (clean[i][b] - colM[b]);
        S[a][b] = s2 / (n - 1);
      }
    }
    var sBar = 0, rowBar = [], i2;
    for (a = 0; a < k; a++) { var rs = 0; for (b = 0; b < k; b++) rs += S[a][b]; rowBar[a] = rs / k; sBar += rs; }
    sBar /= (k * k);
    var dBar = 0, sumSq = 0;
    for (a = 0; a < k; a++) dBar += S[a][a];
    dBar /= k;
    for (a = 0; a < k; a++) for (b = 0; b < k; b++) sumSq += S[a][b] * S[a][b];
    var rowSq = 0;
    for (a = 0; a < k; a++) rowSq += rowBar[a] * rowBar[a];
    var num = k * k * Math.pow(dBar - sBar, 2),
        den = (k - 1) * (sumSq - 2 * k * rowSq + k * k * sBar * sBar),
        eps = den > 0 ? num / den : 1;
    if (!(eps > 0)) eps = 1;
    if (eps > 1) eps = 1;
    var lowerBound = 1 / (k - 1);
    if (eps < lowerBound) eps = lowerBound;
    return {
      test: 'Repeated-measures ANOVA', n: n, k: k,
      F: F, df1: dfC, df2: dfE, p: pFromF(F, dfC, dfE),
      epsilon: eps,
      dfGG1: dfC * eps, dfGG2: dfE * eps, pGG: pFromF(F, dfC * eps, dfE * eps),
      means: colM,
      partialEtaSq: ssC / (ssC + ssE)
    };
  }

  /** Friedman test — the non-parametric partner of repeated-measures ANOVA. */
  function friedman(rows) {
    var clean = rows.filter(function (r) { return r.every(isNum); }).map(function (r) { return r.map(Number); });
    var n = clean.length;
    if (n < 2) return { error: 'Need at least 2 subjects with every time point recorded.' };
    var k = clean[0].length, i, j;
    if (k < 3) return { error: 'Use the paired comparison for two time points.' };
    var colR = [], tieSum = 0;
    for (j = 0; j < k; j++) colR[j] = 0;
    for (i = 0; i < n; i++) {
      var r = rank(clean[i]);
      for (j = 0; j < k; j++) colR[j] += r.ranks[j];
      tieSum += r.tieCorrection;
    }
    var stat = 0;
    for (j = 0; j < k; j++) stat += colR[j] * colR[j];
    stat = 12 / (n * k * (k + 1)) * stat - 3 * n * (k + 1);
    var denom = 1 - tieSum / (n * (k * k * k - k));
    if (denom > 0) stat = stat / denom;
    return {
      test: 'Friedman', n: n, k: k, chi2: stat, df: k - 1,
      p: pFromChi2(stat, k - 1),
      medians: (function () {
        var out = [], col;
        for (j = 0; j < k; j++) { col = clean.map(function (r) { return r[j]; }); out.push(median(col)); }
        return out;
      })(),
      ties: tieSum > 0
    };
  }

  /* ------------------------------------------------------ reliability ----- */

  /**
   * Cronbach's alpha — how consistently a set of questionnaire items measure
   * the same thing. Also reports what alpha would become if each item were
   * dropped, which is how a weak item is identified.
   * rows: one array per respondent, one value per item.
   */
  function cronbach(rows) {
    var clean = rows.filter(function (r) { return r.every(isNum); }).map(function (r) { return r.map(Number); });
    var n = clean.length;
    if (n < 2) return { error: 'Need at least 2 complete responses.' };
    var k = clean[0].length, i, j;
    if (k < 2) return { error: "Cronbach's alpha needs at least 2 items." };
    /* Local loop counters. Reusing the outer i/j here silently ended the
       caller's loop after one pass, so only the first item was ever reported. */
    function alphaOf(cols) {
      var m = cols.length;
      if (m < 2) return NaN;
      var itemVar = 0, totals = [], t, a, b;
      for (a = 0; a < n; a++) { t = 0; for (b = 0; b < m; b++) t += clean[a][cols[b]]; totals.push(t); }
      for (b = 0; b < m; b++) itemVar += variance(clean.map(function (r) { return r[cols[b]]; }));
      var totVar = variance(totals);
      if (!totVar) return NaN;
      return m / (m - 1) * (1 - itemVar / totVar);
    }
    var all = [];
    for (j = 0; j < k; j++) all.push(j);
    var alpha = alphaOf(all), items = [];
    for (j = 0; j < k; j++) {
      var rest = all.filter(function (x) { return x !== j; });
      var restTotals = clean.map(function (r) {
        var t = 0; for (var q = 0; q < rest.length; q++) t += r[rest[q]]; return t;
      });
      var corr = pearson(clean.map(function (r) { return r[j]; }), restTotals);
      items.push({
        index: j,
        itemTotal: corr.error ? NaN : corr.r,     /* corrected item-total correlation */
        alphaIfDropped: alphaOf(rest)
      });
    }
    return {
      alpha: alpha, n: n, k: k, items: items,
      strength: alpha < 0.5 ? 'unacceptable' : alpha < 0.6 ? 'poor' : alpha < 0.7 ? 'questionable' :
                alpha < 0.8 ? 'acceptable' : alpha < 0.9 ? 'good' : 'excellent'
    };
  }

  /* ---------------------------------------------------- class intervals --- */

  /**
   * Equal-width class intervals for a continuous variable — the frequency
   * distribution table every dissertation opens with.
   * Returns the class edges and labels; width 0 asks for an automatic choice.
   */
  function classIntervals(raw, width, start) {
    var a = nums(raw);
    if (!a.length) return { error: 'No values to group.' };
    var lo = Math.min.apply(null, a), hi = Math.max.apply(null, a), i;
    if (!width || width <= 0) {
      var k = Math.max(4, Math.min(10, Math.ceil(Math.sqrt(a.length))));
      width = niceWidth((hi - lo) / k);
    }
    if (start === undefined || start === null || start === '') start = Math.floor(lo / width) * width;
    var edges = [], labels = [], counts = [], e = start, dp = decimalsOf(width);
    /* Keep adding edges until the last one is strictly above the largest value.
       Stopping at <= hi leaves the top values with no class of their own, and
       they then get clamped into the last class — which is labelled as if it
       did not contain them. */
    edges.push(Number(e.toFixed(10)));
    while (edges[edges.length - 1] <= hi + 1e-9) {
      e += width;
      edges.push(Number(e.toFixed(10)));
      if (edges.length > 10000) break;                 /* guard against a silly width */
    }
    for (i = 0; i < edges.length - 1; i++) {
      var upper = edges[i + 1] - (dp === 0 ? 1 : Math.pow(10, -dp));
      labels.push(dp === 0 ? (edges[i] + ' - ' + upper.toFixed(0))
                           : (edges[i].toFixed(dp) + ' - ' + upper.toFixed(dp)));
      counts.push(0);
    }
    for (i = 0; i < a.length; i++) {
      var idx = Math.floor((a[i] - start) / width);
      if (idx < 0) idx = 0;
      if (idx > counts.length - 1) idx = counts.length - 1;
      counts[idx]++;
    }
    var total = a.length;
    return {
      width: width, start: start, edges: edges,
      rows: labels.map(function (l, j) {
        return { value: l, n: counts[j], pct: total ? counts[j] * 100 / total : 0,
                 from: edges[j], to: edges[j + 1] };
      }),
      total: total, missing: raw.length - total
    };
  }
  function niceWidth(w) {
    if (!(w > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(w) / Math.LN10)), n = w / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }
  function decimalsOf(w) {
    var s = String(w); if (s.indexOf('e') >= 0) return 6;
    var dot = s.indexOf('.'); return dot < 0 ? 0 : Math.min(4, s.length - dot - 1);
  }

  /* ---------------------------------------------------------- formatting -- */

  function fmtP(p) {
    if (p === null || p === undefined || isNaN(p)) return '—';
    if (p < 0.001) return '< 0.001';
    return p.toFixed(3);
  }
  function fmt(v, dp) {
    if (v === null || v === undefined || isNaN(v) || !isFinite(v)) return '—';
    return Number(v).toFixed(dp === undefined ? 2 : dp);
  }
  /** Plain-language verdict, deliberately cautious. */
  function verdict(p, alpha) {
    var a = alpha || 0.05;
    if (isNaN(p)) return 'Could not be calculated.';
    return p < a
      ? 'Statistically significant at the ' + (a * 100) + '% level (p ' + fmtP(p) + '). ' +
        'Significance is not the same as clinical importance — report the size of the difference too.'
      : 'Not statistically significant (p ' + fmtP(p) + '). ' +
        'This does not prove there is no difference; the study may simply be too small to detect one.';
  }

  return {
    /* utilities */
    isNum: isNum, nums: nums, pairs: pairs, sum: sum, mean: mean,
    variance: variance, sd: sd, quantile: quantile, median: median, rank: rank,
    /* distributions */
    logGamma: logGamma, gammaP: gammaP, betaI: betaI,
    normCdf: normCdf, normInv: normInv, tCdf: tCdf, chi2Cdf: chi2Cdf, fCdf: fCdf,
    zCrit: zCrit, tCrit: tCrit,
    pFromZ: pFromZ, pFromT: pFromT, pFromChi2: pFromChi2, pFromF: pFromF,
    /* descriptives */
    describe: describe, frequency: frequency, classIntervals: classIntervals,
    /* normality */
    skewness: skewness, kurtosis: kurtosis, shapiroWilk: shapiroWilk,
    normalityAdvice: normalityAdvice, qqPoints: qqPoints,
    /* tests */
    chiSquare: chiSquare, fisherExact: fisherExact, riskMeasures: riskMeasures,
    trendTest: trendTest,
    tTestUnpaired: tTestUnpaired, tTestPaired: tTestPaired, anova: anova,
    mannWhitney: mannWhitney, kruskal: kruskal, wilcoxon: wilcoxon, mcnemar: mcnemar,
    pairwise: pairwise,
    pearson: pearson, spearman: spearman,
    /* diagnostic accuracy */
    wilsonCI: wilsonCI, diagnostic: diagnostic, diagnosticAtCut: diagnosticAtCut, roc: roc,
    /* agreement, repeated measures, reliability */
    kappa: kappa, icc: icc, fCrit: fCrit, blandAltman: blandAltman,
    repeatedAnova: repeatedAnova, friedman: friedman, cronbach: cronbach,
    /* formatting */
    fmt: fmt, fmtP: fmtP, verdict: verdict
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = HSStats;
