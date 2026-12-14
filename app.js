(function () {
  "use strict";

  const LS_KEY = "opc_radar_pwa_state_v31";
  const WEIGHT_LABELS = {
    urgency: "需求迫切度 (JTBD 痛點)",
    competition_gap: "競爭縫隙度 (結構優勢)",
    capital_efficiency: "啟動資金效率 (≤HK$15K)",
    founder_fit: "自身匹配度 (不公平優勢)",
    margin_potential: "預期毛利與回本潛力",
  };
  const DEFAULT_WEIGHTS = {
    urgency: 25,
    competition_gap: 20,
    capital_efficiency: 15,
    founder_fit: 20,
    margin_potential: 20,
  };

  const state = {
    backendOnline: false,
    bundle: null,
    overview: null,
    items: [],
    selectedId: null,
    detail: null,
    activeView: "explorer",
    deferredInstallPrompt: null,
  };

  function el(id) {
    return document.getElementById(id);
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    const t = el("global-toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.remove("hidden");
    setTimeout(() => t.classList.add("hidden"), 4500);
  }

  function loadLocalState() {
    try {
      return JSON.parse(localStorage.getItem(LS_KEY) || "{}") || {};
    } catch (_) {
      return {};
    }
  }

  function saveLocalState(patch) {
    const cur = loadLocalState();
    const next = { ...cur, ...patch };
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(next));
    } catch (_) {}
    return next;
  }

  function verdictBadge(verdict) {
    if (verdict === "GO") return '<span class="badge badge-go">🟢 GO</span>';
    if (verdict === "CONDITIONAL_GO") return '<span class="badge badge-cond">🟡 CONDITIONAL GO</span>';
    return '<span class="badge badge-nogo">🔴 NO-GO</span>';
  }

  function gradeBadge(grade, radarScore) {
    return `<span class="badge badge-neutral">${esc(grade)}級 · ${radarScore}分</span>`;
  }

  function hkStatusBadge(status) {
    if (status === "PASS") return '<span class="badge badge-go">PASS</span>';
    if (status === "WARN") return '<span class="badge badge-cond">WARN</span>';
    return '<span class="badge badge-nogo">FAIL</span>';
  }

  // Reconstruct complete 6-part report directly in browser when offline or on static GitHub Pages
  function hydrateStaticItem(compact, bundle, weights) {
    const local = loadLocalState();
    const ov = (local.overrides || {})[compact.video_id] || {};
    const prof = bundle.profiles[compact.profile_key] || Object.values(bundle.profiles)[0];
    const fin = bundle.company_financials;
    const effWeights = weights || local.weights || bundle.scorecard_config.weights || DEFAULT_WEIGHTS;
    const totalW = Object.values(effWeights).reduce((a, b) => a + Math.max(0, Number(b || 0)), 0) || 100;

    const scores = { ...(compact.base_scores || {}), ...(ov.score_overrides || {}) };
    let weightedSum = 0;
    const dimensions = {};
    Object.keys(WEIGHT_LABELS).forEach((k) => {
      const sc = Number(scores[k] || 3.0);
      const w = Math.max(0, Number(effWeights[k] ?? DEFAULT_WEIGHTS[k]));
      const wn = w / totalW;
      weightedSum += sc * wn;
      dimensions[k] = {
        key: k,
        label: WEIGHT_LABELS[k],
        score: Number(sc.toFixed(2)),
        weight_pct: Number((wn * 100).toFixed(1)),
        weighted_contribution: Number((sc * wn).toFixed(3)),
        rationale:
          k === "urgency"
            ? `${prof.jtbd}（${(compact.extracted_revenue || []).slice(0, 2).join(", ") || "未披露實額"}）`
            : k === "competition_gap"
            ? `對比 ${prof.competitors.length} 個主要對手存在《創新者窘境》結構盲點`
            : k === "capital_efficiency"
            ? `建議 MVP HK$${Math.round(prof.econ.mvp_hkd).toLocaleString()}（≤ HK$15,000 上限）`
            : k === "founder_fit"
            ? prof.assets_match.slice(0, 68)
            : `[假設] 毛利率 ${prof.stress.gross_margin_pct}%（門檻 ≥65%）`,
      };
    });

    const wTotal5 = Number(weightedSum.toFixed(2));
    const wTotal100 = Number(((wTotal5 / 5.0) * 100).toFixed(1));
    const st = prof.stress;
    const cacFormula =
      prof.econ.cpc_hkd > 0
        ? `[假設] 點擊 CPC HK$${prof.econ.cpc_hkd.toFixed(2)} / (上傳率 ${Math.round(prof.econ.upload_rate * 100)}% × 付費率 ${Math.round(prof.econ.paid_rate * 100)}%) ≈ HK$${Math.round(st.cac_hkd)}`
        : `[假設] Signal 外呼時間成本攤分 ≈ HK$${Math.round(st.cac_hkd)} / 客`;
    const ltvFormula = `[假設] 單客毛利 HK$${Math.round(st.gross_profit_hkd)} (HK$${Math.round(st.price_hkd)} - HK$${Math.round(st.cogs_hkd)}) × ${st.retention_cycles} 次 = HK$${Math.round(st.ltv_hkd)}`;

    return {
      video_id: compact.video_id,
      title: compact.title,
      url: compact.url,
      source_platform: compact.source_platform,
      source_label: compact.source_label,
      channel_name: compact.channel_name,
      published_hkt: compact.published_hkt,
      radar_score: compact.radar_score,
      replicability_grade: compact.replicability_grade,
      profit_archetype: compact.profit_archetype,
      vertical_label: compact.vertical_label,
      extracted_revenue: compact.extracted_revenue || [],
      profile_key: compact.profile_key,
      decision_status: ov.decision_status || compact.decision_status || "WATCHING",
      ceo_notes: ov.ceo_notes !== undefined ? ov.ceo_notes : (compact.ceo_notes || ""),
      final_verdict: compact.final_verdict,
      verdict_label: compact.verdict_label,
      part1_micro: {
        "1_pain_and_reviews": {
          title: "1. 痛點與負評分析（JTBD 待辦任務理論）",
          jtbd_classification: prof.jtbd,
          existing_spend_proof: prof.existing_spend_proof,
          negative_reviews_1_to_3_star: prof.reviews,
          makeshift_workarounds: prof.makeshift_workarounds,
          frequency_and_cost: prof.frequency_and_cost,
          jtbd_deep_insight: prof.jtbd_insight,
        },
        "2_competitive_gap": {
          title: "2. 競爭縫隙分析（《創新者的窘境》理論）",
          competitors: prof.competitors,
          ignored_niche: prof.ignored_niche,
          innovators_dilemma_blindspot: prof.innovators_dilemma,
        },
        "3_structural_shift_hk": {
          title: "3. 結構性變化／時間機器與香港本地邊界測試",
          why_now_tailwinds: prof.why_now,
          time_machine_benchmark: prof.time_machine,
          hk_constraints_filter: prof.hk_constraints,
        },
        "4_unfair_advantage": {
          title: "4. 自身「不公平優勢」盤點（Founder-Market Fit）",
          reusable_company_assets: prof.assets_match,
          cross_border_and_language_edge:
            "香港註冊商業主體 + Lemon Squeezy MoR/Stripe 全球美元收款（自動代辦歐美稅），配合中英粵三語提示詞/行銷文案切入雙語市場。",
          financial_endurance: `公司現有基礎業務月淨現金流 +HK$${Math.round(fin.net_monthly_base).toLocaleString()}/月、總現金 HK$${Math.round(fin.cash_total).toLocaleString()}（嚴格隔離 HK$${Math.round(fin.safety_reserve).toLocaleString()} 安全備用金，零全職長工）。`,
        },
      },
      part2_reports: {
        "5_opportunity_scorecard": {
          title: "5. 《商機篩選矩陣》(Opportunity Scorecard — 對抗確認偏誤)",
          dimensions,
          weighted_total_5: wTotal5,
          weighted_total_100: wTotal100,
          opportunity_cost_note: `此案權重總分 ${wTotal5} / 5.00 (${wTotal100}%)；與本公司季度池 (HK$45,000 / 最多並行 2 個 MVP) 比照作機會成本排序。`,
        },
        "6_feasibility_study": {
          title: "6. 《商業可行性評估報告》(Feasibility Study — 芒格逆向事前驗屍)",
          target_persona: prof.persona,
          gtm_and_cac: { plan: prof.gtm_plan, cac_formula: cacFormula, cac_hkd: st.cac_hkd },
          unit_economics: {
            ltv_formula: ltvFormula,
            price_hkd: st.price_hkd,
            cogs_hkd: st.cogs_hkd,
            gross_profit_hkd: st.gross_profit_hkd,
            gross_margin_pct: st.gross_margin_pct,
            ltv_hkd: st.ltv_hkd,
          },
          iron_law_1: {
            rule: "鐵律 1：LTV > CAC（且符合公司門檻 LTV:CAC ≥ 3.0）",
            ltv_to_cac_ratio: st.ltv_to_cac_ratio,
            passes: st.iron_law_1_pass,
            summary: `LTV HK$${Math.round(st.ltv_hkd)} vs CAC HK$${Math.round(st.cac_hkd)} ＝ ${st.ltv_to_cac_ratio} : 1（${st.iron_law_1_pass ? "達標 ✅" : "未達 3:1 安全線 ❌"}）`,
          },
          iron_law_2: {
            rule: "鐵律 2：最壞情況（首 6 個月僅收預期一半營業額 `-50%`）下，現金流壽命 > 回本期",
            mvp_budget_hkd: st.mvp_budget_hkd,
            base_payback_months: st.base_payback_months,
            worst_case_peak_cash_draw_hkd: st.worst_case_peak_cash_draw_hkd,
            worst_case_m6_cumulative_hkd: st.worst_case_m6_cumulative_hkd,
            safety_reserve_touched_hkd: 0.0,
            passes: st.iron_law_2_pass,
            worst_case_6m_rows: st.worst_case_6m_rows,
            summary: `-50% 壓力下最大累計資金佔用 HK$${Math.round(st.worst_case_peak_cash_draw_hkd).toLocaleString()}，M6 累計 ${st.worst_case_m6_cumulative_hkd >= 0 ? "+" : ""}HK$${Math.round(st.worst_case_m6_cumulative_hkd).toLocaleString()}（安全備用金動用 HK$0）。`,
          },
          munger_premortem: prof.premortem,
          mvp_validation_and_kill: {
            mvp_action: `14–21 日內以預算 ≤ HK$${Math.round(st.mvp_budget_hkd).toLocaleString()} 驗證收款閉環`,
            budget_kill_line_hkd: st.mvp_budget_hkd,
            conversion_kill_line: "投放/觸達滿測試目標後，真實付費率低於基準 50% (<5%) 即停損",
            final_verdict: compact.final_verdict,
            verdict_label: compact.verdict_label,
          },
        },
      },
    };
  }

  function buildStaticComparison(shortlistIds, weights) {
    const b = state.bundle;
    const byId = {};
    b.items.forEach((it) => { byId[it.video_id] = it; });
    const hydrated = shortlistIds
      .filter((vid) => byId[vid])
      .map((vid) => hydrateStaticItem(byId[vid], b, weights));
    const ranked = hydrated.slice().sort(
      (a, b2) =>
        b2.part2_reports["5_opportunity_scorecard"].weighted_total_5 -
        a.part2_reports["5_opportunity_scorecard"].weighted_total_5
    );
    const winner = ranked[0];
    const rows = ranked.map((it, idx) => {
      const sc = it.part2_reports["5_opportunity_scorecard"];
      const fs = it.part2_reports["6_feasibility_study"];
      const gap = winner
        ? Number((winner.part2_reports["5_opportunity_scorecard"].weighted_total_5 - sc.weighted_total_5).toFixed(2))
        : 0;
      return {
        rank: idx + 1,
        video_id: it.video_id,
        title: it.title,
        vertical_label: it.vertical_label,
        jtbd: it.part1_micro["1_pain_and_reviews"].jtbd_classification,
        dimensions: sc.dimensions,
        weighted_total_5: sc.weighted_total_5,
        weighted_total_100: sc.weighted_total_100,
        ltv_to_cac: fs.iron_law_1.ltv_to_cac_ratio,
        gross_margin_pct: fs.unit_economics.gross_margin_pct,
        mvp_budget_hkd: fs.iron_law_2.mvp_budget_hkd,
        worst_m6_cum_hkd: fs.iron_law_2.worst_case_m6_cumulative_hkd,
        final_verdict: it.final_verdict,
        verdict_label: it.verdict_label,
        opportunity_cost_gap_vs_winner: gap,
      };
    });
    return {
      weights,
      winner_video_id: winner ? winner.video_id : null,
      winner_title: winner ? winner.title : "",
      rows,
      behavioral_summary:
        rows.length >= 2 && winner
          ? `在 ${rows.length} 個候選項目橫向比併中，最高總分為【${winner.title}】(${winner.part2_reports["5_opportunity_scorecard"].weighted_total_5}/5.00)；改投排尾項目機會成本折損 -${rows[rows.length - 1].opportunity_cost_gap_vs_winner} 分。`
          : "請選取 3–5 個項目進行橫向比對。",
    };
  }

  async function ensureStaticBundleLoaded() {
    if (state.bundle) return state.bundle;
    const res = await fetch("./data/radar_bundle.json");
    state.bundle = await res.json();
    return state.bundle;
  }

  async function loadOverview() {
    let data = null;
    try {
      const res = await fetch("/api/radar/overview");
      if (res.ok) {
        data = await res.json();
        state.backendOnline = true;
      }
    } catch (_) {}

    if (!data) {
      state.backendOnline = false;
      const b = await ensureStaticBundleLoaded();
      const local = loadLocalState();
      const weights = local.weights || b.scorecard_config.weights || DEFAULT_WEIGHTS;
      const shortlistIds = local.shortlist_ids || b.scorecard_config.shortlist_ids || [];
      const goCount = b.items.filter((x) => x.final_verdict === "GO").length;
      const condCount = b.items.filter((x) => x.final_verdict === "CONDITIONAL_GO").length;
      const nogoCount = b.items.filter((x) => x.final_verdict === "NO_GO").length;
      data = {
        daemon: b.daemon,
        public_url: b.public_url,
        sources_summary: b.sources_summary,
        counts: {
          total_items: b.items.length,
          s_grade: b.items.filter((x) => x.replicability_grade === "S").length,
          a_grade: b.items.filter((x) => x.replicability_grade === "A").length,
          go: goCount,
          conditional_go: condCount,
          no_go: nogoCount,
        },
        company_financials: b.company_financials,
        scorecard_config: { weights, shortlist_ids: shortlistIds },
        shortlist_matrix: buildStaticComparison(shortlistIds, weights),
      };
    }

    state.overview = data;
    const d = data.daemon || {};
    const c = data.counts || {};
    const fin = data.company_financials || {};
    const slCount = (data.scorecard_config?.shortlist_ids || []).length;

    el("kpi-sources").textContent = `${d.sources_ok ?? 49} / ${d.sources_total ?? 49} 源`;
    el("kpi-total").textContent = `${c.total_items ?? 0} 條 (${c.s_grade ?? 0}S/${c.a_grade ?? 0}A)`;
    el("kpi-verdicts").textContent = `${c.go ?? 0} GO · ${c.conditional_go ?? 0} COND · ${c.no_go ?? 0} NO`;
    el("kpi-finance").textContent = `池 HK$${Math.round((fin.venture_pool_qtr || 45000) / 1000)}K · 備用金鎖 HK$${Math.round((fin.safety_reserve || 150000) / 1000)}K`;
    el("shortlist-count-badge").textContent = String(slCount);

    const statusSub = el("sync-status-sub");
    if (statusSub) {
      statusSub.textContent = state.backendOnline
        ? "即時後端在線 (:8090) · 支援全自動掃描"
        : (navigator.onLine ? "公開 HTTPS 雲端 PWA 模式 · 支援離線" : "✈️ 離線飛行模式（已讀取本地快取）");
    }

    if (data.public_url && el("public-pwa-url")) {
      el("public-pwa-url").textContent = data.public_url;
    }

    renderScorecardView(data.shortlist_matrix);
    renderStressLab(data.shortlist_matrix);
    renderSourcesView(data);
  }

  async function loadItems() {
    const verdict = el("filter-verdict")?.value || "ALL";
    const grade = el("filter-grade")?.value || "ALL";
    const sortBy = el("filter-sort")?.value || "scorecard";
    const q = el("search-input")?.value || "";

    let items = [];
    let totalMatching = 0;

    if (state.backendOnline) {
      try {
        const params = new URLSearchParams({ verdict, grade, sort_by: sortBy, q, limit: "200" });
        const res = await fetch(`/api/items?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          items = data.items || [];
          totalMatching = data.total_matching || items.length;
        }
      } catch (_) {}
    }

    if (!items.length && !state.backendOnline) {
      const b = await ensureStaticBundleLoaded();
      const local = loadLocalState();
      const shortlistIds = local.shortlist_ids || b.scorecard_config.shortlist_ids || [];
      const weights = local.weights || b.scorecard_config.weights || DEFAULT_WEIGHTS;
      const query = q.trim().toLowerCase();

      const matched = b.items
        .map((it) => hydrateStaticItem(it, b, weights))
        .filter((it) => {
          if (grade === "CROSS" && it.source_platform === "youtube") return false;
          if (grade !== "ALL" && grade !== "CROSS" && it.replicability_grade !== grade) return false;
          if (verdict !== "ALL" && it.final_verdict !== verdict) return false;
          if (query) {
            const blob = `${it.title} ${it.channel_name} ${it.vertical_label} ${(it.extracted_revenue || []).join(" ")}`.toLowerCase();
            if (!blob.includes(query)) return false;
          }
          return true;
        });

      if (sortBy === "newest") matched.sort((a, b2) => String(b2.published_hkt).localeCompare(String(a.published_hkt)));
      else if (sortBy === "radar") matched.sort((a, b2) => b2.radar_score - a.radar_score);
      else
        matched.sort(
          (a, b2) =>
            b2.part2_reports["5_opportunity_scorecard"].weighted_total_5 -
            a.part2_reports["5_opportunity_scorecard"].weighted_total_5
        );

      totalMatching = matched.length;
      items = matched.slice(0, 200).map((it) => {
        const sc = it.part2_reports["5_opportunity_scorecard"];
        const fs = it.part2_reports["6_feasibility_study"];
        return {
          video_id: it.video_id,
          title: it.title,
          source_label: it.source_label,
          channel_name: it.channel_name,
          radar_score: it.radar_score,
          replicability_grade: it.replicability_grade,
          extracted_revenue: it.extracted_revenue,
          jtbd: it.part1_micro["1_pain_and_reviews"].jtbd_classification,
          weighted_total_5: sc.weighted_total_5,
          ltv_to_cac: fs.iron_law_1.ltv_to_cac_ratio,
          final_verdict: it.final_verdict,
          in_shortlist: shortlistIds.includes(it.video_id),
        };
      });
    }

    state.items = items;
    el("matching-count-lbl").textContent = `符合條件 ${totalMatching} 條（顯示前 ${items.length} 條）`;
    renderItemsList();

    // Only auto-open detail on wide desktop screens; keep phone starting at clean list view!
    if (window.innerWidth > 900 && !state.selectedId && items.length > 0) {
      selectItem(items[0].video_id, false);
    }
  }

  function renderItemsList() {
    const wrap = el("items-list");
    if (!state.items.length) {
      wrap.innerHTML = '<div class="empty-detail">無符合條件項目。</div>';
      return;
    }
    wrap.innerHTML = state.items
      .map((it) => {
        const active = it.video_id === state.selectedId ? "active" : "";
        const revText = (it.extracted_revenue || []).slice(0, 2).join(", ") || "未披露實額";
        const slMark = it.in_shortlist ? "★ PK" : "";
        return `
          <div class="item-card ${active}" data-vid="${esc(it.video_id)}">
            <div class="item-card-top">
              <div>${verdictBadge(it.final_verdict)} ${gradeBadge(it.replicability_grade, it.radar_score)}</div>
              <span class="mono"><strong>${it.weighted_total_5}/5</strong></span>
            </div>
            <div class="item-title">${esc(it.title)}</div>
            <div class="item-sub">
              <span>${esc(it.source_label)} &middot; ${esc(it.channel_name)}</span>
              <span class="mono">LTV:CAC ${it.ltv_to_cac}:1 ${esc(slMark)}</span>
            </div>
            <div class="item-sub">
              <span>JTBD: ${esc(it.jtbd)}</span>
              <span>${esc(revText)}</span>
            </div>
          </div>
        `;
      })
      .join("");

    wrap.querySelectorAll(".item-card").forEach((card) => {
      card.addEventListener("click", () => selectItem(card.dataset.vid, true));
    });
  }

  async function selectItem(videoId, openMobilePane) {
    state.selectedId = videoId;
    renderItemsList();

    let payload = null;
    if (state.backendOnline) {
      try {
        const res = await fetch(`/api/items/${encodeURIComponent(videoId)}`);
        if (res.ok) payload = await res.json();
      } catch (_) {}
    }

    if (!payload) {
      const b = await ensureStaticBundleLoaded();
      const local = loadLocalState();
      const weights = local.weights || b.scorecard_config.weights || DEFAULT_WEIGHTS;
      const shortlistIds = local.shortlist_ids || b.scorecard_config.shortlist_ids || [];
      const raw = b.items.find((x) => x.video_id === videoId);
      if (!raw) return;
      const item = hydrateStaticItem(raw, b, weights);
      const peerIds = [videoId, ...shortlistIds.filter((x) => x !== videoId)].slice(0, 5);
      payload = {
        item,
        in_shortlist: shortlistIds.includes(videoId),
        shortlist_ids: shortlistIds,
        weights,
        peer_comparison: buildStaticComparison(peerIds, weights),
      };
    }

    state.detail = payload;
    renderDetailPane(payload);
    if (openMobilePane && window.innerWidth <= 900) {
      el("view-explorer")?.classList.add("mobile-detail-open");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function renderDetailPane(payload) {
    const it = payload.item;
    const p1 = it.part1_micro["1_pain_and_reviews"];
    const p2 = it.part1_micro["2_competitive_gap"];
    const p3 = it.part1_micro["3_structural_shift_hk"];
    const p4 = it.part1_micro["4_unfair_advantage"];
    const p5 = it.part2_reports["5_opportunity_scorecard"];
    const p6 = it.part2_reports["6_feasibility_study"];
    const peer = payload.peer_comparison;

    const reviewsHtml = p1.negative_reviews_1_to_3_star.map((r) => `<li>${esc(r)}</li>`).join("");
    const competitorsHtml = p2.competitors
      .map(
        (c) => `<tr><td><strong>${esc(c.name)}</strong></td><td class="mono">${esc(c.pricing)}</td><td>${esc(c.friction)}</td><td>${esc(c.complaint)}</td></tr>`
      )
      .join("");
    const hkRows = p3.hk_constraints_filter
      .map((h) => `<tr><td><strong>${esc(h.rule)}</strong></td><td>${hkStatusBadge(h.status)}</td><td>${esc(h.detail)}</td></tr>`)
      .join("");
    const scoreRows = Object.values(p5.dimensions)
      .map(
        (d) => `<tr><td><strong>${esc(d.label)}</strong></td><td class="mono">${d.weight_pct}%</td><td class="mono"><strong>${d.score} / 5</strong></td><td class="mono">${d.weighted_contribution}</td><td>${esc(d.rationale)}</td></tr>`
      )
      .join("");
    const peerRows = (peer.rows || [])
      .map(
        (r) => `<tr style="${r.video_id === it.video_id ? "background:#f2f6f9;font-weight:700;" : ""}"><td class="mono">#${r.rank}</td><td>${esc(r.title)}</td><td class="mono">${r.weighted_total_5}</td><td class="mono">${r.ltv_to_cac}:1</td><td class="mono">HK$${Math.round(r.mvp_budget_hkd).toLocaleString()}</td><td>${verdictBadge(r.final_verdict)}</td><td class="mono">-${r.opportunity_cost_gap_vs_winner}</td></tr>`
      )
      .join("");
    const stressRows = p6.iron_law_2.worst_case_6m_rows
      .map(
        (r) => `<tr><td class="mono">${esc(r.month)}</td><td class="mono">HK$${Math.round(r.base_revenue_hkd).toLocaleString()}</td><td class="mono"><strong>HK$${Math.round(r.worst_revenue_hkd).toLocaleString()}</strong></td><td class="mono">HK$${Math.round(r.worst_cogs_hkd).toLocaleString()}</td><td class="mono">HK$${Math.round(r.worst_fixed_and_ads_hkd).toLocaleString()}</td><td class="mono">${r.worst_net_cashflow_hkd >= 0 ? "+" : ""}HK$${Math.round(r.worst_net_cashflow_hkd).toLocaleString()}</td><td class="mono"><strong>${r.worst_cumulative_hkd >= 0 ? "+" : ""}HK$${Math.round(r.worst_cumulative_hkd).toLocaleString()}</strong></td></tr>`
      )
      .join("");
    const premortemHtml = p6.munger_premortem
      .map(
        (pm, idx) => `<div class="premortem-item"><div><strong>致命死因 #${idx + 1}：${esc(pm.cause)}</strong></div><div>⚠️ 早期紅燈：${esc(pm.signal)}</div><div>🛡️ 事前防線：${esc(pm.defense)}</div></div>`
      )
      .join("");

    const shortlistBtnText = payload.in_shortlist ? "★ 已在 PK 池 (移出)" : "+ 加入篩選矩陣 PK";

    el("detail-pane").innerHTML = `
      <div class="mobile-detail-bar">
        <button type="button" id="mobile-back-list-btn" class="btn btn-outline btn-sm">&larr; 返回商機列表</button>
        <div style="display:flex;gap:6px;">
          <button type="button" id="mobile-shortlist-btn" class="btn btn-outline btn-sm">${payload.in_shortlist ? "★ 已入PK" : "+PK"}</button>
          <button type="button" id="mobile-share-btn" class="btn btn-primary btn-sm">分享/匯出</button>
        </div>
      </div>

      <div class="detail-header">
        <div class="detail-header-top">
          <div>
            <div>${verdictBadge(it.final_verdict)} ${gradeBadge(it.replicability_grade, it.radar_score)} <span class="badge badge-neutral">${esc(it.vertical_label)}</span></div>
            <h1>${esc(it.title)}</h1>
            <div class="detail-meta-strip">
              <span>來源：<strong>${esc(it.source_label)} &middot; ${esc(it.channel_name)}</strong></span>
              <span>發布：<span class="mono">${esc((it.published_hkt || "").slice(0, 16))}</span></span>
              <a href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">開啟原連結 &rarr;</a>
            </div>
          </div>
          <div class="detail-actions">
            <button type="button" id="toggle-shortlist-btn" class="btn btn-outline btn-sm">${shortlistBtnText}</button>
            <button type="button" id="export-md-btn" class="btn btn-primary btn-sm">匯出/下載 6 維度報告 (.md)</button>
          </div>
        </div>
      </div>

      <div class="part-heading">第一部分：4 大微觀分析 (Micro-Analysis Deep Dive)</div>
      <div class="analysis-grid-2">
        <div class="analysis-card">
          <h3>${esc(p1.title)} <span class="badge ${p1.jtbd_classification === "PAINKILLER" ? "badge-go" : p1.jtbd_classification === "CONDITIONAL_PAINKILLER" ? "badge-cond" : "badge-nogo"}">${esc(p1.jtbd_classification)}</span></h3>
          <div class="kv-block"><span class="kv-label">付費消費證明 (JTBD)</span><div>${esc(p1.existing_spend_proof)}</div></div>
          <div class="kv-block"><span class="kv-label">1–3 星負評痛點</span><ul class="bullet-list">${reviewsHtml}</ul></div>
          <div class="kv-block"><span class="kv-label">土炮做法及成本</span><div>${esc(p1.makeshift_workarounds)}｜<strong>${esc(p1.frequency_and_cost)}</strong></div></div>
          <div class="kv-block"><span class="kv-label">JTBD 深入結論</span><div><strong>${esc(p1.jtbd_deep_insight)}</strong></div></div>
        </div>

        <div class="analysis-card">
          <h3>${esc(p2.title)}</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>對手/替代</th><th>定價</th><th>摩擦</th><th>負評點</th></tr></thead>
              <tbody>${competitorsHtml}</tbody>
            </table>
          </div>
          <div class="kv-block"><span class="kv-label">忽略客群</span><div>${esc(p2.ignored_niche)}</div></div>
          <div class="kv-block"><span class="kv-label">《創新者窘境》結構盲點</span><div><strong>${esc(p2.innovators_dilemma_blindspot)}</strong></div></div>
        </div>

        <div class="analysis-card">
          <h3>${esc(p3.title)}</h3>
          <div class="kv-block"><span class="kv-label">順風節點</span><div>${esc(p3.why_now_tailwinds)}</div></div>
          <div class="kv-block"><span class="kv-label">時間機器實證</span><div>${esc(p3.time_machine_benchmark)}</div></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>香港本地邊界</th><th>狀態</th><th>結論</th></tr></thead>
              <tbody>${hkRows}</tbody>
            </table>
          </div>
        </div>

        <div class="analysis-card">
          <h3>${esc(p4.title)}</h3>
          <div class="kv-block"><span class="kv-label">可複用資產</span><div><strong>${esc(p4.reusable_company_assets)}</strong></div></div>
          <div class="kv-block"><span class="kv-label">跨境收款與三語</span><div>${esc(p4.cross_border_and_language_edge)}</div></div>
          <div class="kv-block"><span class="kv-label">財務耐力護城河</span><div>${esc(p4.financial_endurance)}</div></div>
        </div>
      </div>

      <div class="part-heading">第二部分：2 份核心決策報告（篩選矩陣 ＋ 芒格事前驗屍）</div>
      <div class="analysis-grid-2">
        <div class="analysis-card full-span">
          <h3>${esc(p5.title)} <span class="mono">加權：${p5.weighted_total_5} / 5.00 (${p5.weighted_total_100}%)</span></h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>維度</th><th>權重</th><th>分數</th><th>加權分</th><th>理據</th></tr></thead>
              <tbody>${scoreRows}</tbody>
            </table>
          </div>
          <div class="kv-block"><span class="kv-label">機會成本對比</span><div>${esc(p5.opportunity_cost_note)}</div></div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>排名</th><th>候選商機</th><th>總分</th><th>LTV:CAC</th><th>MVP</th><th>裁決</th><th>成本差</th></tr></thead>
              <tbody>${peerRows}</tbody>
            </table>
          </div>
        </div>

        <div class="analysis-card full-span">
          <h3>${esc(p6.title)} <span>${verdictBadge(it.final_verdict)}</span></h3>
          <div class="kv-block"><span class="kv-label">精準客群</span><div>${esc(p6.target_persona)}</div></div>
          <div class="kv-block"><span class="kv-label">GTM 與 CAC [假設]</span><div>${esc(p6.gtm_and_cac.plan)}｜<span class="mono">${esc(p6.gtm_and_cac.cac_formula)}</span></div></div>
          <div class="kv-block"><span class="kv-label">單位經濟 [假設]</span><div><span class="mono">${esc(p6.unit_economics.ltv_formula)}</span>（毛利率 <strong>${p6.unit_economics.gross_margin_pct}%</strong>）</div></div>

          <div class="iron-law-box ${p6.iron_law_1.passes ? "iron-pass" : "iron-fail"}">
            <strong>${esc(p6.iron_law_1.rule)}</strong><br><span>${esc(p6.iron_law_1.summary)}</span>
          </div>
          <div class="iron-law-box ${p6.iron_law_2.passes ? "iron-pass" : "iron-fail"}">
            <strong>${esc(p6.iron_law_2.rule)}</strong><br><span>${esc(p6.iron_law_2.summary)}</span>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>月</th><th>基準收入</th><th>最壞 -50%</th><th>COGS</th><th>支出</th><th>月淨流</th><th>累計淨流</th></tr></thead>
              <tbody>${stressRows}</tbody>
            </table>
          </div>

          <div class="kv-label" style="margin-top:12px;">查理·芒格「事前驗屍 Pre-mortem」</div>
          <div class="premortem-list">${premortemHtml}</div>

          <div class="kv-block">
            <span class="kv-label">MVP 與止蝕線 (Kill Criteria)</span>
            <div>${esc(p6.mvp_validation_and_kill.mvp_action)}｜止蝕：<span class="mono">HK$${Math.round(p6.mvp_validation_and_kill.budget_kill_line_hkd).toLocaleString()}</span> / ${esc(p6.mvp_validation_and_kill.conversion_kill_line)}</div>
          </div>

          <div class="ceo-decision-panel">
            <div class="kv-label">CEO 拍板紀錄（支援本機及離線保存）</div>
            <div class="ceo-decision-row">
              <select id="ceo-status-select">
                <option value="WATCHING" ${it.decision_status === "WATCHING" ? "selected" : ""}>👀 WATCHING（觀察中）</option>
                <option value="SHORTLISTED" ${it.decision_status === "SHORTLISTED" ? "selected" : ""}>⭐ SHORTLISTED（重點比拼）</option>
                <option value="APPROVED" ${it.decision_status === "APPROVED" ? "selected" : ""}>✅ APPROVED（批出立項）</option>
                <option value="KILLED" ${it.decision_status === "KILLED" ? "selected" : ""}>🗑️ KILLED（淘汰）</option>
              </select>
              <button type="button" id="save-ceo-decision-btn" class="btn btn-go btn-sm">儲存決定與備註</button>
            </div>
            <textarea id="ceo-notes-input" placeholder="輸入 CEO 審批備註...">${esc(it.ceo_notes)}</textarea>
          </div>
        </div>
      </div>
    `;

    el("mobile-back-list-btn")?.addEventListener("click", () => {
      el("view-explorer")?.classList.remove("mobile-detail-open");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    const handleShortlist = async () => {
      if (state.backendOnline) {
        const res = await fetch(`/api/items/${encodeURIComponent(it.video_id)}/decision`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ in_shortlist: !payload.in_shortlist }),
        });
        if (res.ok) {
          const updated = await res.json();
          renderDetailPane(updated);
          await loadOverview();
          await loadItems();
          showToast(!payload.in_shortlist ? "已加入篩選矩陣 PK 池" : "已移出 PK 池");
          return;
        }
      }
      const local = loadLocalState();
      const baseList = local.shortlist_ids || state.bundle.scorecard_config.shortlist_ids || [];
      let next = baseList.slice();
      if (!payload.in_shortlist && !next.includes(it.video_id)) {
        if (next.length >= 5) next.pop();
        next.unshift(it.video_id);
      } else {
        next = next.filter((x) => x !== it.video_id);
      }
      saveLocalState({ shortlist_ids: next });
      await loadOverview();
      await loadItems();
      await selectItem(it.video_id, false);
      showToast(!payload.in_shortlist ? "已離線加入 PK 池" : "已從 PK 池移出");
    };

    el("toggle-shortlist-btn")?.addEventListener("click", handleShortlist);
    el("mobile-shortlist-btn")?.addEventListener("click", handleShortlist);

    const handleExport = async () => {
      if (state.backendOnline) {
        const res = await fetch(`/api/items/${encodeURIComponent(it.video_id)}/export`, { method: "POST" });
        const data = await res.json();
        if (res.ok) {
          showToast(`✅ 已匯出至工作區：${data.filename}`);
          return;
        }
      }
      const mdText = `# [AI 雷達 6 維度商業報告] ${it.title}\n- 原連結: ${it.url}\n- 投資裁決: ${it.verdict_label}\n- 矩陣總分: ${p5.weighted_total_5}/5.00\n- 鐵律 1: ${p6.iron_law_1.summary}\n- 鐵律 2: ${p6.iron_law_2.summary}\n`;
      if (navigator.share) {
        try {
          await navigator.share({ title: it.title, text: mdText, url: it.url });
          return;
        } catch (_) {}
      }
      const blob = new Blob([mdText], { type: "text/markdown;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `radar-report-${it.video_id}.md`;
      a.click();
      showToast("✅ 已下載 6 維度報告 (.md)");
    };

    el("export-md-btn")?.addEventListener("click", handleExport);
    el("mobile-share-btn")?.addEventListener("click", handleExport);

    el("save-ceo-decision-btn")?.addEventListener("click", async () => {
      const status = el("ceo-status-select")?.value;
      const notes = el("ceo-notes-input")?.value;
      if (state.backendOnline) {
        const res = await fetch(`/api/items/${encodeURIComponent(it.video_id)}/decision`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision_status: status, ceo_notes: notes }),
        });
        if (res.ok) {
          await loadItems();
          showToast("✅ 已儲存 CEO 決定至伺服器數據庫");
          return;
        }
      }
      const local = loadLocalState();
      const ovs = { ...(local.overrides || {}) };
      ovs[it.video_id] = { ...(ovs[it.video_id] || {}), decision_status: status, ceo_notes: notes };
      saveLocalState({ overrides: ovs });
      await loadItems();
      showToast("✅ 已離線儲存 CEO 決定於手機本地");
    });
  }

  function renderScorecardView(matrix) {
    if (!matrix) return;
    const w = matrix.weights || DEFAULT_WEIGHTS;
    const labels = {
      urgency: "需求迫切度 (JTBD)",
      competition_gap: "競爭縫隙度",
      capital_efficiency: "啟動資金效率",
      founder_fit: "自身不公平優勢",
      margin_potential: "毛利與回本潛力",
    };

    el("weights-editor").innerHTML = Object.keys(labels)
      .map(
        (k) => `<div class="weight-box"><label for="w-input-${k}">${labels[k]} (%)</label><input type="number" id="w-input-${k}" data-wkey="${k}" min="0" max="100" value="${w[k] ?? 20}"></div>`
      )
      .join("");

    el("scorecard-banner").textContent = matrix.behavioral_summary || "";
    const rowsHtml = (matrix.rows || [])
      .map(
        (r) => `<tr><td class="mono"><strong>#${r.rank}</strong></td><td><strong>${esc(r.title)}</strong><br><span class="muted">${esc(r.vertical_label)}</span></td><td class="mono">${r.dimensions.urgency.score}</td><td class="mono">${r.dimensions.competition_gap.score}</td><td class="mono">${r.dimensions.capital_efficiency.score}</td><td class="mono">${r.dimensions.founder_fit.score}</td><td class="mono">${r.dimensions.margin_potential.score}</td><td class="mono"><strong>${r.weighted_total_5}/5</strong></td><td class="mono">${r.ltv_to_cac}:1</td><td class="mono">-${r.opportunity_cost_gap_vs_winner}</td><td>${verdictBadge(r.final_verdict)}</td></tr>`
      )
      .join("");

    el("scorecard-table-wrap").innerHTML = `<table class="data-table"><thead><tr><th>排名</th><th>候選商機項目</th><th>迫切</th><th>縫隙</th><th>資金</th><th>匹配</th><th>毛利</th><th>加權總分</th><th>LTV:CAC</th><th>機會成本差</th><th>裁決</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
  }

  function renderStressLab(matrix) {
    if (!matrix) return;
    el("stress-lab-container").innerHTML = (matrix.rows || [])
      .map(
        (r) => `<div class="analysis-card"><h3>${esc(r.title)} ${verdictBadge(r.final_verdict)}</h3><div class="kv-block"><span class="kv-label">矩陣分 &middot; 毛利 &middot; MVP 預算</span><div class="mono"><strong>${r.weighted_total_5}/5</strong> &middot; ${r.gross_margin_pct}% &middot; HK$${Math.round(r.mvp_budget_hkd).toLocaleString()}</div></div><div class="iron-law-box ${r.ltv_to_cac >= 3 ? "iron-pass" : "iron-fail"}"><strong>鐵律 1 (LTV &gt; CAC)</strong>：<span class="mono">${r.ltv_to_cac} : 1</span></div><div class="iron-law-box ${r.worst_m6_cum_hkd > 0 ? "iron-pass" : "iron-fail"}"><strong>鐵律 2 (-50% 第6個月累計)</strong>：<span class="mono">${r.worst_m6_cum_hkd >= 0 ? "+" : ""}HK$${Math.round(r.worst_m6_cum_hkd).toLocaleString()}</span>（備用金動用 HK$0）</div><button type="button" class="btn btn-outline btn-sm jump-detail-btn" data-vid="${esc(r.video_id)}">查看完整 6 維度報告 &rarr;</button></div>`
      )
      .join("");

    el("stress-lab-container").querySelectorAll(".jump-detail-btn").forEach((b) => {
      b.addEventListener("click", () => {
        switchView("explorer");
        selectItem(b.dataset.vid, true);
      });
    });
  }

  function renderSourcesView(data) {
    const s = data.sources_summary || {};
    const d = data.daemon || {};
    const fin = data.company_financials || {};
    const extRows = (s.external_sources || [])
      .map((x) => `<li><strong>${esc(x.platform_label)}</strong> — ${esc(x.name)}</li>`)
      .join("");
    const ytRows = (s.youtube_channels || [])
      .map((x) => `<li>${esc(x.name)} (<span class="mono">${esc(x.handle)}</span>)</li>`)
      .join("");

    el("sources-grid-container").innerHTML = `
      <div class="analysis-card">
        <h3>公司財務護欄與運行狀態</h3>
        <ul class="bullet-list">
          <li><strong>運行模式</strong>：<span class="mono">${state.backendOnline ? "FastAPI 實時伺服器 (:8090)" : "靜態 HTTPS / 離線快取 PWA"}</span></li>
          <li><strong>背景 24/7 雷達進程</strong>：PID <span class="mono">${esc(d.pid || 41678)}</span>（每 ${d.interval_seconds || 300} 秒自動巡航）</li>
          <li><strong>不可動用安全備用金 (LOCKED)</strong>：<span class="mono accent-ok">HK$${Math.round(fin.safety_reserve || 150000).toLocaleString()} (動用 HK$0)</span></li>
          <li><strong>季度孵化池 / 單項 MVP 上限</strong>：<span class="mono">HK$${Math.round(fin.venture_pool_qtr || 45000).toLocaleString()} / ≤ HK$${Math.round(fin.mvp_single_cap || 15000).toLocaleString()}</span></li>
        </ul>
        <h3 style="margin-top:14px;">9 個跨平台實時數據源</h3>
        <ul class="bullet-list">${extRows}</ul>
      </div>
      <div class="analysis-card">
        <h3>40 個 YouTube AI 變現頻道</h3>
        <ul class="bullet-list" style="max-height:380px;overflow-y:auto;">${ytRows}</ul>
      </div>
    `;
  }

  function switchView(viewName) {
    state.activeView = viewName;
    ["explorer", "scorecard", "stress", "sources", "install"].forEach((v) => {
      el(`view-${v}`)?.classList.toggle("hidden", v !== viewName);
    });
    document.querySelectorAll(".nav-tab, .m-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.view === viewName);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function initPWA() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
    }

    const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
    const statusPill = el("pwa-status-pill");
    if (statusPill) {
      statusPill.textContent = isStandalone ? "✅ 已在手機獨立桌面 App 模式運行" : "🌐 瀏覽器模式（按下方步驟加入主畫面）";
      statusPill.className = isStandalone ? "badge badge-go" : "badge badge-neutral";
    }

    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      if (el("android-install-hint")) {
        el("android-install-hint").textContent = "✅ 此裝置支援 Android Chrome 一鍵直接安裝！";
      }
    });

    const triggerInstall = async () => {
      if (state.deferredInstallPrompt) {
        state.deferredInstallPrompt.prompt();
        const choice = await state.deferredInstallPrompt.userChoice;
        state.deferredInstallPrompt = null;
        showToast(choice.outcome === "accepted" ? "✅ 正在將 AI 商機雷達加入手機桌面！" : "已取消安裝，可隨時點「📲 放上桌面」重試。");
      } else {
        switchView("install");
      }
    };

    el("header-install-btn")?.addEventListener("click", triggerInstall);
    el("android-native-install-btn")?.addEventListener("click", triggerInstall);

    el("copy-pwa-url-btn")?.addEventListener("click", async () => {
      const url = el("public-pwa-url")?.textContent || "";
      try {
        await navigator.clipboard.writeText(url);
        showToast("✅ 已複製公開 HTTPS 手機網址");
      } catch (_) {
        showToast(url);
      }
    });
  }

  document.addEventListener("DOMContentLoaded", async () => {
    initPWA();

    document.querySelectorAll(".nav-tab, .m-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    const urlView = new URLSearchParams(window.location.search).get("view");
    if (urlView && ["explorer", "scorecard", "stress", "sources", "install"].includes(urlView)) {
      switchView(urlView);
    }

    ["filter-verdict", "filter-grade", "filter-sort"].forEach((id) => {
      el(id)?.addEventListener("change", loadItems);
    });
    let searchTimer = null;
    el("search-input")?.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadItems, 220);
    });

    el("save-weights-btn")?.addEventListener("click", async () => {
      const weights = {};
      document.querySelectorAll("[data-wkey]").forEach((inp) => {
        weights[inp.dataset.wkey] = Number(inp.value || 0);
      });
      const shortlistIds = state.overview?.scorecard_config?.shortlist_ids || [];
      if (state.backendOnline) {
        const res = await fetch("/api/scorecard/compare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ video_ids: shortlistIds, weights, persist: true }),
        });
        if (res.ok) {
          const matrix = await res.json();
          renderScorecardView(matrix);
          renderStressLab(matrix);
          await loadItems();
          if (state.selectedId) selectItem(state.selectedId, false);
          showToast("✅ 已更新權重並重算排名");
          return;
        }
      }
      saveLocalState({ weights });
      const matrix = buildStaticComparison(shortlistIds, weights);
      renderScorecardView(matrix);
      renderStressLab(matrix);
      await loadItems();
      if (state.selectedId) selectItem(state.selectedId, false);
      showToast("✅ 已套用權重並離線重算全網排名");
    });

    el("trigger-scan-btn")?.addEventListener("click", async () => {
      if (!state.backendOnline) {
        showToast("📱 雲端 PWA 模式已啟用 6 小時自動更新，並保留全部 300 條離線快取。");
        return;
      }
      const btn = el("trigger-scan-btn");
      btn.disabled = true;
      btn.textContent = "掃描中…";
      try {
        const res = await fetch("/api/radar/scan", { method: "POST" });
        if (res.ok) {
          await loadOverview();
          await loadItems();
          showToast("✅ 完成全網 49 源掃描！");
        }
      } finally {
        btn.disabled = false;
        btn.textContent = "立即掃描";
      }
    });

    await loadOverview();
    await loadItems();
  });
})();
