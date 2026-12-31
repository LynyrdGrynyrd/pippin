#!/usr/bin/env bash
# Every step from the raw files to the tables the app ships. Keep DATA, LOCKED and RAW outside the repo.
#
#   PYTHON=venv/bin/python DATA=... LOCKED=... RAW=... bash scripts/launch-odds/run.sh download extract facts models forecasts tests table
#
# `score` scores the development forecasts. `locked` builds the facts and the forecasts of the locked years and scores nothing.
# `final` scores the locked years, once: it refuses to when a result is there. `page` writes the numbers of the accuracy page; TRACED is the file
# with the names looked up by hand. `rates` makes the two rates the accuracy page sets beside the odds.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
py() { "${PYTHON:-python3}" -BEs "$here/$1" "${@:2}"; }
version=${VERSION:-$(date +%Y-%m)}
# The last year of each is the one that ships; the others are for development. Set these to train some of them only.
launch=${LAUNCH-2012 2014 2016 2018} survival=${SURVIVAL-2009 2011 2013}

download() {
  for f in case_file/data_0 owner/data_0 owner/data_1 classification/data_0 design_search/data_0 event/data_{0,1,2} statement/data_{0,1,2,3}; do
    curl -fsSL --retry 5 -C - --create-dirs -o "$RAW/$f.parquet" "https://huggingface.co/datasets/illeatmyhat/uspto-trademarks/resolve/main/data/$f.parquet"
  done
}

extract() { py extract.py --raw "$RAW" --out "$DATA/tm" --locked "$LOCKED"; }

facts() { py facts.py --data "$DATA" --from 1994-01-01 --to 2018-01-01; }

models() {
  mkdir -p "$DATA/models"
  for y in $launch; do
    py card.py --data "$DATA" --target launch --origin "$y-01-01"
    py trees.py --data "$DATA" --target launch --origin "$y-01-01"
    py first_trial.py --data "$DATA" --origin "$y-01-01"
    py first_trial.py --data "$DATA" --origin "$y-01-01" --with-flags
  done
  for y in $survival; do
    py card.py --data "$DATA" --target survival --origin "$y-01-01"
    py trees.py --data "$DATA" --target survival --origin "$y-01-01"
  done
}

# forecast TARGET YEAR MODELS, then what forecast.py takes besides
forecast() {
  local target=$1 y=$2 models=$3 out="$DATA/forecasts"
  mkdir -p "$out"
  for m in $models; do
    local more=()
    [ "$m" = card ] && more=(--rates "$out/${target}_rates_$y.json" --groups "$out/${target}_groups_$y.parquet")
    py forecast.py --data "$DATA" --target "$target" --model "$m" --origin "$y-01-01" "${more[@]}" "${@:4}"
  done
}

forecasts() {
  for y in 2012 2014 2016; do forecast launch "$y" 'card trees first_trial first_trial_flags'; done
  for y in 2009 2011 2013; do forecast survival "$y" 'card trees'; done
}

score() {
  for f in launch_{card,trees,first_trial,first_trial_flags}_{2012,2014,2016} survival_{card,trees}_{2009,2011}; do
    local target=${f%%_*} y=${f##*_}
    py score.py dev --data "$DATA" --target "$target" --origin "$y" --forecast "$DATA/forecasts/$f.parquet" --name "$f" \
      --train-rates "$DATA/forecasts/${target}_rates_$y.json" --groups "$DATA/forecasts/${target}_groups_$y.parquet"
  done
}

tests() {
  py test_words.py --data "$DATA"
  py test_card.py --data "$DATA" --launch 2018-01-01 --survival 2013-01-01
  py test_facts.py --data "$DATA" --day 2004-11-01
}

locked() {
  py facts.py --data "$DATA" --milestones "$LOCKED/milestones.parquet" --from 2018-01-01 --to 2022-01-01 --out "$LOCKED/facts"
  py test_facts.py --data "$DATA" --milestones "$LOCKED/milestones.parquet" --day 2020-06-01 --tmp "$LOCKED/tmp/test_facts"
  forecast launch 2018 'card trees first_trial first_trial_flags' --years 4 --facts "$LOCKED/facts"
}

final() {
  for set in launch:2018:test_a launch:2018:test_b survival:2013:survival_test; do
    local target year name f="$DATA/forecasts" models='card trees own_class own_overall' each=()
    IFS=: read -r target year name <<< "$set"
    [ "$target" = launch ] && models+=' first_trial first_trial_flags'
    for m in $models; do each+=(--forecast "${m/first_trial/trial1}=$f/${target}_${m}_$year.parquet"); done
    py score.py final --data "$DATA" --target "$target" --set "$name" "${each[@]}" --locked "$LOCKED" --out "$DATA/final_$name.json" \
      --train-rates "$f/${target}_rates_$year.json" --groups "$f/${target}_groups_$year.parquet"
  done
}

page() {
  py accuracy_json.py --launch "$DATA/final_test_a.json" --launch "$DATA/final_test_b.json" --survival "$DATA/final_survival_test.json" \
    --table "$here/../../modules/financials/model/launch-odds-table.json" --labels "$DATA/tm/labels.parquet" --traced "$TRACED" \
    --chemicals "$DATA/epa_rates.json" --awards "$DATA/sbir_rates.json" --out "$here/../../modules/methodology/model/launch-odds-accuracy.json"
}

table() {
  py app_table.py --launch "$DATA/models/launch_card_2018.json" --launch-words "$DATA/models/launch_words_2018.json" \
    --survival "$DATA/models/survival_card_2013.json" --survival-words "$DATA/models/survival_words_2013.json" \
    --features "$DATA/facts/features.parquet" --labels "$DATA/tm/labels.parquet" --version "$version" --out "$here/../../modules/financials/model"
}

rates() {
  py epa.py --cache "$RAW/epa" --out "$DATA/epa_rates.json"
  [ -f "$RAW/awards.csv" ] || curl -fsSL --create-dirs -o "$RAW/awards.csv" https://data.www.sbir.gov/mod_awarddatapublic_no_abstract/award_data_no_abstract.csv
  py sbir.py --awards "$RAW/awards.csv" --out "$DATA/sbir_rates.json"
}

for step in "$@"; do "$step"; done
