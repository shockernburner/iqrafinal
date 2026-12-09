"""Tables for the Word book whose rows come straight from values.json. Each returns (header, rows)."""
from itertools import groupby
from urllib.parse import urlparse

from build.export_values import fmt

BANDS = ("hi", "mid", "low")
GROUPS = ["Higher-income countries", "Middle-income countries", "Lower-income countries"]


def show(x, kind, v=None):
    return fmt("x", kind, {"x": x, **(v or {})})


def prices(v):
    def cell(tier, per, b, prefix=""):
        return show(v[f"{prefix}_{tier}_{per}_{b}"], "usd")
    rows = []
    for tier in ("plus", "premium"):
        rows += [[f"{tier.capitalize()}, per month", *(cell(tier, "m", b, "price") for b in BANDS)],
                 [f"{tier.capitalize()}, per year", *(cell(tier, "y", b, "price") for b in BANDS)]]
    return ["Plan", *GROUPS], rows


def floors(v):
    rows = []
    for tier in ("plus", "premium"):
        for name, prefix in (("Haiku, the plan", ""), ("Haiku and Sonnet mix", "mixed_"), ("Sonnet", "sonnet_")):
            rows.append([f"{tier.capitalize()} with {name}", *(show(v[f"{prefix}floor_{tier}_m_{b}"], "usd") for b in BANDS)])
        rows.append([f"**Highest {tier.capitalize()} price people would pay**", *(f"**{show(v[f'in_price_ceiling_{tier}_{b}'], 'usd')}**" for b in BANDS)])
    return ["Lowest monthly price that pays", *GROUPS], rows


def competitors(v):
    def split(x):
        i = min(i for i in (x.find("$"), x.find(" US "), len(x)) if i > 0)
        return x[:i].strip(" :"), x[i:].replace("US App Store", "").replace(" US ", "").strip().replace("/mo", " a month").replace("/yr", " a year").replace("/wk", " a week")
    return ["App", "Price in the United States"], [list(split(x)) for x in v["tbl_competitors"]]


def user_costs(v):
    return (["One user, per month", "Haiku, the plan", "Haiku and Sonnet mix", "Sonnet"],
            [[name, *(show(v[f"{p}{key}"], "usd") for p in ("", "mixed_", "sonnet_"))] for name, key in (
                ("Free user", "cost_free_user_m"), ("Plus subscriber", "cost_plus_sub_m"), ("Premium subscriber", "cost_premium_sub_m"),
                ("Plus subscriber who uses the full daily limit", "cost_plus_sub_at_cap_m"))])


def storage(v):
    return ["Option", "Saves a month, at most", "What it takes"], [[a, show(x, "usd0"), t.replace(" (Inputs)", "").replace("(see Scenarios)", "(see section 8)")] for a, x, t in v["tbl_storage"]]


def payout(v):
    last = len(v["tbl_payout"]) - 1
    bold = lambda i, t: f"**{t}**" if i in (0, 4, last) else t
    return (["One month of app-store sales", "US dollars", "Singapore dollars"],
            [[bold(i, a[0].upper() + a[1:]), bold(i, show(u, "usd0")), bold(i, show(s, "usd0").replace("$", "S$"))] for i, (a, u, s) in enumerate(v["tbl_payout"])])


def web(v):
    return ["One Plus payment, in US dollars", *GROUPS], [[a, *(show(x, "usd") for x in xs)] for a, *xs in v["tbl_web"]]


def pnl(v):
    kinds = {"New installs": "int", "Paying subscribers": "int"}
    return (["Month", *v["pnl_months"]],
            [[a.replace(" (yearly plans spread over 12 months)", ""), *(show(x, kinds.get(a, "usd0")) for x in xs)] for a, *xs in v["tbl_pnl"]])


def costs(v):
    rows = [[a, show(x, "usd0")] for a, x in v["tbl_costs"]]
    return ["Where the money goes", f"{v['n_months']} months"], [*rows, ["**Total**", f"**{show(v['costs_total'], 'usd0')}**"]]


def spend(v):
    names = ["Lean: no ads at all", "**Base: the plan**", "Push: buy ads anyway"]
    return (["Spending level", "Ads", "Cash needed at the lowest point", "First month that stays profitable", "Income", "Profit after tax"],
            [[n, show(ads, "usd0"), show(cash, "usd0") + (f" by {v['last_month_name']}, still falling" if n.startswith("Push") else ""),
              month, show(inc, "usd0"), show(p, "usd0")] for n, (ads, cash, month, inc, p) in zip(names, v["tbl_spend"])])


