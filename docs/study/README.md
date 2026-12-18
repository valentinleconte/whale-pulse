# Which whale orders really move the market?

**Question.** whale-pulse used to play every BTC order of the 50 whales, down to a few dollars. Do the
small ones mean anything, or are they noise?

**Answer.** Noise, as far as the price is concerned. Only **aggressive orders of about $300k or more**
push the price measurably. That is now what the piece plays (`MOVER_MIN_NOTIONAL` in `src/config.ts`).

## Method

- **Orders:** every BTC fill of the 50 whales (list of 2026-12-18, 10:57 UTC) from 18 November to 18 December
  2026, partial fills of one order at one instant merged: 31 548 orders, $2.66B.
- **Aggressive or passive:** an aggressive order executes at once against resting orders (`crossed: true`);
  a passive one waits in the book until someone hits it.
- **Price:** BTC/USDT on Binance, one price per second. Hyperliquid's own fine-grained candles don't go back far enough.
- **Push:** how far the price goes *in the order's direction* from the second before the order to 10 s after,
  minus what it does at up to 20 comparable moments: same move over the past minute, within ±3 h, at least
  2 min away. Without that correction, a whale that follows a move would look like its cause.
- **Uncertainty:** 95 % intervals from resampling whole hours, because the orders of one burst aren't independent.
  An interval that contains 0 means *no effect shown*, not *proof of no effect*.

1 basis point (bp) = 0.01 %.

## Results

| Orders | Count | Whales | Share of orders | Share of money | Push, bps [95 % CI] |
|---|---|---|---|---|---|
| Aggressive, < $10k | 2 050 | 19 | 6.5 % | 0.4 % | +0.46 [−0.33; +1.13] |
| Aggressive, $10k–100k | 1 517 | 26 | 4.8 % | 1.6 % | −0.35 [−1.05; +0.51] |
| Aggressive, $100k–300k | 660 | 25 | 2.1 % | 5.8 % | +0.68 [−0.78; +2.28] |
| Aggressive, $300k–1M | 352 | 28 | 1.1 % | 7.9 % | +2.26 [+0.91; +3.79] |
| Aggressive, $1M–3M | 809 | 22 | 2.6 % | 41.4 % | +3.09 [+1.83; +4.40] |
| Aggressive, ≥ $3M | 61 | 17 | 0.2 % | 16.4 % | +8.75 [+3.07; +16.29] |
| **Aggressive, < $300k** | 4 227 | 35 | 13.4 % | 7.7 % | +0.17 [−0.35; +0.71] |
| **Aggressive, ≥ $300k** | 1 222 | 34 | 3.9 % | 65.7 % | **+3.38 [+2.30; +4.41]** |
| Passive, ≥ $300k | 439 | 22 | 1.4 % | 14.9 % | −0.24 [−1.57; +1.26] |
| All orders < $10k | 22 797 | 40 | 72.3 % | 2.0 % | −0.42 [−0.63; −0.17] |

- **72 % of the orders were under $10k, for 2 % of the money.**
- Orders under $10k, taken together, have a slightly *negative* push. Most of them are passive, and a resting
  buy order is filled precisely when the price comes down to it: the price moves the order, not the reverse.
- The same size placed passively pushes nothing.

### Does it hold?

| Aggressive, ≥ $300k | Count | Push, bps [95 % CI] |
|---|---|---|
| First half of the sample | 611 | +1.97 [+0.92; +3.01] |
| Second half | 611 | +4.13 [+2.45; +5.70] |
| Without the 2 most active whales | 672 | +2.90 [+1.59; +4.27] |
| Only whales with a full history | 1 186 | +3.10 [+2.13; +4.15] |
| After 60 s instead of 10 s | 1 222 | +1.20 [−1.70; +4.05] |
| After 5 min instead of 10 s | 1 222 | −1.30 [−7.89; +4.80] |
| *Smaller slices adding up to $300k* | 383 | +0.78 [−2.25; +3.67] |

- It holds in both halves and without the two busiest whales.
- It is small (about 0.03 %) and no longer distinguishable after a minute. **It is not a trading signal.**
- A whale cutting a big order into slices under $300k shows no clear effect, so slices aren't added up.

As a sanity check, the order book was sampled for about 3 minutes on 18 December: the median amount resting
within 1 bp of the price was $557k on each side. An order has to be of that order of magnitude to move it.

## Limits

- **One month, mostly falling.** Nothing says the threshold is the same in another regime.
- **The threshold was found on the same data it is tested on.** The two halves agree, but it isn't an
  independent confirmation. $300k is a round number between a band with no visible effect ($100k–300k) and one
  with an effect ($300k–1M), not a precise boundary.
- **Whales chosen with hindsight:** they are the big, profitable accounts of 18 December.
- **6 of the 50 whales have a partial history:** Hyperliquid no longer serves their oldest fills.
- **Binance isn't Hyperliquid.** A push that stayed on Hyperliquid alone would be missed.
- The comparison removes the previous minute's trend, not everything: whales may act on the same news as everyone else.

## Run it again

```bash
npm run study                # download the last 30 days into .study/, then analyse; long, rate-limited on purpose
npm run study -- --cached    # analyse again what was downloaded
```

The numbers will differ: the window slides and the whale list changes. The raw data isn't committed. The table
above was produced by `--cached` on data downloaded on 18 December.
