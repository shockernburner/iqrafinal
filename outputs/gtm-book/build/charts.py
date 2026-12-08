"""The book's charts, drawn from values.json for print: one axis, labels in ink, colours safe for colour-blind readers."""
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.ticker import FuncFormatter  # noqa: E402

TEAL, ORANGE, VIOLET = "#008a7e", "#e0662a", "#6a4ce2"   # validated together for colour-blind readers
WAVES = {1: "#0f4c4a", 2: "#2f918b", 3: "#7fbdb8"}        # one hue, dark to light
INK, MUTED, GRID, REST = "#191919", "#595959", "#e3e8e7", "#b8c4c3"
plt.rcParams.update({
    "font.family": ["Arial", "DejaVu Sans"], "font.size": 10, "text.color": INK, "axes.labelcolor": MUTED,
    "xtick.color": MUTED, "ytick.color": MUTED, "axes.edgecolor": GRID, "axes.spines.top": False, "axes.spines.right": False,
    "axes.titlesize": 10.5, "axes.titleweight": "bold", "axes.titlelocation": "left", "axes.grid.axis": "y", "grid.color": GRID,
    "grid.linewidth": 0.8, "axes.axisbelow": True, "xtick.major.size": 0, "ytick.major.size": 0, "lines.linewidth": 2,
    "lines.solid_capstyle": "round",
})


def usd(x, dp=0):
    return f"{'-' if x < 0 else ''}${abs(x):,.{dp}f}"


def save(fig, out: Path) -> Path:
    fig.savefig(out, dpi=150, bbox_inches="tight", pad_inches=0.08, facecolor="white")
    plt.close(fig)
    return Path(out)


def waterfall_png(values: dict, out: Path) -> Path:
    """Where one Plus payment goes."""
    v = values
    steps = [("Subscriber pays", v["wf_gross"]), ("VAT", -v["wf_vat"]), ("Apple or\nGoogle", -v["wf_store_fee"]),
             ("Running cost,\nfree users, fees", -v["wf_cost"]), ("Company tax\n(full rate)", -v["wf_tax"]), ("Left for fixed\ncosts and profit", v["wf_profit"])]
    fig, ax = plt.subplots(figsize=(6.7, 3.0))
    level = 0
    for i, (_, x) in enumerate(steps):
        total = i in (0, len(steps) - 1)
        bottom = 0 if total else level + x
        ax.bar(i, abs(x), bottom=bottom, width=0.5, color=TEAL if total else ORANGE)
        ax.text(i, bottom + abs(x) + 0.15, usd(x, 2), ha="center", va="bottom", weight="bold" if total else "normal")
        level = x if i == 0 else level + x
        if i < len(steps) - 1:
            ax.plot([i + 0.25, i + 0.75], [level, level], color=REST, lw=0.8)
    ax.set_xticks(range(len(steps)), [s for s, _ in steps], color=INK, fontsize=9)
    ax.set_ylim(0, v["wf_gross"] * 1.12)
    ax.yaxis.set_visible(False)
    ax.spines["left"].set_visible(False)
    return save(fig, out)


def breakeven_png(values: dict, out: Path) -> Path:
    """Income against costs each month, and the cash position below."""
    v, x = values, range(len(values["month_name"]))
    fig, (a, b) = plt.subplots(2, 1, figsize=(6.7, 5.0), sharex=True, height_ratios=[1.15, 1], gridspec_kw={"hspace": 0.32})
    for series, color, label, dy in ((v["series_costs_base"], ORANGE, "Costs", -12), (v["series_revenue_base"], TEAL, "Income", 9)):
        a.plot(x, series, color=color, label=label)
        a.plot(x[-1], series[-1], "o", color=color, ms=7, mec="white", mew=1.5)
    a.set_title("Income and costs each month (US dollars)")
    a.legend(frameon=False, loc="upper right", ncols=2)
    a.set_ylim(-40)
    cash = v["series_cum_cash_base"]
    low = cash.index(min(cash))
    b.fill_between(x, cash, color=TEAL, alpha=0.1, lw=0)
    b.plot(x, cash, color=TEAL)
    b.plot(low, cash[low], "o", color=TEAL, ms=8, mec="white", mew=1.5)
    b.annotate(f"Lowest point: {usd(cash[low])}", (low, cash[low]), (0, -15), textcoords="offset points", ha="center", weight="bold")
    b.set_title("Cash position since the start (US dollars)")
    b.set_ylim(min(cash) * 1.28, 0)
    b.set_xticks(x, [m.replace(" ", "\n") if i in (0, 1) or m.startswith("Jan") else m.split()[0] for i, m in enumerate(v["month_name"])], fontsize=9)
    for ax in (a, b):
        ax.grid(True, axis="y")
        ax.spines["left"].set_visible(False)
        ax.yaxis.set_major_formatter(FuncFormatter(lambda t, _: usd(t)))
        if 1 in v["month_no"]:
            ax.axvline(v["month_no"].index(1), color=REST, lw=0.8)
    a.annotate("Launch", (v["month_no"].index(1), a.get_ylim()[1]), (4, -4), textcoords="offset points", va="top", color=MUTED, fontsize=9)
    return save(fig, out)