def breakeven_cases(v):
    """The four cases of the Break-even sheet: [key, name]."""
    high = f"Stores take {show(v['in_apple_fee_standard'], 'pct')}"
    return [["normal", f"Normal: stores take {show(v['fee_store'], 'pct')}"], ["fee", high],
            ["busy", f"{high}, and subscribers use IQRA {show(v['in_worst_usage_multiplier'], 'num')} times as much"],
            ["worst", "Hardest planned case: the same, plus one hire in Bangladesh"]]


def breakeven(v):
    return (["Each month", "Fixed costs", "Income per subscriber", "Costs per subscriber", "Left per subscriber", "Subscribers needed"],
            [[name, show(v[f"be_fixed_{c}"], "usd0"), *(show(v[f"be_{k}_{c}"], "usd") for k in ("income", "variable", "left")),
              f"**{show(v[f'be_subs_{c}'], 'int')}**"] for c, name in breakeven_cases(v)])


def whatif(v):
    head = ["Free installs a month", *(f"If {show(v[f'what_conv_{i}_0'], 'pct')} subscribe" for i in range(3))]
    return head, [[show(v[f"what_inst_0_{j}"], "int"), *(show(v[f"what_profit_{i}_{j}"], "usd0") for i in range(3))] for j in range(3)]


def scenarios(v):
    names = ["**The plan: Replit and Haiku**", "Earlier: Replit and Sonnet", "Replit, mix of Haiku and Sonnet", "Amazon and Haiku, with the most credits", "Amazon and Haiku, no credits"]
    return (["Way to run the app", "First 12 months", "Month 12", "First month that stays profitable"],
            [[n, show(y, "usd0"), show(m, "usd0"), month] for n, (m, y, month, _) in zip(names, v["tbl_scenarios"])])


def api_packages(v):
    kinds = {"Answers included per month": "int", "Requests allowed per minute": "int", "Monthly price": "usd0"}
    return ["Package", "Starter", "Growth", "Scale"], [[a, *(show(x, kinds.get(a, "usd")) for x in xs)] for a, *xs in v["tbl_api"]]


def api_buyers(v):
    return ["Who", "What they would use it for"], v["tbl_api_buyers"]


def countries(v):
    return (["Wave", "Country", "Income group", "Muslims, millions", "Main language", "What helps", "What holds it back"],
            [[str(w), n, g, show(p, "num" if p < 10 else "int"), lang.split(" (")[0], a, b] for _, n, w, g, p, lang, a, b in v["tbl_countries"] if w])


def free_channels(v):
    return (["Channel", "Share", "Installs a month", "What to do"],
            [[f"**{a}**", show(s, "pct"), show(n, "int"), t] for a, s, n, t in v["tbl_free_channels"]])


def calendar(v):
    def day(x):
        return show(x, "date").rsplit(" ", 1)[0] if x and x[4:5] == "-" else x
    return ["Moment", "When", "Campaign"], [[f"**{a}**", " to ".join(day(x) for x in (b, c) if x), t] for a, b, c, t in v["tbl_calendar"]]


def measure(v):
    """What to read in the first month, the plan's own figure for it, and what each reading means."""
    return ["Measure", "The plan expects", "If it is better", "If it is worse"], [
        ["**New installs in the first month**", show(v["installs_m1"], "int"),
         f"At {show(v['installs_m1_breakeven'], 'int')} or more, IQRA is on the pace that breaks even over the forecast. Ramadan may flatter this month, so check the next one too.",
         "Do not buy ads to fill the gap. Ask new users how they heard of IQRA, and put all effort into that channel."],
        ["**Installs that subscribe, all countries together**", show(v["conv_m1"], "pct"),
         f"At about {show(v['conv_m1_next'], 'pct')}, IQRA is on the middle line of the profit chart. Wait until a month or so after people install: earlier readings look low.",
         "Improve the moment when the free messages run out. Then test a lower price."],
        ["**Monthly subscribers who cancel**", show(v["in_monthly_plan_churn"], "pct") + " a month",
         "Each subscriber is worth more, so ads may start to pay back. Read this from the second month, when the first renewals are due.",
         "Ask why they left, and offer the yearly plan earlier."],
        ["**AI cost of 1,000 answers**", show(v["cost_1k_haiku"], "usd"),
         "Good, but it changes little. AI is a small cost in this plan.",
         f"Near {show(v['cost_1k_sonnet'], 'usd')}, Sonnet is answering instead of Haiku. Fix that first."],
    ]


