"""Check IQRA's agreed prices against the founder's worst-case rules (see docs/PRICING.md).

Change an input below and run:  python3 docs/pricing_calc.py
It prints each product's costs, profit at the full price and at the Ramadan price,
and the lowest full price that would still meet the Ramadan rule.
"""
import math

# Founder's rules
STORE_FEE = 0.30        # every sale, Apple or Google
VAT = 0.20              # included in the price the customer pays
SG_TAX = 0.17           # Singapore company tax on profit
BUYER_SHARE = 0.05      # 5% of users buy; each buyer carries the rest
TRIAL_SONNET_QS = 5     # free Sonnet questions...
TRIAL_MONTHS = 3        # ...within 3 months of the first question
DAILY_FREE_HAIKU = 1    # then 1 free Haiku question a day
RAMADAN_DISCOUNT = 0.40
RAMADAN_MIN_PROFIT = 0.20  # after-tax profit / all costs, at the Ramadan price

# Added assumptions (worst case; update from the server's "Answered with" logs)
SONNET_PER_ANSWER = 0.07
HAIKU_PER_ANSWER = 0.004
HOSTING_PER_ANSWER = 0.0003
PER_ATTACHMENT_CREDIT = 0.08  # 10 pages at $0.007 (text and image), plus one re-read
PER_VOICE_MINUTE = 0.06  # speech-to-text, two short Sonnet replies (30 s minimum a question), ~800 characters spoken

# Agreed prices (15 December 2026): (name, questions, carries free users, full price, Ramadan price)
PRODUCTS = [
    ("20 questions", 20, True, 14.99, 8.99),
    ("100 questions", 100, True, 34.99, 20.99),
    ("200 questions", 200, True, 59.99, 35.99),
    ("1,000 questions", 1000, True, 259.99, 155.99),
    ("API, 1,000 answers", 1000, False, 249.99, 149.99),
]
# Attachment-credit packs: paid only, so they carry no free users. (name, credits, full, Ramadan)
ATTACHMENT_PACKS = [
    ("20 attachment cr.", 20, 9.99, 5.99),
    ("100 attachment cr.", 100, 29.99, 17.99),
]
# Voice call minute packs: paid only. (name, minutes, full, Ramadan)
VOICE_PACKS = [
    ("30 voice minutes", 30, 9.99, 5.99),
    ("120 voice minutes", 120, 29.99, 17.99),
    ("300 voice minutes", 300, 69.99, 41.99),
]


def main():
    sonnet = SONNET_PER_ANSWER + HOSTING_PER_ANSWER
    haiku = HAIKU_PER_ANSWER + HOSTING_PER_ANSWER
    free_user = max(TRIAL_SONNET_QS * sonnet / TRIAL_MONTHS, 30 * DAILY_FREE_HAIKU * haiku)
    per_buyer = free_user / BUYER_SHARE  # 19 free users plus the buyer's own free use, one purchase a month
    kept = (1 - STORE_FEE) / (1 + VAT)  # share of the price that reaches IQRA
    need = (1 + RAMADAN_MIN_PROFIT / (1 - SG_TAX)) / (1 - RAMADAN_DISCOUNT)  # full net revenue / costs

    def profit(price, cost):
        return (price * kept - cost) * (1 - SG_TAX) / cost

    print(f"Free user, worst month ${free_user:.3f}; carried per buyer ${per_buyer:.2f}; kept {kept:.1%} of price")
    print(f"{'Product':20} {'Costs':>7} {'Full':>8} {'Ramadan':>8}  {'Profit full / Ramadan':22} Lowest full price")
    ok = True
    rows = [(name, qs * sonnet + (per_buyer if carries_free else 0), full, ramadan)
            for name, qs, carries_free, full, ramadan in PRODUCTS]
    rows += [(name, credits * PER_ATTACHMENT_CREDIT, full, ramadan) for name, credits, full, ramadan in ATTACHMENT_PACKS]
    rows += [(name, minutes * PER_VOICE_MINUTE, full, ramadan) for name, minutes, full, ramadan in VOICE_PACKS]
    for name, cost, full, ramadan in rows:
        lowest = math.ceil(need * cost / kept) - 0.01
        meets = profit(ramadan, cost) >= RAMADAN_MIN_PROFIT and abs(full * (1 - RAMADAN_DISCOUNT) - ramadan) < 0.01
        ok &= meets
        print(f"{name:20} {cost:7.2f} {full:8.2f} {ramadan:8.2f}  "
              f"{profit(full, cost):>4.0%} / {profit(ramadan, cost):<4.0%}{'':12} {lowest:8.2f}{'' if meets else '  <- breaks the rules'}")
    print("All prices meet the rules." if ok else "Some prices break the rules.")


if __name__ == "__main__":
    main()
