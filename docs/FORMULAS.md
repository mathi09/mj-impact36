# How the figures are worked out

Formula version 1.0.0. Every definition below is implemented once, in `src/domain/metrics`. The dashboard, the lists behind each count, draft reports, approved reports and the CSV export all call the same function, `buildFigures`. If a definition changes, raise `FORMULA_VERSION` in `src/domain/metrics/index.ts`. Approved reports keep the version they were calculated with.

## 1. Who is counted

| Term | Definition |
| --- | --- |
| Enrolled | Every enrolment in the programme or cohort, including people who later left. An enrolment that was cancelled as a mistake (status `void`) is not counted. |
| Eligible | Enrolled people whose latest answer for programme monitoring is "granted". This is read again each time figures are worked out. |
| Excluded | Enrolled people without that permission: declined, withdrawn or never recorded. The three reasons are shown to staff only. |
| Matched | Eligible people with a final, recorded score at both chosen points, on the same version of the same assessment. |
| Before only, after only, neither | The other eligible people. Matched + before only + after only + neither = eligible. |

Records are joined on the enrolment ID, the assessment version and the measurement point. Names and row order are never used. Drafts and corrected (superseded) scores never enter a calculation.

**Matched coverage** = matched ÷ eligible × 100. The numerator and the denominator stand beside every percentage on screen.

## 2. Filters

| Filter | What it does |
| --- | --- |
| Cohort | Keeps the people who are in that cohort now, and all their records. |
| Compare before training with | Chooses the later measurement point. The dashboard opens on "After training". |
| Period from and to | Applies to the date of the **later** score, to sessions and to attendance. The baseline score is kept whenever it was taken. Business outcomes and follow-up actions are not filtered by period. |
| Assessment version | Opens on the published version of the programme's assessment. Scores from different versions are never compared. |

## 3. Change in score

For each matched person:

| Measure | Formula | 4 to 7 on a scale of 0 to 10 |
| --- | --- | --- |
| Gain | after − before | +3 points |
| Share of the scale | 100 × gain ÷ highest possible score | +30 percentage points |
| Relative improvement | 100 × gain ÷ before | +75% |

Relative improvement needs a starting score above zero. A person who started at zero or below keeps their gain in points and is shown as "Relative change unavailable". They are left out of relative figures only, and the number of such people is stated.

For the group:

- **Mean before** and **mean after** use the same matched people.
- **Mean gain** is the mean of the individual gains.
- **Median gain** is the middle gain. With an even number of people it is the mean of the two middle gains.
- **Range** is the lowest and the highest individual gain. Staff see it, funders do not, because each end belongs to one person.
- **Improved, unchanged, went down** follow the scoring direction of the assessment. Where a lower score is better, a fall counts as an improvement. The sign of the gain stays as calculated.

Scores are added in whole thousandths, so 0.1 + 0.2 is exactly 0.3. Rounding happens only when a number is displayed, half away from zero. A displayed gain can therefore differ by 0.01 from the difference between two displayed means. After the live change in the walkthrough the means read 4.67 and 9.14 and the gain reads +4.48, because the unrounded gain is 4.476.

The paired chart shows each combination of before and after with the number of people. When there are more than 12 combinations it groups people by starting score and says so.

## 4. Targets

A target has a measure (relative improvement or points), an operator ("more than" or "at least") and a threshold. Each person is tested with unrounded values. The change in the group mean never decides whether a person met a target.

- **Met** = people who met it ÷ matched people it can be calculated for.
- **Goal reached** compares that share with the share the programme aims for, if one was set.
- **Ceiling warning.** On a scale of 0 to 10, someone who starts at 7 can reach at most +42.86%, so "more than 50%" is out of reach. The system counts the people with a baseline for whom the target cannot be reached and names the highest starting score that still can: highest score ÷ (1 + threshold ÷ 100). For 50% on a scale of 0 to 10 that is 6.66 (rounded down).

## 5. Measurement points and missing answers

