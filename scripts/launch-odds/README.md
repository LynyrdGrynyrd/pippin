# Launch odds

How often planned product names reached the market, and were still registered 7.5 years later, learned from US
trademark filings made before launch. These scripts make `modules/financials/model/launch-odds-table.json` and
`launch-odds-words.json`. No raw data is in this repository.

A US intent-to-use filing says that a company plans to sell under a name it doesn't use yet. To register the name, the
company must swear that it uses it in commerce. So "registered, with a statement of use on file" stands for "reached the
market". It says nothing about profit.

| Word | Meaning |
|-|-|
| planned | filed on intent to use and no other basis |
| allowed | the office sent a notice of allowance; every odds is of allowed names |
| launched | registered, with a statement of use (or an amendment to allege use) on file |
| survived | launched, and not cancelled within 90 months of registration |

An owner abroad can register on a registration at home and never show use. Among the names filed from 2012 to 2017 that is 7.5% of those
registered from abroad and 0.04% of those from the US. Such a name counts as not launched, known the day it was registered, and survival is not asked of it.

## Data

[illeatmyhat/uspto-trademarks](https://huggingface.co/datasets/illeatmyhat/uspto-trademarks) (public domain, built by a
third party from the US trademark office's daily files, to 2026-11-30). Use `case_file/data_0`, `owner/data_0` and `data_1`, `event/data_0` to `data_2` and `statement/data_0` to `data_3`:
the later files are older copies. `run.sh download` fetches them.

`extract.py` writes two folders. `DATA/tm` has nothing of what became of names filed from 2018 on, and no cancellation of a name filed from 2013 on.
`LOCKED` has all of it. No model is chosen, and nothing is looked up, in `LOCKED`.

## Rules

- **Filing-day facts only.** A fact counts what was on record before the filing day. `test_facts.py` removes everything later from the
  files and checks that no fact changes. An abandoned case that is revived can be allowed after its abandonment, so an allowance counts from its own date.
- **Fields that change after launch are out**: the lawyer, the length of the goods description, the number of classes,
  disclaimers, priority claims, and any owner but the original applicant. They were found by comparing the office's daily files before and after each outcome.
  - The lawyer's name is filled in or dropped as a case goes on, so even whether there is one tells the outcome.
  - The standard-character flag was added to some old names after launch. Drawing codes 1 and 4 both mean plain letters (1 until November 2003, 4 since, and
    some launched names were recoded), so they count as one.
  - "(Based on Intent to Use)" stays in the goods text of names that were never launched and goes when use is proved, so it is cut before words are read.
    So are the marks the office adds to registered goods text: `[deleted]`, `((deleted))` and `*added*`.
  - The file keeps only the last count of extensions, which tells how long a name waited in the end. A dated extension of an earlier case is used; the count never is.
  - Two filings with the same goods wording are not compared: the wording is edited at launch.
- **A case divided from another after filing is in no count and no training row.** It carries its parent's filing date.
- **A forecast from a given day learns only from outcomes known by that day.** Recent names whose fate is known are the quick ones, so `rows.py` weights them to
  stand in for the slow ones.
- **Word odds come from many owners**: a word needs 50 of them, and none may hold a fifth of its filings.
- **The last years are scored once**, with `score.py final` (`run.sh final`), which refuses to run again. The published scores came from an earlier copy of it; with
  development years in place of the locked ones, both give the same numbers.

## Recipe

The app's odds are a card: a base, points for each answer, points for four pairs of answers (launch only), and what the words of the description add.

- **Launch**: 11 questions and 4 pairs with the number of earlier filings (logistic regression, ridge 5; pairs 20), on names allowed in the 8 years before the origin.
- **Survival**: the same 11 questions and the share of old registrations kept (ridge 20), on names registered 7 to 10 years before. The rate moves,
  so the names decided in the last year set the level.
- **Words**: one weight per word, learned beside the fixed points on names filed 5.5 to 11.5 years before (launch) or registered 7 to 12.5 years before
  (survival). Each filing gives a few random words, as a person would type. Their sum is divided by the root of how many match.

`trees.py` is an upper mark: boosted trees on every allowed fact. `first_trial.py` is the first trial's model on filing-day facts, as something to beat;
`--with-flags` adds back the lawyer and the standard-character flag, to show what they carried. Neither ships.

## Results

The locked years, scored once on 2026-12-31 with the odds the app ships. AUC, skill and the tenths are as explained below.

| Years filed | Model | Names | Launched or survived | Mean odds | AUC | Brier | Skill | Lowest and highest tenth |
|-|-|-|-|-|-|-|-|-|
| launch 2018-2019 | card (ships) | 322,587 | 52.6% | 53.2% | 0.628 | 0.2366 | 4.5% | 32%, 70% |
| launch 2018-2019 | trees | 322,587 | 52.6% | 53.7% | 0.652 | 0.2313 | 6.6% | 27%, 74% |
| launch 2018-2019 | first trial | 322,587 | 52.6% | 51.4% | 0.601 | 0.2423 | 2.1% | 37%, 68% |
| launch 2018-2019 | first trial with flags | 322,587 | 52.6% | 51.8% | 0.613 | 0.2403 | 2.9% | 33%, 68% |
| launch 2020-2021 | card (ships) | 355,762 | 50.7% | 53.3% | 0.623 | 0.2387 | 4.0% | 31%, 69% |
| launch 2020-2021 | trees | 355,762 | 50.7% | 53.5% | 0.648 | 0.2335 | 6.1% | 27%, 73% |
| launch 2020-2021 | first trial | 355,762 | 50.7% | 51.3% | 0.602 | 0.2427 | 2.4% | 36%, 67% |
| launch 2020-2021 | first trial with flags | 355,762 | 50.7% | 51.9% | 0.616 | 0.2403 | 3.4% | 31%, 68% |
| survival 2013-2014 | card (ships) | 140,651 | 45.7% | 46.7% | 0.618 | 0.2375 | 3.1% | 32%, 66% |
| survival 2013-2014 | trees | 140,651 | 45.7% | 46.7% | 0.633 | 0.2345 | 4.3% | 30%, 69% |

The card beat the overall rate and the rate by product type on each set, with the 95% interval (whole owners resampled) above zero. It failed where the development years
said it would: the survival odds of owners with 500 filings or more came out 10 points too low, and no better than the rate by product type. The app says so beside them
(`LAUNCH_MISSES`), and the Launch odds page lists every group that was off.

Development years, two years of filings each. AUC is the chance that a name that launched had higher odds than one that did not. Skill is the share of the squared
error of a table by product type (the card's own training rows) that the odds take away.

| Years filed | Model | Names | Launched or survived | Mean odds | AUC | Brier | Skill | Lowest and highest tenth |
|-|-|-|-|-|-|-|-|-|
| launch 2012-2013 | card (ships) | 254,704 | 53.7% | 48.7% | 0.629 | 0.2379 | 4.4% | 32%, 72% |
| launch 2012-2013 | trees | 254,704 | 53.7% | 50.2% | 0.651 | 0.2317 | 6.9% | 27%, 75% |
| launch 2012-2013 | first trial | 254,704 | 53.7% | 49.0% | 0.601 | 0.2427 | 2.5% | 37%, 69% |
| launch 2012-2013 | first trial with flags | 254,704 | 53.7% | 48.9% | 0.613 | 0.2409 | 3.2% | 35%, 70% |
| launch 2014-2015 | card (ships) | 279,592 | 53.4% | 50.1% | 0.628 | 0.2370 | 4.6% | 32%, 71% |
| launch 2014-2015 | trees | 279,592 | 53.4% | 51.2% | 0.652 | 0.2309 | 7.1% | 27%, 75% |
| launch 2014-2015 | first trial | 279,592 | 53.4% | 49.0% | 0.603 | 0.2426 | 2.4% | 38%, 70% |
| launch 2014-2015 | first trial with flags | 279,592 | 53.4% | 49.2% | 0.613 | 0.2407 | 3.1% | 35%, 70% |
| launch 2016-2017 | card (ships) | 297,309 | 53.4% | 52.0% | 0.627 | 0.2365 | 4.5% | 32%, 71% |
| launch 2016-2017 | trees | 297,309 | 53.4% | 53.1% | 0.652 | 0.2307 | 6.8% | 28%, 75% |
| launch 2016-2017 | first trial | 297,309 | 53.4% | 50.1% | 0.606 | 0.2413 | 2.5% | 36%, 69% |
| launch 2016-2017 | first trial with flags | 297,309 | 53.4% | 50.1% | 0.616 | 0.2397 | 3.2% | 33%, 70% |
| survival 2009-2010 | card (ships) | 117,150 | 46.7% | 43.8% | 0.611 | 0.2402 | 2.4% | 33%, 66% |
| survival 2009-2010 | trees | 117,150 | 46.7% | 43.9% | 0.626 | 0.2374 | 3.6% | 32%, 68% |
| survival 2011-2012 | card (ships) | 131,881 | 45.6% | 44.7% | 0.618 | 0.2374 | 2.8% | 32%, 66% |
| survival 2011-2012 | trees | 131,881 | 45.6% | 44.9% | 0.634 | 0.2345 | 4.0% | 30%, 68% |

The card stays ahead of the plain table in every group of owners but one: for the survival of names from owners with 500 filings or more it was worse than the table
(skill against the scorer's own table by product type: -5% in 2009-10, -2% in 2011-12) and gave 10 to 14 points too little. In 2012-13 the launch odds were 5 points too low overall.

## Files

| File | What it does |
|-|-|
| `run.sh` | every command, from the raw files to the app's tables |
| `extract.py`, `compare.py` | the tables from the raw files; whether two folders of tables are equal, without showing a value |
| `facts.py`: `features.py`, `record.py`, `keep.py` | filing-day facts: the name and the owner's counts; the owner's dated record; registrations kept |
| `questions.py`, `rows.py`, `words.py`, `lib.py` | the app's questions; training rows; the word rule and its fit; shared code |
| `card.py`, `trees.py`, `first_trial.py` | the models |
| `forecast.py`, `score.py` | forecasts for the years from an origin; their score |
| `app_table.py`, `accuracy_json.py` | what the app loads: the table and words; the accuracy page's numbers |
| `epa.py`, `sbir.py` | the two rates the accuracy page sets beside them: new chemicals made, research awards that got a second phase |
| `test_facts.py`, `test_words.py`, `test_card.py`, `app_odds.ts` | tests; the last asks the app's own code |

## Run

Python 3.13 with duckdb 2.0.1, lightgbm 4.7.0, pandas 3.1.2, scikit-learn 1.10.0, scipy and pyarrow (all MIT, BSD or Apache-2.0). None of it ships
in the app. `extract` takes 9 GB of memory, the rest 5 GB.

```sh
export PYTHON=/path/to/venv/bin/python DATA=/data/launch LOCKED=/data/locked RAW=/data/raw
bash scripts/launch-odds/run.sh download extract facts models forecasts score tests
VERSION=2027-01 bash scripts/launch-odds/run.sh table
```

`run.sh table` runs `app_table.py` with the launch card of 2018 and the survival card of 2013:

```sh
python app_table.py --launch DATA/models/launch_card_2018.json --launch-words DATA/models/launch_words_2018.json \
  --survival DATA/models/survival_card_2013.json --survival-words DATA/models/survival_words_2013.json \
  --features DATA/facts/features.parquet --labels DATA/tm/labels.parquet --version 2027-01 --out ../../modules/financials/model
```

`run.sh locked` builds the facts and forecasts of the names filed from 2018 to 2021. For those it reads the dated events of `LOCKED`, only as far as each filing day, and scores nothing.
`run.sh final` then scores the locked years, once, and `run.sh page` writes the accuracy page's numbers. It needs TRACED, a JSON file with what looking names up on the web found (`traced` in
`modules/methodology/model/launch-odds-accuracy.json`).
`run.sh rates` makes the two other rates, `DATA/epa_rates.json` and `DATA/sbir_rates.json`. Its first run downloads for a few minutes.