def assumptions(v):
    rows = (("organic_installs_month", "Free installs a month, once every country is open", "int", ""),
            ("free_to_paid_conv", "Installs that subscribe, higher-income countries", "pct", ""),
            ("conv_mult_low", "How lower-income countries compare with that", "pct", " of it"),
            ("monthly_plan_churn", "Monthly subscribers who cancel each month", "pct", ""),
            ("annual_share_of_subs", "Subscribers who choose the yearly plan", "pct", ""),
            ("premium_share_of_subs", "Subscribers who choose Premium", "pct", ""),
            ("web_share_of_subs", "Subscribers who pay on the website", "pct", ""),
            ("q_per_day_free_active", "Questions a day, active free user", "num", ""),
            ("q_per_day_plus", "Questions a day, Plus subscriber", "num", ""),
            ("voice_min_per_month_premium", "Voice use, Premium subscriber", "int", " minutes a month"),
            ("db_active_hours_month", "Hours a month the database is awake after launch", "int", " hours"),
            ("price_ceiling_plus_hi", "The most people would pay for Plus, higher-income countries", "usd", ""),
            ("price_ceiling_plus_low", "The most people would pay for Plus, lower-income countries", "usd", ""))
    kind = {s[7]: s[4] for s in v["sources"]}
    basis = {"Researched": "Published figure", "Assumption": "Our estimate", "Your figure": "Founder"}
    return (["What the forecast assumes", "Value", "Based on"],
            [[label, show(v[f"in_{k}"], fm) + unit, basis[kind[f"in_{k}"]]] for k, label, fm, unit in rows])


def sources(v):
    rows = []
    web = [s for s in v["sources"] if str(s[5]).startswith("http")]
    for topic, items in groupby(web, key=lambda s: s[0]):
        sites = {}
        for s in items:
            sites.setdefault(urlparse(s[5]).netloc.removeprefix("www."), []).append(s)
        for site, used in sites.items():
            urls = list(dict.fromkeys(s[5] for s in used))
            links = f"[{site}]({urls[0]})" if len(urls) == 1 else f"{site}: " + (
                ", ".join(f"[page {i}]({u})" for i, u in enumerate(urls, 1)) if topic != "Countries" else "several pages, listed in the workbook")
            rows.append([topic, links, str(len(used))])
    return ["Topic", "Source", "Figures used"], rows


# ------------------------------------------------------------------------------------------ the worst case

WC_PACKAGES = {"plus_m": "Plus, monthly", "plus_y": "Plus, yearly", "premium_m": "Premium, monthly", "premium_y": "Premium, yearly"}
WC_MODELS = {"sonnet": "Sonnet", "haiku": "Haiku"}


def wc_count(v, name, price=None):
    """A count of subscribers or customers, or Never with the price at which one would pay their own way."""
    if v[name]:
        return f"**{show(v[name], 'int')}**"
    return "**Never**" + (f" (pays its own way from {show(v[price], 'usd')})" if price else "")


def wc_needed(v):
    rows = [[name, show(v[f"in_wc_price_{k}"], "usd"), *(wc_count(v, f"wc_{m}_{k}_subs", f"wc_{m}_{k}_price0") for m in WC_MODELS)]
            for k, name in WC_PACKAGES.items()]
    rows.append(["The planned mix of plans", show(v["wc_mix_price"], "usd") + " a month on average",
                 *(wc_count(v, f"wc_{m}_mix_subs") for m in WC_MODELS)])
    rows.append(["API customers alone, per 1,000 answers", show(v["in_wc_api_price_per_1k"], "usd"),
                 *(wc_count(v, f"wc_{m}_api_customers", f"wc_{m}_api_price0") for m in WC_MODELS)])
    return ["Package", "Price", "With Sonnet", "With Haiku"], rows