- The baseline is due on the first day of the cohort. Every other point is due a set number of days after the cohort's last training day.
- **Missing** means due by today with no answer. **Not yet due** is counted separately. **Declined to answer** is counted separately and is never treated as missing.
- **Changing group**: the mean of whoever answered at a point. The people differ from point to point.
- **Fixed group**: the same people at every point that has answers. It is shown only when at least three points have answers and at least one person has all of them. With two points it would repeat the matched comparison.

## 6. Business outcomes

Monthly sales, monthly net profit, digital practices, confidence and business challenges are five separate measures. They are never combined into one score, and profit is never worked out from sales.

- A pair is **comparable** when the same business has a recorded value at both points in the same unit and, for monthly amounts, the later value describes a later month.
- Reported for comparable pairs: the number of businesses, the median change, and how many went up, stayed the same or went down. **Totals** are shown for ringgit amounts only, for the same businesses at both points.
- A loss is a negative number and counts as one. Zero is a real zero. Missing and declined are separate states without a number.
- If the chosen point has no outcome data yet, the latest follow-up with data is used, and the screen and the report say which.
- Business challenges are counted per answer. They are not scored.

## 7. Attendance and actions

- **Attendance rate** = present ÷ (present + absent + excused). Unmarked places are left out of the rate and shown beside it.
- **Came to training** = people marked present at one or more training sessions ÷ everyone enrolled. This is the register of who came, so it does not depend on monitoring permission.
- **Overdue** means an open action with a due date before today in Kuala Lumpur. **Next seven days** runs from tomorrow to seven days from today.

## 8. Order of groups

Cohorts follow their code. Age bands go from young to old and business stages from idea to established business. Districts and sectors start with the group that has the most matched people. People without a recorded category always come last.

## 9. What is left out of the funder copy

The minimum group size is 5. An administrator can set it between 3 and 50 in Settings.

1. **A small group is hidden.** Then the next smallest group is hidden too, until the hidden groups together hold at least the minimum and are more than one. Otherwise a reader could subtract the visible groups from the total. A note says that groups were left out, without naming them.
2. **A part is hidden when the rest is small.** A report on a cohort of 20 in a programme of 23 would reveal the other 3, so its results are left out.
3. **A few people inside a visible group are not singled out.** If fewer than the minimum stayed the same or went down, the two are counted together. Answers named by one to four people read "Fewer than 5". The number of businesses that started at zero or below is left out. The same applies where the few are in the rest of the programme.
4. **Never in the funder copy:** single pairs of scores, the lowest and highest gain, reasons for exclusion, participant codes, private notes and follow-up actions.

These counts stay visible even when they are small: people enrolled, eligible and matched, answers at each point, businesses with documents, and how many people improved or reached a target. The specification asks for "18 of 20", which also tells a reader that 2 did not. If your institution needs a stricter rule, change `write` in `src/domain/report/build.ts` before real use.

What this protection does not do:

- It works on each table and on two reports from the same programme. It does not search every combination of district, age and sector, or combine reports with outside knowledge.
- It does not check whether one very large business makes up most of a ringgit total. Look at that before you approve.
- When another approved report differs by only one to four matched people, the approver sees a warning. The report is not blocked.

## 10. Check the demonstration yourself

The demonstration holds these pairs:

| Before | After | People | Before × people | After × people | Gain × people | Relative improvement |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 3 | 9 | 2 | 6 | 18 | 12 | 200% |
| 4 | 8 | 4 | 16 | 32 | 16 | 100% |
| 4 | 9 | 1 | 4 | 9 | 5 | 125% |
| 5 | 9 | 3 | 15 | 27 | 12 | 80% |
| 5 | 10 | 8 | 40 | 80 | 40 | 100% |
| 6 | 9 | 2 | 12 | 18 | 6 | 50% |
| | | **20** | **93** | **184** | **91** | |

