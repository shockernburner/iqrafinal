"""Ball-park IQRA prices under the founder's worst-case rules (see docs/PRICING.md).

Change an input below and run:  python3 docs/pricing_calc.py
"""
import math

# Founder's rules
STORE_FEE = 0.30        # every sale, Apple or Google
VAT = 0.20              # included in the price the customer pays
SG_TAX = 0.17           # Singapore company tax on profit
BUYER_SHARE = 0.05      # 5% of users buy; each buyer carries the rest
TRIAL_SONNET_QS = 5     # free Sonnet questions...
TRIAL_MONTHS = 3        # ...within the first 3 months
DAILY_FREE_HAIKU = 1    # then 1 free Haiku question a day
RAMADAN_DISCOUNT = 0.20
RAMADAN_MIN_PROFIT = 0.20  # after-tax profit / all costs, at the discounted price

# Added assumptions (worst case; update from the server's "Answered with" logs)
SONNET_PER_ANSWER = 0.07
HAIKU_PER_ANSWER = 0.004
HOSTING_PER_ANSWER = 0.0003

PRODUCTS = [("20 questions", 20, True), ("100 questions", 100, True), ("200 questions", 200, True),
            ("1,000 questions", 1000, True), ("API, 1,000 answers", 1000, False)]


def main():
    sonnet = SONNET_PER_ANSWER + HOSTING_PER_ANSWER
    haiku = HAIKU_PER_ANSWER + HOSTING_PER_ANSWER
    free_user = max(TRIAL_SONNET_QS * sonnet / TRIAL_MONTHS, 30 * DAILY_FREE_HAIKU * haiku)
    per_buyer = free_user / BUYER_SHARE  # 19 free users plus the buyer's own free use, one purchase a month
    kept = (1 - STORE_FEE) / (1 + VAT)  # share of the price that reaches IQRA
    need = (1 + RAMADAN_MIN_PROFIT / (1 - SG_TAX)) / (1 - RAMADAN_DISCOUNT)  # net revenue / cost
    print(f"Free user, worst month ${free_user:.3f}; carried per buyer ${per_buyer:.2f}; "
          f"kept {kept:.1%} of price; price = cost x {need / kept:.2f}")
    print(f"{'Product':20} {'Costs':>8} {'Price':>8} {'Ramadan':>8}  Profit full / Ramadan")
    for name, qs, carries_free in PRODUCTS:
        cost = qs * sonnet + (per_buyer if carries_free else 0)
        price = math.ceil(need * cost / kept) - 0.01
        net = price * kept
        full = (net - cost) * (1 - SG_TAX) / cost
        ram = (net * (1 - RAMADAN_DISCOUNT) - cost) * (1 - SG_TAX) / cost
        print(f"{name:20} {cost:8.2f} {price:8.2f} {price * (1 - RAMADAN_DISCOUNT):8.2f}  {full:.0%} / {ram:.0%}")


if __name__ == "__main__":
    main()
