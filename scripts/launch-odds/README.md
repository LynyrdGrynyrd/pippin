# Launch odds

How often planned product names reached the market, and were still registered 7.5 years later, learned from US
trademark filings made before launch. These scripts make the numbers in `modules/financials/model/launch-odds-table.json`.
No raw data is in this repository.

A US intent-to-use filing says that a company plans to sell under a name it doesn't use yet. To register the name, the
company must prove that it uses it in commerce. So "registered" stands for "reached the market". It says nothing about profit.

## Data

[illeatmyhat/uspto-trademarks](https://huggingface.co/datasets/illeatmyhat/uspto-trademarks) (public domain, built by a
third party from the US trademark office's daily files). Use `case_file/data_0` only: `data_1`, `data_2` and `owner/data_2` are older copies.

## Rules

- **Filing-day facts only.** `features.py` counts what was on record before the filing day. `test_features.py` removes
  everything later from the files and checks that no fact changes.
- **Fields that change after launch are out**: which lawyer, the length of the goods description, the number of classes,
  disclaimers, priority claims, and any owner but the original applicant. They were found by comparing the office's daily files before and after each outcome.
- **A forecast from a given day learns only from outcomes known by that day**, and from years old enough for slow launches to be in.
- **The last years are scored once.**

## Setup

Python 3.13 with duckdb 2.0.1, lightgbm 4.7.0, pandas 3.1.2, scikit-learn 1.10.0 and pyarrow (all MIT, BSD or Apache-2.0). None of it ships in the app.
