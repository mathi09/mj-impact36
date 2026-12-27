# Roadmap

Nothing in this document is built. The first release covers one complete path: enrolment, attendance, assessment before and after, follow-up, approval and sharing of a report.

Part 1 lists enhancements for the application. Part 2 describes the Entrepreneurial Transformation Index as a research project of its own.

## Part 1. Enhancements

### Suggested order

1. What real use needs first: a server, automatic backups, email, two-step sign-in and an independent security check. See [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md).
2. Offline entry, if the field trial shows that coaches lose their connection.
3. Secure evidence uploads.
4. Participant self-service.
5. Consent-based success stories.
6. SDG mapping.
7. Optional AI writing assistant.

Review this order after the pilot. What coaches and participants tell you should count more than this list.

### Offline entry with conflict resolution

**Purpose.** A coach marks attendance, records a score or completes a follow-up without a connection. The entry is sent later.

**Decide first.** Which screens work offline (attendance is the simplest start). How many days participant names may stay on a phone. What happens when a phone is lost.

**What exists.** One current score for each person, version and measurement point, corrections with a reason, and a check of every permission when something is saved.

**To build.** An encrypted queue on the phone, an identifier for each entry so that sending it twice stores it once, and a screen for conflicts. When two people entered different scores, a person chooses. The newer entry must never win automatically.

**Ready when** tests show that a repeated entry is stored once, a conflict is shown to a person, and entries are refused if the participant withdrew permission or the coach was suspended in the meantime.

### Secure evidence uploads

**Purpose.** Attach a photograph, a sales record or a receipt to an outcome or a follow-up.

**Decide first.** Which evidence you really need. Documents such as bank statements hold details of other people. Who may open a file, and how long it is kept.

**What exists.** A text reference to the evidence, such as "Folder 3, page 12", and the distinction between self-reported and documented values.

**To build.** Private storage, a check of file type, size and harmful content, removal of location data from photographs, links that expire after a few minutes, and a record of who opened a file.

**Ready when** files follow the same access rules as the record they belong to, disappear when personal details are removed, and cannot be reached by a funder.

### Participant self-service

**Purpose.** Participants answer follow-up questions, see their own results and change their permissions.

**Decide first.** How someone without an email address proves who they are. Codes sent by text message cost money and need permission for contact. How people without a smartphone take part, so that they are not left out of the results.

**What exists.** Questions in two languages, the measurement schedule, self-reported values, and permissions with notice versions.

**To build.** A separate kind of account that opens one person's own record only, and a way to record that the participant gave an answer without staff.

**Ready when** the access tests that cover every role today also cover participants, and a withdrawal by the participant has the same effect as one recorded by staff.

### Consent-based success stories

**Purpose.** Publish a participant's story with their agreement.

**What exists.** Separate permissions for identifiable stories and for photographs. They are recorded, but no feature uses them yet.

**To build.** A draft that the participant reads in their own language, approval of that exact text and picture, a list of every place where it was published, and a warning when the permission is withdrawn.

**Rules.** Quote only what the person said. Take figures from an approved report. Never present one story as the typical result.

**Ready when** a story cannot be published without both current permissions and approval of the exact text.

### SDG mapping

**Purpose.** Show how a programme relates to the Sustainable Development Goals.

**To build.** A person links a measure to a goal and target and writes one sentence of reasoning. The report lists the link, the measure behind it and what is not measured.

**Rules.** Write "relates to", not "achieved". A link is a judgement, not a result.

⚠ VERIFY: Load goals, targets and indicators from the current official list of the United Nations Statistics Division, with its date, and use an official translation in Bahasa Melayu if there is one.

### Optional AI writing assistant

**Today** fixed templates write every sentence of a report. No AI service is used, and no participant data leaves the installation.

**Rules for any later assistant:**

- It is switched off until an organisation administrator switches it on.
- It receives only the approved funder copy: grouped figures, with small groups already left out. It never receives participant records or free text.
- Every sentence points to the figure it is based on.
- A program compares every number in the text with the approved figures and refuses the text if one is missing there.
- It never writes testimonials, income or outcomes that are not in the approved figures, and never claims that the programme caused a change.
- A person reads and approves the text in the same review steps as today. The report says that an AI tool helped to write it.

**Decide first.** Where the text is processed, under which contract, at what cost, and whether your institution and the funder allow it.

**Ready when** tests with wrong numbers, invented quotations and causal claims are all refused.

### Smaller improvements noted during development

- A date for when a business value was asked, next to the reference month and the date of entry.
- Import of assessment scores from a file. Today only participants can be imported.
- A note such as "keep until" in the retention review.
- Comparison of several programmes or years in one report.
- One report in both languages side by side. Today each report has one language.

## Part 2. Entrepreneurial Transformation Index: a future research project

**Status: an idea.** There is no questionnaire, no formula and no evidence yet. The application reports sales, profit, digital practices, confidence and challenges separately and does not combine them. It should stay that way until the research below is finished and published.

This document gives no weights, score bands or benchmarks on purpose. Choosing them without evidence would look scientific and mislead funders and participants.

### The eight dimensions

| Dimension | What the pilot records today | What that leaves open |
| --- | --- | --- |
| Financial improvement | Monthly sales and monthly net profit | One month can be untypical. Most values are self-reported. |
| Entrepreneurial competency | Knowledge score, 0 to 10 | Knowledge of one course, not competency in running a business |
| Digital adoption | Number of digital practices | How well or how often they are used |
| Sustainability | Nothing | Meaning has to be defined first: survival of the business, the environment, or both |
| Psychological empowerment | Confidence, one question, 0 to 10 | One question cannot measure empowerment |
| Market expansion | Nothing | New customers, places or sales channels |
| Financial independence | Nothing | Control over income and decisions in the household. Sensitive to ask. |
| Social well-being | Nothing | Support, health, time and recognition |

### Research steps

1. **Define.** What does "transformation" mean, for whom, and over what time? Are the eight dimensions separate, overlapping, or causes of each other?
2. **Choose the measurement model early.** Do the dimensions reflect one underlying quality, or do they form the index together? The answer decides which tests of validity make sense.
3. **Review existing scales.** Use tested scales where they exist, with permission of their authors. Record their language, country and population.
4. **Write and translate items.** Work in Bahasa Melayu and English with forward and back translation. Test the wording in interviews with women who run microenterprises.
5. **Ask experts and participants** to judge whether the items cover each dimension and whether anything is missing.
6. **Pilot, then test on new people.** Explore the structure in one sample and confirm it in another. Plan the sample size before collecting data.
7. **Check reliability and validity:** consistency, stability over a short time, relation to similar and to different measures, and agreement with documented records.
8. **Check fairness.** Do the items work in the same way in both languages, in towns and villages, and for different age groups and types of business? If not, scores of these groups cannot be compared.
9. **Check that it notices change.** An index that separates people well may still miss change within one person.
10. **Decide whether one number helps at all.** Eight separate results may tell a programme manager more.
11. **Only then** derive weights and, if there is evidence, bands. Publish the method, the data description and the limits.

### Conditions

- Research ethics approval before the first data is collected, and separate information for participants.
- A plan for questions that may cause distress, such as household income and decisions.
- A design with a comparison group if the project is to say anything about causes. A before and after comparison alone cannot.
- No use of the index for selecting participants, granting loans or ranking coaches while it is being developed.

### What the application can contribute

Versioned questions in two languages, the same people followed over time under stable codes, permission for research, and data files with a dictionary. The questionnaire for the index would be a new assessment template. Its scoring should stay outside the application until step 11 is finished.
