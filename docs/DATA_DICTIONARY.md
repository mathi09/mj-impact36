# Data dictionary

This document describes the files you can take out of MJ Impact360, the list you can put in, and every table in the database. It is written for programme managers, researchers and the person who looks after the database.

Contents:

1. [Missing, declined and zero](#1-missing-declined-and-zero)
2. [Data files for analysis](#2-data-files-for-analysis)
3. [Participant list for import](#3-participant-list-for-import)
4. [Coded lists](#4-coded-lists)
5. [Database tables](#5-database-tables)

A test compares this document with the database types. It fails when a table, a column, a coded value or a column of the data files is missing here (`tests/unit/data-dictionary.test.ts`).

## 1. Missing, declined and zero

Every score, answer and business value is stored with a state.

| State | Meaning | Value |
| --- | --- | --- |
| `recorded` | There is a value. | A number or a list of choices. Zero is a real zero. A loss is a number below zero. |
| `missing` | The question was not asked, or the answer is not known. | Empty |
| `declined` | The person chose not to answer. | Empty |

The database refuses a value without the state `recorded`, and the state `recorded` without a value. No calculation ever replaces a missing or declined answer with zero.

## 2. Data files for analysis

Programme managers and organisation administrators can make these files under Outcomes, Export data. Coaches and funders cannot.

### Who is in the file

| Purpose | People included |
| --- | --- |
| `monitoring` | People who allow programme monitoring. |
| `research` | People who allow programme monitoring and research use. |

Permission is read again at the moment the file is made. The screen shows how many people were left out and why. When someone in a file later withdraws, the export history marks that file for review. The application cannot reach a file that has already left it, so a person has to replace or delete it.

### What is not in the file

Names, phone numbers, registration references, participant codes, notes, reasons, evidence notes and internal identifiers are left out. Each person appears under a random code such as `R45LAEDF`, which is different in every programme. The code links the answers of one person across measurement points.

Rare combinations of district, age band and type of business can still point to one person in a small programme. Share the file only with people who need it. Permission from participants does not replace ethics approval by your institution.

### Two layouts

| Layout | One row for each | Use it for |
| --- | --- | --- |
| `long` | person, measurement point and variable | Statistical software, repeated measures, adding files together |
| `wide` | person | Spreadsheets, comparing before and after side by side |

Both layouts hold the same answers. A measurement point appears when at least one answer was stored for it. The baseline always appears. Business measures that are switched off are left out.

Every file starts with these seven columns:

| Column | Content | When empty |
| --- | --- | --- |
| `participant_id` | Project code of the person | Never |
| `cohort` | Cohort code at the time of export | Never |
| `enrolment_status` | `active`, `completed` or `withdrawn` | Never |
| `district` | District | Not recorded |
| `age_band` | Age band | Not recorded |
| `business_sector` | Business sector | Not recorded |
| `business_stage` | Business stage | Not recorded |

### Columns of the long file

| Column | Content | When empty |
| --- | --- | --- |
| `wave` | Measurement point: `baseline`, `post`, `fu30`, `fu90`, `fu180` or another number of days | Never |
| `variable` | What was measured, see below | Never |
| `status` | `recorded`, `missing` or `declined` | Never |
| `value` | The number | Status is not `recorded`, or the variable uses `codes` |
| `codes` | Chosen answers, joined by `\|` | Status is not `recorded`, or the variable uses `value` |
| `unit` | Unit of the variable | Never |
| `recorded_on` | Date of the assessment, or the day a business value was asked, YYYY-MM-DD | Status is not `recorded`, or a business value was saved before this date was kept |
| `reference_month` | Month the value describes, YYYY-MM | Variables without a month, or status is not `recorded` |
| `source` | `self_reported` or `documented` | Scores, or status is not `recorded` |
| `version` | Version of the assessment | Business measures, or status is not `recorded` |

A person with no answer at all still has a row for every combination, with the status `missing`. You can therefore count who did not answer.

### Variables a new organisation starts with

| Variable | Meaning | Unit | Range | Better when |
| --- | --- | --- | --- | --- |
| `score_knowledge` | Knowledge score, total | `points` | 0 to 10 | Higher |
| `monthly_sales` | Sales in one month | `MYR_PER_MONTH` | 0 or more | Higher |
| `monthly_net_profit` | Net profit in one month, as stated by the person or seen in documents. Never worked out from sales. | `MYR_PER_MONTH` | Any amount. A loss is below zero. | Higher |
| `digital_practices` | Number of digital practices adopted | `PRACTICES` | 0 to 50 | Higher |
| `confidence` | Confidence in selling online | `SCORE_0_10` | 0 to 10 | Higher |
| `business_challenges` | Challenges the person names | `CHALLENGE_CODES` | See the list below | Lower |

An assessment appears as `score_` followed by its code in small letters. If a business measure already has that name, `_test` is added. Organisations can add their own measures and assessments. The data dictionary offered next to each download describes the variables of that programme, in English or Bahasa Melayu.

### Columns of the wide file

| Column | Example | Content |
| --- | --- | --- |
| `score_<assessment>_v<version>_<wave>` | `score_knowledge_v1_post` | Total score |
| the same with `_status` | `score_knowledge_v1_post_status` | `recorded`, `missing` or `declined` |
| the same with `_date` | `score_knowledge_v1_post_date` | Date of the assessment |
| `<measure>_<wave>` | `monthly_sales_fu30` | Value, or chosen answers joined by `\|` |
| the same with `_status` | `monthly_sales_fu30_status` | `recorded`, `missing` or `declined` |
| the same with `_date` | `monthly_sales_fu30_date` | Day the person was asked. Empty for values saved before this date was kept |
| the same with `_month` | `monthly_sales_fu30_month` | Month the value describes, for measures that need one |
| the same with `_source` | `monthly_sales_fu30_source` | `self_reported` or `documented` |

Each version of an assessment has its own columns, so scores of different versions cannot be mixed up.

### Format

- Text file with commas, UTF-8 with a marker that lets Excel show Malay and other letters correctly.
- Decimal point, no thousands separator. Negative numbers are plain numbers such as `-150`.
- A text cell that a spreadsheet could run as a formula gets an apostrophe in front. Numbers never do.

### Check a file yourself

This short Python program uses only the long file and the pandas package. With the monitoring file of the demonstration it gives the same results as the Overview.

```python
import sys
import pandas as pd

rows = pd.read_csv(sys.argv[1])
score = rows[(rows["variable"] == "score_knowledge") & (rows["status"] == "recorded") & (rows["version"] == 1)]
pairs = score.pivot(index="participant_id", columns="wave", values="value").dropna(subset=["baseline", "post"])
gain = pairs["post"] - pairs["baseline"]
print(len(pairs), "matched;", pairs["baseline"].mean(), "before;", pairs["post"].mean(), "after;", round(gain.mean(), 2), "mean gain")
print((gain / pairs["baseline"] * 100 > 50).sum(), "above 50 percent")
```

| Demonstration file | People | Matched | Mean before | Mean after | Mean gain | Above 50% |
| --- | --- | --- | --- | --- | --- | --- |
| Monitoring | 24 | 20 | 4.65 | 9.20 | 4.55 | 18 |
| Research | 21 | 18 | 4.61 | 9.17 | 4.56 | 16 |

The research file is smaller because three people in the demonstration did not give permission for research.

## 3. Participant list for import

Programme managers and organisation administrators can upload a CSV file with **Import from CSV** on the page Participants. The template can be downloaded there in English or Bahasa Melayu. Column names may differ: the screen asks which column holds which field.

| Field | Needed | Accepted values |
| --- | --- | --- |
| `full_name` | Yes | 2 to 120 characters. Text with the shape of a MyKad number is refused. |
| `phone` | No | Malaysian mobile number, such as 012-345 6789 or +60 12-345 6789 |
| `registration_ref` | No | Number from your own form, up to 40 characters. One person only. Text with the shape of a MyKad number is refused. |
| `district` | No | A district from the list in Settings |
| `age_band` | No | A value from the list below |
| `business_sector` | No | A value from the list below, or its name in English or Bahasa Melayu |
| `business_stage` | No | A value from the list below, or its name in English or Bahasa Melayu |
| `preferred_language` | No | `en` or `ms`, or the name of the language |
| `consent_programme_monitoring` | No | yes or no, ya or tidak. Empty means not asked. |
| `consent_future_contact` | No | As above |
| `consent_research_use` | No | As above |
| `consent_identifiable_stories` | No | As above |
| `consent_photographs` | No | As above |
| `consent_date` | When any permission is filled in | Date such as 12/11/2026 (day first) or 2026-11-12. Not in the future. |

A file may hold up to 2,000 rows and 2 MB, saved as UTF-8. Nobody becomes a participant until someone confirms the preview.

The preview compares every row with the people on record and with the earlier rows of the file:

| What matches | What happens |
| --- | --- |
| Row imported before, person already enrolled, or row repeated in the file | Skipped |
| Registration reference, or phone number and name | The existing person is enrolled. No second record is made. |
| Phone number only | A person decides: the existing person, a new person, or skip |
| Name only | A person decides: a new person, or skip. Two people are never joined because of a name. |

The comparison runs again at the moment of confirmation. If records were added in the meantime, nothing is imported until someone has looked at the rows that changed.

## 4. Coded lists

The database, the import and the data files use the codes. Screens and reports show the names.

### Age band

`18-24`, `25-34`, `35-44`, `45-54`, `55-64`, `65+`

### Business sector

| Code | English | Bahasa Melayu |
| --- | --- | --- |
| `food_beverage` | Food and drinks | Makanan dan minuman |
| `fashion_textiles` | Fashion and textiles | Fesyen dan tekstil |
| `handicraft` | Handicraft | Kraf tangan |
| `beauty_wellness` | Beauty and wellness | Kecantikan dan kesejahteraan |
| `agriculture` | Agriculture | Pertanian |
| `retail` | Retail | Runcit |
| `services` | Services | Perkhidmatan |
| `other` | Other | Lain-lain |

### Business stage

| Code | English | Bahasa Melayu |
| --- | --- | --- |
| `idea` | Idea | Idea |
| `start_up` | New business | Perniagaan baharu |
| `growing` | Growing business | Perniagaan berkembang |
| `established` | Established business | Perniagaan mantap |

### Business challenges

The list a new organisation starts with. An administrator can add a measure with other choices.

| Code | English | Bahasa Melayu |
| --- | --- | --- |
| `capital` | Access to capital | Akses kepada modal |
| `customers` | Finding customers | Mencari pelanggan |
| `digital_skills` | Digital skills | Kemahiran digital |
| `internet` | Internet access | Capaian internet |
| `logistics` | Delivery and logistics | Penghantaran dan logistik |
| `pricing` | Pricing and costs | Harga dan kos |
| `time` | Time and caregiving | Masa dan penjagaan keluarga |
| `none` | No major challenge | Tiada cabaran utama |

### Purpose of a permission

| Code | English | Bahasa Melayu |
| --- | --- | --- |
| `programme_monitoring` | Programme monitoring | Pemantauan program |
| `future_contact` | Future contact | Hubungan akan datang |
| `research_use` | Research use | Kegunaan penyelidikan |
| `identifiable_stories` | Identifiable stories | Kisah yang mengenal pasti individu |
| `photographs` | Photographs | Gambar |

### Status and type codes

| Used for | Code: English / Bahasa Melayu |
| --- | --- |
| Role | `org_admin`: Organisation administrator / Pentadbir organisasi<br>`programme_manager`: Programme manager / Pengurus program<br>`coach`: Coach / Pembimbing<br>`viewer`: Funder or viewer / Pemberi dana atau pembaca |
| Access | `active`: Active / Aktif<br>`suspended`: Suspended / Digantung |
| Who must use two-step sign-in | `nobody`: Nobody has to / Tiada sesiapa diwajibkan<br>`admins`: Organisation administrators / Pentadbir organisasi<br>`managers`: Administrators and programme managers / Pentadbir dan pengurus program<br>`staff`: Administrators, programme managers and coaches / Pentadbir, pengurus program dan pembimbing<br>`everyone`: Everyone, funders included / Semua orang, termasuk pemberi dana |
| Language | `en`: English / English<br>`ms`: Bahasa Melayu / Bahasa Melayu |
| Answer about a permission | `granted`: Granted / Diberi<br>`declined`: Declined / Ditolak<br>`withdrawn`: Withdrawn / Ditarik balik |
| How the answer was given | `written`: In writing / Secara bertulis<br>`verbal`: Verbally / Secara lisan<br>`digital`: Digitally / Secara digital |
| Enrolment | `active`: Active / Aktif<br>`completed`: Completed / Tamat<br>`withdrawn`: Left the programme / Keluar daripada program<br>`void`: Entered by mistake / Tersilap daftar |
| Kind of session | `training`: Training / Latihan<br>`coaching`: Coaching / Bimbingan |
| Format of a session | `group`: Group / Berkumpulan<br>`individual`: Individual / Individu |
| Place | `in_person`: In person / Bersemuka<br>`online`: Online / Dalam talian |
| Session | `scheduled`: Planned / Dirancang<br>`delivered`: Delivered / Dijalankan<br>`cancelled`: Cancelled / Dibatalkan |
| Attendance | `present`: Present / Hadir<br>`absent`: Absent / Tidak hadir<br>`excused`: Excused / Tidak hadir bersebab<br>`unmarked`: Unmarked / Belum ditanda |
| Action | `open`: Open / Terbuka<br>`in_progress`: In progress / Sedang dijalankan<br>`completed`: Completed / Selesai<br>`cancelled`: Cancelled / Dibatalkan |
| Who does it | `participant`: Participant / Peserta<br>`coach`: Coach / Pembimbing<br>`organisation`: Organisation / Organisasi |
| State of an answer | `recorded`: Recorded / Direkodkan<br>`missing`: Missing / Tiada<br>`declined`: Declined to answer / Enggan menjawab |
| Evidence | `self_reported`: Self-reported / Dilaporkan sendiri<br>`documented`: Seen in documents / Dilihat dalam dokumen |
| Version of an assessment | `draft`: Draft / Draf<br>`published`: In use / Digunakan<br>`retired`: Retired / Dihentikan |
| Scoring | `direct`: One score is entered / Satu skor dimasukkan<br>`sum_of_items`: Total of required questions / Jumlah soalan wajib |
| Direction | `higher_is_better`: Higher is better / Lebih tinggi lebih baik<br>`lower_is_better`: Lower is better / Lebih rendah lebih baik |
| Type of business measure | `currency`: Amount in ringgit / Amaun dalam ringgit<br>`count`: Count / Bilangan<br>`scale`: Scale / Skala<br>`codes`: Choices from a list / Pilihan daripada senarai |
| Report | `draft`: Draft / Draf<br>`in_review`: In review / Dalam semakan<br>`approved`: Approved / Diluluskan<br>`revoked`: Revoked / Dibatalkan |
| Purpose of a data file | `monitoring`: Programme monitoring / Pemantauan program<br>`research`: Research / Penyelidikan |
| Layout of a data file | `long`: One row for each answer / Satu baris bagi setiap jawapan<br>`wide`: One row for each participant / Satu baris bagi setiap peserta |

Three more sets of codes appear on screen only as part of a sentence:

- Measurement points: `baseline`, `post`, `follow_up`.
- Targets: `relative_gain` or `score_gain`, compared with `more_than` or `at_least`.
- Assessments: `draft`, then `finalised`, and `superseded` after a correction.

## 5. Database tables

The database has 42 tables that the application uses. "May be empty" says whether the database accepts a row without this value.

These columns mean the same in every table and are listed below each table without a description:

| Column | Meaning |
| --- | --- |
| `id` | Internal identifier of the row. Random, except in the change history, where it is a running number. Never part of a data file. |
| `organisation_id` | The organisation that owns the row. It is part of the links between tables, so records of two organisations cannot be connected. |
| `programme_id` | The programme the row belongs to. |
| `created_by` | The person who created the row. |
| `created_at` | When the row was created. |
| `updated_at` | When the row was last changed. |

### Organisations, people and access

#### `organisations`

One row for each organisation, with its settings.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `name` | text | No | Name shown at the top of the screen and on reports. |
| `slug` | text | No | Short name in small letters, unique in the installation. |
| `default_language` | code | No | Language that new reports start in. |
| `participant_code_prefix` | text | No | One to six capital letters in front of participant codes, such as SP. |
| `location_options` | list | No | Districts offered in forms and accepted by the import. |
| `min_group_size` | whole number | No | Smallest group a funder may see. 5 unless changed, from 3 to 50. |
| `retention_months` | whole number | No | Months after the last cohort before a person comes up for retention review. 24 unless changed, from 1 to 240. |
| `two_step_for` | code | No | Who must use two-step sign-in to open the organisation. Nobody unless changed. |
| `second_approver` | yes or no | No | Yes when a report must be approved by somebody other than the person who submitted it. No unless changed. |
| `record_reading` | yes or no | No | Yes when the application keeps a record of who opened a participant. No unless changed. |
| `is_synthetic` | yes or no | No | Yes for a workspace that holds fictional people only. Shows a banner. |
| `archived_at` | date and time | Yes | When the organisation was archived. Nobody can work in an archived organisation. |

Also `id`, `created_at`, `updated_at`.

#### `profiles`

One row for each person who can sign in. The password is kept by the sign-in service, outside these tables.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `user_id` | ID | No | Identifier from the sign-in service. |
| `full_name` | text | No | Name shown to colleagues. |
| `preferred_language` | code | No | Language of the screens for this person. |

Also `created_at`, `updated_at`.

#### `platform_admins`

People who manage organisations.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `user_id` | ID | No | The person. |

Also `created_at`.

#### `memberships`

Which person has which role in which organisation.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `user_id` | ID | No | The person. |
| `role` | code | No | org_admin, programme_manager, coach or viewer (the funder). |
| `status` | code | No | active or suspended. A suspended person loses access at once. |

Also `id`, `organisation_id`, `created_at`, `updated_at`.

#### `invitations`

Invitations to join. The link works once and for seven days.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `email` | text | No | Address the invitation is for, in small letters. |
| `role` | code | No | Role the person receives. |
| `token_hash` | text | No | Fingerprint of the link. The link itself is shown once and never stored. |
| `expires_at` | date and time | No | Last moment the link works. |
| `invited_by` | ID | No | Who sent the invitation. |
| `accepted_at` | date and time | Yes | When it was used. |
| `accepted_by` | ID | Yes | Who used it. |
| `revoked_at` | date and time | Yes | When it was withdrawn or replaced. |

Also `id`, `organisation_id`, `created_at`.

#### `audit_events`

Change history. Rows can only be added. Holds field names, and values only for fields that identify nobody.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `actor_id` | ID | Yes | Who made the change. |
| `action` | text | No | Table and kind of change, such as attendance.update. |
| `entity` | text | No | Table of the changed record. |
| `entity_id` | ID | Yes | Identifier of the changed record. |
| `details` | structured | No | Changed fields, safe values before and after, and the reason if one was asked for. |

Also `id`, `organisation_id`, `created_at`.

### Programmes

#### `programmes`

One row for each programme.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `code` | text | No | Short code, unique in the organisation, such as KDEP. |
| `name` | text | No | Name of the programme. |
| `objectives` | text | Yes | What the programme sets out to do. Printed in reports. |
| `location` | text | Yes | Area where it takes place. |
| `venue` | text | Yes | Main venue. |
| `funder_name` | text | Yes | Name of the funder, if there is one. |
| `starts_on` | date | No | First day of the programme. |
| `ends_on` | date | No | Last day of the programme. |
| `owner_id` | ID | No | The staff member responsible. |
| `target_enrolment` | whole number | Yes | Number of people the programme aims to enrol. |
| `archived_at` | date and time | Yes | When it was archived. Participant records become read only. |
| `instrument_id` | ID | Yes | Assessment used for the before and after comparison. |

Also `id`, `organisation_id`, `created_by`, `created_at`, `updated_at`.

#### `cohorts`

Groups that train together.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `code` | text | No | Short code, unique in the programme, such as KDEP-A. |
| `name` | text | No | Name of the group. |
| `venue` | text | Yes | Where the group meets. |
| `starts_on` | date | No | First training day. The baseline is due on this day. |
| `ends_on` | date | No | Last training day. Later measurement points count from this day. |
| `target_enrolment` | whole number | Yes | Number of people planned for this group. |
| `archived_at` | date and time | Yes | When the cohort was archived. |

Also `id`, `organisation_id`, `programme_id`, `created_at`, `updated_at`.

#### `programme_waves`

Measurement points of a programme. Every programme starts with baseline, post, fu30, fu90 and fu180.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `code` | text | No | baseline, post, or fu followed by the number of days, such as fu30. Used in exports. |
| `kind` | code | No | baseline, post or follow_up. |
| `day_offset` | whole number | No | Days after the last training day on which it is due. |
| `label_en` | text | No | Name in English. |
| `label_ms` | text | No | Name in Bahasa Melayu. |
| `position` | whole number | No | Order on screen. |
| `is_active` | yes or no | No | No when the point is switched off. Answers already given are kept. |

Also `id`, `organisation_id`, `programme_id`.

#### `programme_targets`

What the programme calls a success for one person.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `label_en` | text | No | Name in English. |
| `label_ms` | text | No | Name in Bahasa Melayu. |
| `measure` | code | No | relative_gain (percent of the starting score) or score_gain (points). |
| `operator` | code | No | more_than or at_least. |
| `threshold` | number | No | The limit, in percent or points. |
| `goal_share` | number | Yes | Percentage of matched participants the programme hopes will reach it. |
| `position` | whole number | No | Order on screen. |

Also `id`, `organisation_id`, `programme_id`.

#### `programme_managers`

Which managers run which programme.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `user_id` | ID | No | The programme manager. |
| `assigned_at` | date and time | No | When the assignment was made. |

Also `organisation_id`, `programme_id`.

#### `cohort_coaches`

Which coaches look after which cohort.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `cohort_id` | ID | No | The cohort. |
| `user_id` | ID | No | The coach. |
| `assigned_at` | date and time | No | When the assignment was made. |

Also `organisation_id`.

### Participants and permissions

#### `participants`

One row for each person in the organisation, without name or phone number.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `code` | text | No | Participant code, such as SP-0011. Given once and never changed or reused. |
| `district` | text | Yes | District, from the list of the organisation. Optional. |
| `age_band` | text | Yes | Age band. Optional. Dates of birth are not asked for. |
| `business_sector` | text | Yes | Sector code. Optional. |
| `business_stage` | text | Yes | Stage code. Optional. |
| `preferred_language` | code | Yes | Language the person prefers. Optional. |
| `anonymised_at` | date and time | Yes | When personal details were removed. |

Also `id`, `organisation_id`, `created_by`, `created_at`, `updated_at`.

#### `participant_identities`

Names, kept apart from results.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `participant_id` | ID | No | The participant. |
| `full_name` | text | No | Name. Text with the shape of a MyKad number is refused. |
| `name_key` | text | Yes | Simplified name for finding possible duplicates. Worked out from the name. |
| `registration_ref` | text | Yes | Number on your own registration form. Never a national identity number. Optional. |

Also `organisation_id`, `updated_at`.

#### `participant_contacts`

Phone numbers, kept apart from results.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `participant_id` | ID | No | The participant. |
| `phone` | text | No | Mobile number with country code, such as +60120000011. Coaches see it only with permission for future contact. |

Also `organisation_id`, `updated_at`.

#### `consent_notices`

The wording people answered. A published notice never changes. New wording is a new version.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `purpose` | code | No | What the permission is for. |
| `version` | whole number | No | 1, 2, 3 and so on for each purpose. |
| `body_en` | text | No | Wording in English. |
| `body_ms` | text | No | Wording in Bahasa Melayu. |
| `published_by` | ID | Yes | Who published it. |
| `published_at` | date and time | No | When it was published. |

Also `id`, `organisation_id`.

#### `consent_records`

Every answer a person ever gave about permissions. Rows can only be added. The latest one counts.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `seq` | whole number | No | Running number that decides which answer is the latest. |
| `participant_id` | ID | No | The participant. |
| `purpose` | code | No | What the permission is for. |
| `status` | code | No | granted, declined or withdrawn. No row at all counts as not given. |
| `notice_id` | ID | No | The notice the person answered. |
| `recorded_on` | date | No | Day of the answer. |
| `method` | text | No | written, verbal or digital. |
| `note` | text | Yes | Short note, without private details. Optional. |
| `recorded_by` | ID | No | Who entered the answer. |

Also `id`, `organisation_id`, `created_at`.

#### `enrolments`

One person in one programme. Every result belongs to an enrolment.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `cohort_id` | ID | No | Current cohort. |
| `participant_id` | ID | No | The participant. |
| `status` | code | No | active, completed, withdrawn or void. Void marks an entry made by mistake. |
| `enrolled_on` | date | No | Day of enrolment. |
| `ended_on` | date | Yes | Day the person finished or left. |
| `end_reason` | text | Yes | Why the person left, or why the entry was cancelled. |
| `export_code` | text | No | Random code for exports of this programme. It links the answers of one person without revealing the participant code. |

Also `id`, `organisation_id`, `programme_id`, `created_by`, `created_at`, `updated_at`.

#### `enrolment_transfers`

Moves between cohorts of one programme.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `enrolment_id` | ID | No | The enrolment. |
| `from_cohort_id` | ID | No | Cohort before the move. |
| `to_cohort_id` | ID | No | Cohort after the move. |
| `reason` | text | No | Why the person moved. |
| `transferred_on` | date | No | Day of the move. |
| `transferred_by` | ID | No | Who recorded it. |

Also `id`, `organisation_id`, `programme_id`, `created_at`.

#### `import_batches`

One row for each uploaded participant list.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `cohort_id` | ID | No | Cohort the list is for. |
| `file_name` | text | No | Name of the file. |
| `file_hash` | text | No | Fingerprint of the file, to recognise the same file. |
| `mapping` | structured | No | Which column was used for which field. |
| `status` | text | No | preview, committed or discarded. |
| `created_count` | whole number | No | New people added. |
| `linked_count` | whole number | No | Existing people enrolled. |
| `skipped_count` | whole number | No | Rows left out. |
| `error_count` | whole number | No | Rows with errors. |
| `committed_at` | date and time | Yes | When the list was confirmed. |

Also `id`, `organisation_id`, `programme_id`, `created_by`, `created_at`.

#### `import_rows`

One row for each line of an uploaded list.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `batch_id` | ID | No | The uploaded list. |
| `row_number` | whole number | No | Row number as shown in a spreadsheet. |
| `fingerprint` | text | No | Fingerprint of the person's details. Stops the same person being imported twice. |
| `data` | structured | Yes | Uploaded values. Cleared when the list is confirmed or discarded. |
| `errors` | structured | No | What is wrong with the row. |
| `duplicate_kind` | text | Yes | already_imported, already_enrolled, same_person, same_phone, same_name, repeated_in_file or similar_in_file. |
| `matched_participant_id` | ID | Yes | Existing person it may match. |
| `matched_row` | whole number | Yes | Earlier row of the same file that it repeats or resembles. |
| `decision` | text | Yes | create, link or skip. |
| `outcome` | text | Yes | created, linked, skipped or error. |
| `result_enrolment_id` | ID | Yes | The enrolment that came out of it. |

Also `id`, `organisation_id`, `programme_id`.

#### `reading_log`

Who opened a participant. Written only where the organisation switched it on. One row for each participant, reader and day. Rows older than twelve months are deleted when the next one is written.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `participant_id` | ID | No | The person whose page was opened. |
| `reader_id` | ID | No | The member of staff who opened it. |
| `read_on` | date | No | The day in Malaysia. |

Also `organisation_id`. Only organisation administrators can read this table.

#### `retention_holds`

A decision to keep the personal details of one person longer. While it stands, the details cannot be removed.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `participant_id` | ID | No | The person. One decision at a time. |
| `keep_until` | date | No | Last day of the decision. The person comes up for review again on the next day. |
| `reason` | text | No | Why the details are kept, 3 to 300 characters. Not written to the change history. |
| `decided_by` | ID | No | Who decided. |
| `decided_at` | date and time | No | When. |

Also `organisation_id`. Only organisation administrators can read this table.

### Sessions, coaching and actions

#### `sessions`

Training and coaching sessions.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `cohort_id` | ID | No | The cohort. |
| `kind` | code | No | training or coaching. |
| `format` | code | No | group or individual. Training is always for a group. |
| `title` | text | No | Title. |
| `objectives` | text | Yes | What the session is for. |
| `facilitator_id` | ID | Yes | Staff member who leads it. |
| `facilitator_name` | text | Yes | Name of a facilitator from outside. |
| `session_date` | date | No | Day of the session. |
| `starts_at` | time | Yes | Start time in Kuala Lumpur. |
| `ends_at` | time | Yes | End time in Kuala Lumpur. |
| `mode` | code | No | in_person or online. |
| `venue` | text | Yes | Where it takes place. |
| `online_link` | text | Yes | Address of the online meeting. Must start with https. |
| `status` | code | No | scheduled, delivered or cancelled. A scheduled session becomes delivered when the first person is marked present. |
| `shared_summary` | text | Yes | Coaching summary for the whole group. Do not name participants here. |
| `report_submitted_at` | date and time | Yes | When the coaching report was handed in. |
| `report_submitted_by` | ID | Yes | Who handed it in. |

Also `id`, `organisation_id`, `programme_id`, `created_by`, `created_at`, `updated_at`.

#### `attendance`

One place on the list of one session.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `session_id` | ID | No | The session. |
| `enrolment_id` | ID | No | The enrolment. |
| `status` | code | No | present, absent, excused or unmarked. |
| `marked_by` | ID | Yes | Who marked it last. |
| `marked_at` | date and time | Yes | When it was marked last. |

Also `id`, `organisation_id`, `programme_id`, `created_at`.

#### `coaching_notes`

Private notes. Read by the author and the assigned programme managers. Never in reports or exports.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `session_id` | ID | No | The coaching session. |
| `enrolment_id` | ID | No | The enrolment. |
| `author_id` | ID | No | Who wrote the note. |
| `note` | text | No | The note. |

Also `id`, `organisation_id`, `programme_id`, `created_at`, `updated_at`.

#### `follow_ups`

Actions agreed with a participant.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `enrolment_id` | ID | No | The enrolment. |
| `session_id` | ID | Yes | Session in which it was agreed. Optional. |
| `previous_id` | ID | Yes | The action before this one. |
| `challenge` | text | No | What stands in the way. |
| `action_agreed` | text | No | What was agreed. |
| `responsible` | code | No | Who does it: participant, coach or organisation. |
| `assigned_to` | ID | No | Staff member who follows up. |
| `due_on` | date | No | Due date. |
| `status` | code | No | open, in_progress, completed or cancelled. |
| `progress` | text | Yes | Progress so far. |
| `result` | text | Yes | What happened. Needed to complete an action. |
| `evidence_ref` | text | Yes | Where the proof is kept, such as a file number. |
| `completed_at` | date and time | Yes | When it was completed. |
| `completed_by` | ID | Yes | Who completed it. |

Also `id`, `organisation_id`, `programme_id`, `created_by`, `created_at`, `updated_at`.

### Assessments and outcomes

#### `instruments`

Assessments, such as the knowledge score.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `code` | text | No | Short code. Becomes part of the variable name in exports. |
| `name_en` | text | No | Name in English. |
| `name_ms` | text | No | Name in Bahasa Melayu. |

Also `id`, `organisation_id`, `created_at`.

#### `instrument_versions`

Versions of an assessment. A published version cannot be edited in the application, and the database refuses every change once it has answers.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `instrument_id` | ID | No | The assessment. |
| `version` | whole number | No | 1, 2, 3 and so on. Scores of different versions are never compared. |
| `status` | code | No | draft, published or retired. |
| `scoring` | code | No | direct (one total is typed in) or sum_of_items (the database adds the answers to the required questions). |
| `direction` | code | No | higher_is_better or lower_is_better. |
| `score_min` | number | No | Lowest possible score. |
| `score_max` | number | No | Highest possible score. |
| `unit_en` | text | No | Unit in English. |
| `unit_ms` | text | No | Unit in Bahasa Melayu. |
| `published_at` | date and time | Yes | When it was published. |

Also `id`, `organisation_id`, `created_at`.

#### `instrument_items`

Questions of a version.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `instrument_version_id` | ID | No | The version. |
| `position` | whole number | No | Question number. |
| `text_en` | text | No | Question in English. |
| `text_ms` | text | No | Question in Bahasa Melayu. |
| `value_min` | number | No | Lowest answer. |
| `value_max` | number | No | Highest answer. |
| `is_required` | yes or no | No | Yes when a final assessment needs this answer. |

Also `id`, `organisation_id`.

#### `assessments`

One response of one person at one measurement point. Corrections add a new row and keep the old one.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `enrolment_id` | ID | No | The enrolment. |
| `wave_id` | ID | No | The measurement point. |
| `instrument_version_id` | ID | No | The version that was used. |
| `status` | code | No | draft, finalised or superseded. Only one final response exists for each person, version and point. |
| `state` | code | No | recorded, missing or declined. |
| `assessed_on` | date | No | Day of the assessment. |
| `total_score` | number | Yes | Total score. Empty unless state is recorded. |
| `revision` | whole number | No | 1 for the first final response, then 2, 3 and so on. |
| `supersedes_id` | ID | Yes | The response it replaced. |
| `correction_reason` | text | Yes | Why it was corrected. |
| `recorded_by` | ID | No | Who entered it. |
| `recorded_at` | date and time | No | When it was entered. |
| `finalised_at` | date and time | Yes | When it became final. |

Also `id`, `organisation_id`, `programme_id`.

#### `assessment_items`

Answers to single questions.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `assessment_id` | ID | No | The response. |
| `instrument_version_id` | ID | No | The version, repeated so that an answer cannot belong to a question of another version. |
| `item_id` | ID | No | The question. |
| `state` | code | No | recorded, missing or declined. |
| `value` | number | Yes | The answer. Empty unless state is recorded. |

Also `organisation_id`.

#### `outcome_indicators`

Business measures. Code, type and unit cannot be changed later.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `code` | text | No | Variable name in exports, such as monthly_sales. |
| `label_en` | text | No | Name in English. |
| `label_ms` | text | No | Name in Bahasa Melayu. |
| `value_type` | code | No | currency, count, scale or codes. |
| `unit` | text | No | Unit code. Two values are compared only when their units match. |
| `value_min` | number | Yes | Lowest value accepted. Empty means no limit, so a loss is possible. |
| `value_max` | number | Yes | Highest value accepted. Empty means no limit. |
| `direction` | code | No | higher_is_better or lower_is_better. |
| `options` | structured | No | Choices with their code and both names. For type codes only. |
| `needs_month` | yes or no | No | Yes when the value describes a month. |
| `is_active` | yes or no | No | No when the measure is switched off. Values already recorded are kept. |
| `position` | whole number | No | Order on screen. |

Also `id`, `organisation_id`.

#### `outcome_records`

One business value of one person at one measurement point. Corrections add a new row and keep the old one.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `enrolment_id` | ID | No | The enrolment. |
| `wave_id` | ID | No | The measurement point. |
| `indicator_id` | ID | No | The measure. |
| `state` | code | No | recorded, missing or declined. |
| `value` | number | Yes | The number. Zero is a real zero. A loss is negative. |
| `codes` | list | Yes | Chosen answers, for measures of type codes. |
| `unit` | text | No | Unit at the time of recording. |
| `reference_month` | date | Yes | First day of the month the value describes. |
| `source` | code | Yes | self_reported or documented. |
| `evidence_note` | text | Yes | What was seen, such as a sales book. Not exported. |
| `is_current` | yes or no | No | Yes for the value that counts now. |
| `revision` | whole number | No | 1 for the first value, then 2, 3 and so on. |
| `supersedes_id` | ID | Yes | The value it replaced. |
| `correction_reason` | text | Yes | Why it was corrected. |
| `recorded_by` | ID | No | Who entered it. |
| `asked_on` | date | Yes | Day the person was asked. Empty for values saved before this date was kept. |
| `recorded_at` | date and time | No | When it was entered. |

Also `id`, `organisation_id`, `programme_id`.

#### `answer_imports`

One row for each file that brought in answers. It says what was saved, and holds no answers.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `wave_id` | ID | No | The measurement point the answers were saved for. |
| `file_name` | text | No | Name of the file. |
| `file_hash` | text | No | Fingerprint of the file, to recognise the same file. |
| `score_count` | whole number | No | Scores saved. |
| `value_count` | whole number | No | Business values saved. |
| `replaced_count` | whole number | No | How many of these replaced an earlier answer. |

Also `id`, `organisation_id`, `programme_id`, `created_by`, `created_at`.

### Reports and exports

#### `reports`

Reports and their path from draft to approval.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `cohort_id` | ID | Yes | Empty for the whole programme. |
| `family_id` | ID | No | Shared by all versions of one report. |
| `version` | whole number | No | 1, 2, 3 and so on. |
| `title` | text | No | Title. |
| `language` | code | No | Language of the report. |
| `instrument_version_id` | ID | Yes | Assessment version it compares. |
| `baseline_wave_id` | ID | No | Point before. |
| `comparison_wave_id` | ID | No | Point after. |
| `period_from` | date | Yes | First day of the chosen period. Empty means no limit. |
| `period_to` | date | Yes | Last day of the chosen period. Empty means no limit. |
| `next_steps` | text | Yes | Next actions written by the manager. |
| `limitations` | text | Yes | Limitations written by the manager. |
| `status` | code | No | draft, in_review, approved or revoked. |
| `submitted_by` | ID | Yes | Who sent it for review. |
| `submitted_at` | date and time | Yes | When it was sent for review. |
| `returned_note` | text | Yes | What the administrator asked to change. |
| `approved_by` | ID | Yes | Who approved it. |
| `approved_at` | date and time | Yes | When it was approved. |
| `revoked_by` | ID | Yes | Who withdrew it. |
| `revoked_at` | date and time | Yes | When it was withdrawn. |
| `revoke_reason` | text | Yes | Why it was withdrawn. |
| `needs_review` | yes or no | No | Yes when someone in it no longer allows monitoring. Sharing pauses. |
| `review_reason` | text | Yes | Code of the reason. |
| `flagged_at` | date and time | Yes | When it was flagged. |
| `resolved_by` | ID | Yes | Who cleared the flag. |
| `resolved_at` | date and time | Yes | When the flag was cleared. |
| `resolution_note` | text | Yes | What was decided. |

Also `id`, `organisation_id`, `programme_id`, `created_by`, `created_at`, `updated_at`.

#### `report_snapshots`

The approved internal copy. Never changes.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `report_id` | ID | No | The report. |
| `content` | structured | No | The whole report: text and figures. |
| `filters` | structured | No | Programme, cohort, assessment version, points, period and smallest group that were used. |
| `formula_version` | text | No | Version of the definitions in FORMULAS.md. |
| `language` | code | No | Language of the copy. |
| `content_hash` | text | No | Fingerprint of both copies and the filters. The report page checks it. |
| `approved_by` | ID | No | Who approved it. |
| `approved_at` | date and time | No | When it was approved. |

Also `organisation_id`.

#### `report_publications`

The approved funder copy, with small groups left out. Never changes.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `report_id` | ID | No | The report. |
| `content` | structured | No | The whole report: text and figures. |
| `formula_version` | text | No | Version of the definitions in FORMULAS.md. |
| `language` | code | No | Language of the copy. |
| `min_group_size` | whole number | No | Smallest group shown at the time of approval. |
| `approved_at` | date and time | No | When it was approved. |

Also `organisation_id`.

#### `report_members`

Who was counted in an approved report. Needed to flag it when someone withdraws. Never shown to a funder.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `report_id` | ID | No | The report. |
| `enrolment_id` | ID | No | The enrolment. |
| `is_matched` | yes or no | No | Yes when the person was in the before and after comparison. |

Also `organisation_id`.

#### `report_shares`

Which funder may open which approved report.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `report_id` | ID | No | The report. |
| `viewer_id` | ID | No | The funder. |
| `shared_by` | ID | No | Who shared it. |
| `shared_at` | date and time | No | When it was shared. |
| `revoked_at` | date and time | Yes | When sharing stopped. |

Also `id`, `organisation_id`.

#### `export_log`

One row for each data file that was made. The file itself is not stored.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `purpose` | code | No | monitoring or research. |
| `layout` | text | No | long or wide. |
| `language` | code | No | Language of the data dictionary that goes with it. |
| `filters` | structured | No | Code of the chosen cohort. Empty for the whole programme. |
| `formula_version` | text | No | Version of the definitions in FORMULAS.md. |
| `participant_count` | whole number | No | People in the file. |
| `row_count` | whole number | No | Rows in the file. |
| `file_hash` | text | No | Fingerprint of the file, to prove which file was handed over. |
| `exported_by` | ID | No | Who made it. |
| `exported_at` | date and time | No | When it was made. |
| `needs_review` | yes or no | No | Yes when someone in it has withdrawn since. |
| `flagged_at` | date and time | Yes | When it was flagged. |
| `resolved_by` | ID | Yes | Who cleared the flag. |
| `resolved_at` | date and time | Yes | When the flag was cleared. |
| `resolution_note` | text | Yes | What was done with the file. |

Also `id`, `organisation_id`, `programme_id`.

#### `export_members`

Who was in a data file.

| Column | Type | May be empty | Meaning |
| --- | --- | --- | --- |
| `export_id` | ID | No | The data file. |
| `enrolment_id` | ID | No | The enrolment. |

Also `organisation_id`.

### View and helper table

`current_consents` is a view on `consent_records`. It shows the latest answer for each person and purpose. A person without a row has not given permission.

Four small tables in the schema `app` are out of reach of the data interface:

- `participant_counters` holds the last participant number of each organisation.
- `platform_settings` holds the rule about two-step sign-in for platform administrators, when the last backup was made and whether it is encrypted.
- `sign_in_attempts` counts wrong passwords, wrong codes and requests for a new password for one day, without the address they belong to.
- `password_links` holds the fingerprint of each link for a new password, whom it is for, and when it ends. It is deleted after use, or when the next link is made after its end.

### What is not stored

- National identity numbers. Names and registration references with the shape of a MyKad number are refused.
- Home addresses, dates of birth, household members and household income.
- Uploaded participant lists, after the import is confirmed or discarded.
- Exported files. The export history keeps their fingerprint and the number of people and rows.
- Who looked at a list, a session, a report or the Overview. If the organisation asks for it, the application records who opened the pages of one participant (`reading_log`). It never records what was read there.
