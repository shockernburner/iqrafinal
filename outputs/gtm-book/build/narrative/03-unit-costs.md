# Unit costs

> Haiku costs about {{cost_1k_haiku|usd}} per 1,000 answers. Sonnet costs {{sonnet_times_haiku|int}} times as much.
> A Plus subscriber costs IQRA about {{cost_plus_sub_m|usd}} a month, and a Premium subscriber about {{cost_premium_sub_m|usd}}.
> Today's biggest bill is storage, not AI. After launch, the database running time costs more than storage.

## What one answer costs

Haiku and Sonnet are two AI models made by Anthropic. Haiku is the smaller and cheaper one, and it is the plan.

| AI model | Cost of 1,000 answers | How we know |
|---|---|---|
| **Haiku 5.5, the plan** | **{{cost_1k_haiku|usd}}** | Worked out from Anthropic's price list, not measured yet |
| Haiku and Sonnet mix | {{cost_1k_mixed|usd}} | {{in_haiku_share_mixed|pct}} of answers from Haiku, the rest from Sonnet |
| Sonnet 5.5, the earlier model | {{cost_1k_sonnet|usd}} | Measured on IQRA's own usage |

**Check that Haiku is really answering.** The live app asks Haiku 5.5 first and falls back to Sonnet. We have not confirmed that Replit offers Haiku 5.5. Look in the Replit logs for "Answered with claude-haiku-5-5". If it is not there, IQRA needs its own Anthropic account and key.

## What one user costs

@table user_costs | What one user costs IQRA each month

These figures cover AI, voice, uploads and server time. They assume {{in_q_per_day_plus|int}} questions a day from a Plus subscriber and {{in_q_per_day_premium|int}} from a Premium one.

Voice makes up {{voice_share_premium|pct0}} of what a Premium subscriber costs, at {{in_voice_min_per_month_premium|int}} minutes a month. We could not read Google's voice price from its page, so the forecast uses a deliberately cautious {{voice_hour|usd}} for an hour of speech.

## Today's bill: storage first

IQRA's Replit bill for the last three months was about {{replit_90d_total|usd0}}. Storage was {{in_replit_90d_storage|usd0}} of it, or {{replit_storage_share|pct0}}. AI was only {{in_replit_90d_ai|usd0}}.

That bill points to a database of about {{in_storage_gib_now|int}} GiB (a GiB is roughly a gigabyte). The team expected about {{in_storage_expected_gib|num}}. By the end of the forecast it reaches {{db_size_end|num}}, close to Replit's limit of {{in_replit_db_limit_gib|int}}.

So the first job is to find out why it is so large.

**After launch, running time becomes the biggest Replit line.** Once the app is live, users in many time zones keep the database awake almost all the time, so the forecast charges it for {{in_db_active_hours_month|int}} hours a month. At Replit's {{in_replit_pg_compute_per_hour|usd}} an hour that is about {{db_cost_month|usd0}} a month, against about {{storage_cost_m12|usd0}} for storage. Letting the database sleep is already built into the live app, but it saves money only when nobody is using IQRA.

@table storage | Ways to cut the storage bill. They overlap, so do not add them up.
