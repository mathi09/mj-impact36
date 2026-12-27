# Retention and removal of personal details

This document describes how long MJ Impact360 keeps personal details, who decides about removing them, and what happens when they are removed. It is a working procedure, not legal advice. Using it does not make an organisation compliant with any law.

## 1. Decide these points before real use

Fill in this table with your institution and keep it with the programme file.

| Question | Setting in the application | Your decision |
| --- | --- | --- |
| How many months after the last cohort do names and phone numbers stay? | Settings, Organisation, "Months to keep personal details". 24 unless changed, from 1 to 240. | |
| Who decides about each person? | Any organisation administrator can. Name one person and one deputy. | |
| How often is the review done? | The list is always up to date. Once a month is enough for a pilot. | |
| Where are the paper forms and signed consent forms, and when are they destroyed? | Not covered by the application. | |
| Who holds downloaded files, and when are they deleted? | Settings, Data exports shows who made each file. | |
| How long are backups kept? | `BACKUP_KEEP_DAYS` in the settings of the server. See section 6. | |

⚠ VERIFY: The period must fit your obligations. Check with your data protection officer or legal office (a) whether the Personal Data Protection Act 2010 applies to your organisation and to this programme, and what it says about keeping data no longer than necessary, (b) what your research ethics approval says about storage and destruction, and (c) what the funder's agreement says about keeping records.

## 2. How the review works

The review date of a person is the last day of their last cohort plus the period you chose. If someone joins another cohort later, the date moves with it. Changing the period changes every review date at once. A decision to keep someone longer moves the date to the day after its last day.

Nothing is ever removed automatically. A person has to decide, for each participant.

1. Sign in as an organisation administrator and open **Settings, Retention review**.
2. Read **Due for review**. Each row shows the name and code of the participant, the end of the last cohort and the review date.
3. Decide for each person. Reasons to keep someone longer are, for example, a follow-up measurement that is still planned, an open question about a report, or a duty to keep records.
4. To remove: choose **Remove personal details**, enter a reason without a name, and confirm. This cannot be undone. Afterwards the application shows only the participant code.
5. To keep: choose **Keep longer**, enter the last day and a reason without a name. The person leaves the list and comes back on the day after. Until then the details cannot be removed. **Kept longer** on the same page lists these decisions with the reason and who decided. You can change the day or end the decision at any time. The longest period is ten years.
6. Deal with the copies outside the application (section 5).
7. Write down the participant code and the date in your removal list (section 6).

**Coming up** on the same page shows how many people reach their review date in each later month.

## 3. When a participant asks

1. Make sure that you are speaking with the right person. Use the contact details already on record.
2. Explain what will be removed and what stays (section 4).
3. If the person is still in a running cohort, open their record, choose **Change enrolment status** and select **Left the programme**. The application refuses the removal before that.
4. Ask whether they also withdraw their permissions, and record that first. Removing details and withdrawing permission are two different things:

| Step | Name and phone number | Results in new figures and reports | Reports that were already approved |
| --- | --- | --- | --- |
| Withdraw permission for programme monitoring | Stay | Left out | Marked for review. Sharing pauses until an administrator has decided. |
| Withdraw permission for research use | Stay | Stay. Left out of new research files. | No change |
| Left the programme | Stay | Stay | No change |
| Remove personal details | Removed | Stay, under the participant code | No change |

5. On the person's record, an organisation administrator chooses **Remove personal details** and enters a reason. If a decision to keep the details still stands, the record shows it. End that decision first, if the reason for it no longer holds.
6. Deal with the copies outside the application and tell the person when it is done.

⚠ VERIFY: Check with your data protection officer how quickly you must answer such a request and what you must confirm to the person.

## 4. What is removed and what stays

