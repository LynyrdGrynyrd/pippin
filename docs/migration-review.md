# Migration review

Open **Migration** and choose **Try fictional files** to rehearse a batch. Choosing **Add and update** saves fictional projects just as it would other projects. Cancel the preview to leave your portfolio alone. A director can import in team mode.

## Prepare the files

- Choose up to 20 uniquely named CSV, TSV, XLSX, PPTX, DOCX or TXT files totalling 10 MB or less. Keep each batch to 5,000 nonblank inputs or fewer. A project can keep up to 250 source references.
- Use a Project or Name column in tables. Give each input a specific heading, such as Development cost, Launch cost or Project Lead. Label dollar amounts and use percentages or decimal probabilities. In notes, label the project first and put each labelled input on its own line. Repeat the project after a table.
- Keep distinct projects' names distinct. Names differing only in case, repeated spaces or Unicode normalization can combine. Rename duplicate projects in Pippin before updating them.
- The reader looks for labelled inputs in document text and tables. It does not extract images, evaluate spreadsheet formulas, allocate total budgets, convert currencies or import calculated results. A damaged or unsupported file can stop the entire batch. Check the original documents, especially where the report lists a file with no readings.

## Reconcile and confirm

1. Check **New project** and **Existing project** beside each name. For a unique match, **Current** shows the project's value in the same units as the choices. A dash means the project has no entered value for that field. An explicit zero is an estimate.
2. Use **Needs attention** or **Find conflict** to reach disagreements, even outside the current page. Agreeing sources support the same choice. Select one reading or skip the field. Uncheck a single reading to skip it. Skipping every field excludes the project.
3. **Left out** explains rejected inputs. **Blank inputs** lists one location per missing project field when no other source supplies it. Blanks and skips leave existing values alone. The preview identifies defaults for new projects.
4. **Download reconciliation CSV** captures the whole draft, including hidden projects and unresolved choices. **Ready for review** means the project can go to validation. **Review changes** reloads the portfolio and checks the selections against the usual project rules, including gate decisions and recorded Holds. Check any missing payoff inputs, annual cash flows that would be replaced, and other warnings. A filter never limits the save.
5. Confirm **Add and update** to save the batch together. A stale write leaves selections available for another review. If the save cannot be confirmed, check the portfolio before retrying. Only a successful write opens **Import complete**. A repeated identical batch needs no write. Use Undo when offered to reverse the batch.

## Keep the reconciliation record

Download the saved report before leaving, reloading or choosing another batch. The receipt links to the projects and warns when their current versions have changed. The report stays a record of the confirmed preview. Undo or a later edit does not rewrite it.

The CSV has a single header. Filter **Record** for Total, File, Project or Source. Source rows include file, location, heading, source text, normalized reading, project field and decision. A cell with alternatives contributes a row for each reading. Blank rows include gaps supplied by another source. The project total counts projects with usable readings. Rows with no usable project can still appear under Source.

**Before** and **After** use Pippin's project CSV precision, with dollar amounts and probabilities as fractions of one. **Selected** shows the chosen reading before the importer normalizes it. Draft reports leave **After** empty. A spreadsheet formula prefix is escaped with a leading apostrophe. Treat the file as sensitive because it includes rejected text and competing estimates.

Only selected fields and their supporting and competing excerpts are saved on projects. A later import replaces those fields' references. Open **Imported sources** to inspect them after reload. Skipped fields, original files and the full report are not archived in Pippin.

## Compare saved inputs with current values

Open **Migration → Imported sources** and expand a project. Each field shows its current value alongside the readings and links from the latest import of that field. **Changed fields only** narrows the list to inputs that differ from the selected reading. Search also covers source filenames, locations, headings and excerpts. A rejected alternative remains visible with its field even when that alternative now matches the current value.

- **Changed** means the current value differs from the selected input. Comparisons use the stored values before CSV rounding, with costs in dollars and probabilities displayed as percentages. A difference may already exist at import if CSV precision preserved an existing figure.
- **Now blank** is included in the changed count. An explicitly entered $0 is a value. An unconfirmed default probability of 50% is blank.
- **Cannot compare** is counted separately. Examples include unknown fields, conflicting selections in a restored file and a source date that was not recorded as YYYY-MM-DD. The file's original date order may no longer be known.

Each field counts once, regardless of how many files supported the selection. The comparison describes current differences. It cannot identify who made an edit or detect an intervening edit that someone reversed.