- Mean before 93 ÷ 20 = **4.65**, mean after 184 ÷ 20 = **9.20**, mean gain 91 ÷ 20 = **4.55**.
- Coverage 20 ÷ 24 = **83.33%**.
- More than 50%: everyone except the 2 people who went from 6 to 9, so **18 of 20**. At least 50%: **20 of 20**.

The same figures from the database alone, without any code of the application:

```bash
docker exec supabase_db_mj-impact360 psql -U postgres -d postgres -c "
select count(*) as matched, round(avg(a.total_score), 2) as mean_before, round(avg(b.total_score), 2) as mean_after,
       round(avg(b.total_score - a.total_score), 2) as mean_gain,
       count(*) filter (where 100 * (b.total_score - a.total_score) / a.total_score > 50) as more_than_50,
       count(*) filter (where 100 * (b.total_score - a.total_score) / a.total_score >= 50) as at_least_50
from public.assessments a
join public.programme_waves w0 on w0.id = a.wave_id and w0.code = 'baseline'
join public.assessments b on b.enrolment_id = a.enrolment_id and b.instrument_version_id = a.instrument_version_id
join public.programme_waves w1 on w1.id = b.wave_id and w1.code = 'post'
join public.programmes p on p.id = a.programme_id and p.code = 'KDEP'
where a.status = 'finalised' and a.state = 'recorded' and b.status = 'finalised' and b.state = 'recorded'"
```

Expected answer: 20, 4.65, 9.20, 4.55, 18, 20.

## 11. When two outputs differ

| Difference | Reason |
| --- | --- |
| A research export holds fewer people than the dashboard | It also needs research permission. The export page states how many people were left out and compares the matched pairs with the dashboard. |
| The funder copy shows fewer groups than the internal copy | Rule 9 above. The report says so. |
| An approved report differs from the dashboard | Records or permissions changed after approval. The approved copy never changes. Create a new version to use the new figures. |
| Overdue counts differ from yesterday | They depend on today's date. Reports leave day-dependent counts out of the figures that are compared. |

## 12. Comparing programmes and years

"Compare programmes" puts the figures of the Overview side by side. Each row is worked out with the definitions above.

- **By programme.** A programme shows the same numbers as its Overview with all cohorts and no period.
- **By year.** A person counts in the year in which their cohort started. The rows join all programmes shown. A cohort that runs into the next year stays in the first one.
- **Assessments.** Programmes share a table only if somebody answered the same version of an assessment. Different versions are never put in one table, because their questions and scales can differ.
- **Measurement points.** They are matched by kind: before training, after training, or the same number of days after it.
- **Business values** are compared at one point for all rows. The page opens with the point that has the most comparable values. The Overview can differ, because it uses the latest follow-up with values when the chosen point has none.
- **A dash** means that there is nothing to calculate. It never stands for zero.
- **Somebody in two programmes** counts in each of them, also within one year.
- **Small groups are not left out**, because only administrators and managers can open the page. A badge marks rows with fewer matched people than the smallest group your organisation shows to funders. Give funders a report instead.

A higher gain does not show that one programme works better. The participants, the trainers and the time between two scores can differ.

## 13. What the figures do not show

A before and after comparison describes change. It does not show that the programme caused it. Without a comparison group, other explanations remain open: people who stay may differ from people who leave, repeating a test can raise scores, and sales follow seasons. The report prints this limitation by itself.

## Where each rule is tested

| Rule | File |
| --- | --- |
| Counts, means, gains, targets, ceiling, versions, period | `tests/unit/comparison.test.ts` |
| Business outcomes | `tests/unit/outcomes.test.ts` |
| Small groups | `tests/unit/suppression.test.ts`, `tests/unit/report.test.ts` |
| Lists hold as many people as the count that opened them | `tests/unit/selection.test.ts`, `tests/e2e/demo.spec.ts` |
| Dashboard, SQL, export and report agree | `tests/integration/demo.test.ts` |
| Programmes and years side by side | `tests/unit/across.test.ts`, `tests/integration/demo.test.ts`, `tests/e2e/compare.spec.ts` |