| Removed | Stays |
| --- | --- |
| Name, phone number and registration reference | Participant code |
| District | Age band, business sector and business stage |
| Private coaching notes | Attendance and assessment scores |
| Challenge, agreed action, progress, result and evidence reference of every action. They read "(removed)" or are empty. | Number, status and dates of the actions |
| Notes on permissions and evidence notes | Each permission answer with its date and notice version |
| Reasons for corrections, transfers and leaving, also in the change history | That a change was made, when and by whom |
| Decision to keep the details longer, with its reason | That such a decision was made, its dates and who made it |
| Title, venue, objectives, link and summary of a coaching visit to this person alone | Date and type of that visit |
| Fingerprint of the imported row | Business values and coded answers |

The figures of earlier reports can therefore still be checked.

**What stays can still point to a person in a small group.** Someone who knows the programme may recognise a combination of cohort, age band and type of business. If that is a concern, talk to your data protection officer before you share data files.

**Shared texts are not searched.** The summary of a group session, the text of a report and the name of an uploaded file are not changed. Do not write participants' names there.

## 5. Copies outside the application

The application cannot reach these. Go through the list each time.

- Data files that were downloaded: Settings, Data exports shows who made each file, when, and for how many people. A file is marked for review when someone in it withdraws the permission it was made for. It is not marked when details are removed, because data files hold no names.
- Printed reports and PDF files. Reports do not name participants, but an internal coaching report does.
- Uploaded participant lists on somebody's computer or phone.
- Names and numbers in coaches' phones, messages and email.
- Paper registration forms and consent forms.
- Backups.

If the same participant list is imported again later, the person is added as a new participant. Delete the old list.

## 6. Backups

A backup holds everything that was in the database when it was made, including details that were removed later. On a computer with the local database, `npm run db:backup` writes such a file to the folder `backups`. On a server it happens every night.

- Set a passphrase (`BACKUP_PASSPHRASE`), so that the files are encrypted. A server has one from the start. Keep it in another place than the files. Without it nobody can open them, and nobody can help you.
- Keep backups only as long as you need them for recovery. With `BACKUP_KEEP_DAYS` older files are deleted after each new backup, except the newest seven. Copies that you store elsewhere have to be deleted there.
- Someone's details are completely gone only when the last backup that holds them is gone. If you tell a participant when their details are deleted, count that time as well.
- Keep a removal list outside the database with participant codes and dates only.
- After restoring a backup, open the removal list and remove the details of everyone who was removed after the backup was made.

## 7. Other personal data in the system

| Data | How long it stays |
| --- | --- |
| Names and phone numbers in an unfinished import | Until someone confirms or discards it. Retention review lists these with a button to discard them. Previews older than seven days are also deleted when the next list is uploaded to that programme. |
| Email addresses of invited staff | In the list of invitations. An invitation works for seven days. |
| Messages to staff, if email is switched on | On your mail server and in the mailbox of the receiver, as long as those keep them. They name staff and the organisation, never participants. |
| Names and accounts of staff | They stay, because records show who made them. Suspending a member ends the access at once. |
| Change history | No end date. It records which details were changed, not the names or phone numbers. A reason is stored as it was typed, so a name must never be written there. |
| Record of who opened a participant, if switched on | Twelve months. It holds the reader, the participant and the day, for staff and participants alike. It stays when personal details are removed, because it shows only the participant code from then on. |
| Server messages | The application writes codes of errors, never names or entered text. On a server installed as in [SERVER.md](SERVER.md), each part keeps at most 50 MB and no log of visits exists. A web server in front of it may keep one. |

## 8. At the end of a pilot

When the programme file is complete and nobody needs the application any more, the whole database can be deleted. Make sure that approved reports and data files are stored where your institution wants them.

On a server, run this in the folder `deploy`:

```bash
./impact360.sh delete
```

On a computer with the local database, run:

```bash
npm run db:delete
```

Both ask you to type "delete" first and then delete every organisation, participant, report and account. Files in the folder `backups` stay. Delete them yourself, and the copies in other places too.