def _wc_subscriber(v, m):
    lines = (("price", "Price paid", False), ("vat", "VAT or sales tax", False), ("store", "Apple or Google's share", False),
             ("refund", "Refunds", False), ("arrives", "Arrives in Airwallex", True), ("bank", "Airwallex: receiving and currency", False),
             ("rcat", "Subscription service (RevenueCat), counted even below its free limit", False), ("users", "AI, voice, uploads and servers for this subscriber", False),
             ("free", "Free users this subscriber carries", False), ("left", "Left to pay fixed costs", True))
    def name(k, key):
        return f"wc_{k}_{key}" if key in ("price", "vat", "store", "refund", "arrives", "bank", "rcat") else f"wc_{m}_{k}_{key}"
    bold = lambda b, t: f"**{t}**" if b else t
    rows = [[bold(b, label), *(bold(b, show(v[name(k, key)], "usd")) for k in WC_PACKAGES)] for key, label, b in lines]
    rows.append(["**Paid subscribers needed**", *(wc_count(v, f"wc_{m}_{k}_subs") for k in WC_PACKAGES)])
    return ["US dollars a month", *WC_PACKAGES.values()], rows


def wc_sonnet(v):
    return _wc_subscriber(v, "sonnet")


def wc_haiku(v):
    return _wc_subscriber(v, "haiku")


def wc_fixed(v):
    lines = (("team", "Free accounts for the team and scholars"), ("webnow", "Answers for today's web users"),
             ("platform", "Replit plan and today's hosting"), ("db", "Database running time"), ("storage", "Database storage"),
             ("credit", "Replit credits used"), ("resend", "Email service"), ("ads", "Monthly advertising"),
             ("apple", "Apple developer account, one month's share"), ("gst", "Singapore GST that overseas suppliers add"),
             ("admin", "Company filing, secretary and accounting"), ("people", "Paid scholar review and founder salary"),
             ("plan", "Airwallex account"), ("inward", "Airwallex fees for the store payouts"))
    inward = (f"Airwallex fees for the store payouts, at {fmt('in_wc_airwallex_inward_fee_sgd', 'sgd0', v)} each: the dearer end of "
              f"{fmt('in_airwallex_receive_swift_inbound_fee_sgd_range_low', 'sgd0', v)} to {fmt('in_wc_airwallex_inward_fee_sgd', 'sgd0', v)}, check with Airwallex")
    rows = [[inward if k == "inward" else label, *(show(v[f"wc_{m}_fix_{k}"], "usd") for m in WC_MODELS)] for k, label in lines
            if k == "plan" or any(round(v[f"wc_{m}_fix_{k}"], 2) for m in WC_MODELS)]
    rows.append(["**Total fixed costs**", *(f"**{show(v[f'wc_{m}_fixed'], 'usd')}**" for m in WC_MODELS)])
    return ["US dollars a month", "With Sonnet", "With Haiku"], rows


def wc_api(v):
    return (["Per 1,000 answers", "With Sonnet", "With Haiku"],
            [["Price", *(show(v["in_wc_api_price_per_1k"], "usd") for _ in WC_MODELS)],
             ["Card fees (Stripe)", *(show(v["wc_api_card"], "usd") for _ in WC_MODELS)],
             ["AI and server time", *(show(v[f"wc_{m}_api_cost"], "usd") for m in WC_MODELS)],
             ["**What is left**", *(f"**{show(v[f'wc_{m}_api_left'], 'usd')}**" for m in WC_MODELS)],
             ["**API customers needed alone**", *(wc_count(v, f"wc_{m}_api_customers", f"wc_{m}_api_price0") for m in WC_MODELS)]])


def wc_example(v):
    lines = (("pay", "What customers pay", False), ("arrives", "Arrives in Airwallex", True), ("running", "Running costs", False),
             ("profit", "Profit before tax", True), ("sg_tax", "Singapore company tax", False), ("left", "Left in Airwallex", True),
             ("send", "Sending it to Bangladesh: fees and currency", False), ("bd_tax", "Bangladesh tax", False),
             ("bd", "Arrives in Bangladesh", True))
    bold = lambda b, t: f"**{t}**" if b else t
    return (["One month, US dollars", "With Sonnet", "With Haiku"],
            [[bold(b, label), *(bold(b, show(v[f"wc_{m}_ex_{k}"], "usd0")) for m in WC_MODELS)] for k, label, b in lines])


TABLES = {f.__name__: f for f in (wc_needed, wc_sonnet, wc_haiku, wc_fixed, wc_api, wc_example, prices, floors, competitors, user_costs, storage, payout, web, pnl, costs, breakeven, spend, whatif, scenarios, api_packages,
                                  api_buyers, countries, free_channels, calendar, measure, assumptions, sources)}