def _bars(ax, labels, vals, colors, text):
    y = range(len(vals))[::-1]
    ax.barh(list(y), vals, height=0.5, color=colors)
    for i, val in zip(y, vals):
        ax.text(val + max(vals) * 0.012, i, text(val), va="center")
    ax.set_yticks(list(y), labels, color=INK)
    ax.xaxis.set_visible(False)
    ax.spines[["bottom", "left"]].set_visible(False)


def scenarios_png(values: dict, out: Path) -> Path:
    """First-year cost of each way to run the app."""
    ways = (("The plan: Replit and Haiku", "haiku"), ("Earlier: Replit and Sonnet", "replit_sonnet"), ("Replit, mix of Haiku and Sonnet", "mixed"),
            ("Amazon and Haiku, with the most credits", "aws_credits"), ("Amazon and Haiku, no credits", "aws_nocredits"))
    fig, ax = plt.subplots(figsize=(6.7, 2.3))
    _bars(ax, [w for w, _ in ways], [values[f"scen_cost_y1_{k}"] for _, k in ways], [TEAL if k == "haiku" else REST for _, k in ways], usd)
    return save(fig, out)


def waves_png(values: dict, out: Path) -> Path:
    """Muslim population of each country, by launch wave."""
    rows = [(name, pop, wave) for _, name, wave, _, pop, *_ in values["tbl_countries"] if wave]
    fig, ax = plt.subplots(figsize=(6.7, 4.1))
    _bars(ax, [r[0] for r in rows], [r[1] for r in rows], [WAVES[r[2]] for r in rows], lambda x: f"{x:,.0f}" if x >= 10 else f"{x:,.1f}")
    ax.legend([plt.Rectangle((0, 0), 1, 1, color=c) for c in WAVES.values()],
              [f"Wave {w}, from {values[f'wave{w}_when']}" for w in WAVES], frameon=False, loc="lower right")
    return save(fig, out)


def ads_png(values: dict, out: Path) -> Path:
    """What an install from ads costs against the most IQRA can pay for it."""
    rows = sorted(values["tbl_ads"], key=lambda r: r[2] / r[1], reverse=True)
    fig, ax = plt.subplots(figsize=(6.7, 4.2))
    y = list(range(len(rows)))[::-1]
    ax.hlines(y, [r[2] for r in rows], [r[1] for r in rows], color=REST, lw=2)
    ax.plot([r[2] for r in rows], y, "o", color=TEAL, ms=8, mec="white", mew=1.2, label="The most IQRA can pay for an install")
    ax.plot([r[1] for r in rows], y, "D", color=ORANGE, ms=7, mec="white", mew=1.2, label="What an install from ads costs (estimate)")
    ax.set_yticks(y, [r[0] for r in rows], color=INK)
    ax.set_xlim(0)
    ax.grid(True, axis="x")
    ax.spines["left"].set_visible(False)
    ax.xaxis.set_major_formatter(FuncFormatter(lambda t, _: usd(t, 2)))
    ax.set_xlabel("US dollars per install")
    ax.legend(frameon=False, loc="lower left", bbox_to_anchor=(0, 1), ncols=2)
    return save(fig, out)


def whatif_png(values: dict, out: Path) -> Path:
    """Profit after 14 months against free installs, for three shares of installs that subscribe."""
    v = values
    fig, ax = plt.subplots(figsize=(6.7, 3.2))
    for i, (color, marker) in enumerate(((TEAL, "o"), (ORANGE, "D"), (VIOLET, "s"))):
        xs, ys = [v[f"what_inst_{i}_{j}"] for j in range(3)], [v[f"what_profit_{i}_{j}"] for j in range(3)]
        share = f"{v[f'what_conv_{i}_0'] * 100:.1f}".removesuffix(".0")
        ax.plot(xs, ys, color=color, marker=marker, ms=7, mec="white", mew=1.2, label=f"{share}%")
        ax.annotate(f"{share}% subscribe", (xs[-1], ys[-1]), (9, 0), textcoords="offset points", va="center",
                    bbox={"fc": "white", "ec": "none", "pad": 1.5})
    ax.axhline(0, color=INK, lw=1)
    ax.set_xticks(xs, [f"{x:,}" for x in xs])
    ax.set_xlim(xs[0] - 100, xs[-1] + 1000)
    ax.grid(True, axis="y")
    ax.spines[["left", "bottom"]].set_visible(False)
    ax.yaxis.set_major_formatter(FuncFormatter(lambda t, _: usd(t)))
    ax.set_xlabel("Free installs a month")
    ax.set_ylabel("Profit after tax, US dollars")
    return save(fig, out)


CHARTS = {f.__name__.removesuffix("_png"): f for f in (waterfall_png, breakeven_png, scenarios_png, waves_png, ads_png, whatif_png)}


if __name__ == "__main__":  # draw every chart once from values.json, so a broken chart stops make_all.sh before the book
    import tempfile

    from build.export_values import load_values
    with tempfile.TemporaryDirectory() as d:
        for name, draw in CHARTS.items():
            draw(load_values(), Path(d) / f"{name}.png")
    print(f"{len(CHARTS)} charts drawn")
