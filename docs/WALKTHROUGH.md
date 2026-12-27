# Five-minute walkthrough for the programme manager

You play Farah, who manages the fictional Kedah Digital Enterprise Pilot. The walkthrough answers three questions a manager is asked every week, and makes one change live so the audience sees the numbers move.

## Before the audience arrives

1. Reset the demonstration on the same day. Due dates count from the day it was filled, so an old demonstration shows more overdue actions than this script says.

   ```bash
   npm run demo:reset -- --yes
   ```

2. Use the built version. It opens pages faster than the development server.

   ```bash
   npm run build
   ```

   ```bash
   npm start
   ```

3. Open http://127.0.0.1:3000 and sign in as `farah@seripadi.example` with `Demo-Kedah-360`. The Overview opens. Leave it there.
4. Practise once, then reset again. The live change can only be made once per reset.

## The script

The words in quotation marks are spoken. The lines in bold say what to press.

### 0:00 Opening

> "Good morning. I manage a digital marketing course for twenty-four women who run small businesses in Kedah. In five minutes I will answer three questions. Who needs us this week? How much did scores change? And what can we honestly tell the funder? Every person you see here is invented."

### 0:25 Who attended, and who needs a call?

**Point at "Overdue actions", then choose "See all follow-ups".**

> "Three agreed actions are overdue, two are due today, and five are due in the next seven days. The most urgent one is at the top. Tan Siew Hoon agreed to write every order in a notebook, and that is now four days late. The coach is Tan Mei Ling. The phone number is here because this participant allowed us to call."

**Choose "Overview" and scroll down to "Who attended".**

> "Twenty-three of the twenty-four came to at least one training session. The system also tells me that one place was never marked, so I know what to ask the coach."

### 1:20 How much did scores change?

**Scroll up to the four boxes and the chart.**

> "Twenty of our twenty-four participants have a score both before and after the course. For those same twenty people, the mean score went from 4.65 to 9.20. That is a gain of 4.55 points out of ten. Each line in the chart stands for the people who share the same two scores, and every line moves to the right."

**Scroll down to "Targets".**

> "Our target was an improvement of more than fifty per cent. Eighteen of the twenty reached it. The other two improved by exactly fifty per cent, so the system does not count them."

### 2:15 One live change

**In "Missing assessments", choose the 3 beside "After training". Choose Normala Bakri, then "Record assessment".**

> "Three people have no score after the course, and here they are. Normala Bakri started with a five. This morning the coach sent me the second score, which is an eight."

**Type 8 and choose "Save as final". Choose "Overview".**

> "The Overview now says twenty-one of twenty-four, and the mean gain moved to 4.48. I did not type that number. It is calculated from the records each time I open this page."

### 3:20 What can we tell the funder?

**Choose "Reports", then "Kedah Digital Enterprise Pilot: results report".**

> "Our administrator approved this report before I made that change. It still says twenty of twenty-four, and a note warns me that the records have changed since. An approved report never changes by itself. To use the new figures, I create a new version, and it is approved again."

**Choose "Funder copy" and scroll slowly to "Results by group", then to "Limitations".**

> "This is what the funder sees. There are no names and no private notes. Small groups are left out, which makes it hard to work out one person's result. The report also says what we do not know, such as who has no score yet and which follow-ups are not due."

### 4:35 Close

> "I always end with this. These figures show that scores changed. They do not prove that the course caused it, because we have no comparison group. Thank you."

**Afterwards, reset the demonstration.**

## Timing

The script holds 425 words. At 130 words a minute that is 3 minutes 15 seconds of speech. The rest is for pressing, loading and letting people look.

| Part | Words | Speaking | Pressing and pauses | Ends at |
| --- | ---: | ---: | ---: | ---: |
| Opening | 50 | 23 s | 2 s | 0:25 |
| Who attended, who needs a call | 92 | 42 s | 13 s | 1:20 |
| How much did scores change | 92 | 42 s | 13 s | 2:15 |
| One live change | 63 | 29 s | 36 s | 3:20 |
| What can we tell the funder | 100 | 46 s | 29 s | 4:35 |
| Close | 28 | 13 s | 12 s | 5:00 |

Running late? Skip "Who attended" and go straight from the overdue actions to the scores. That saves about 20 seconds.

## If something looks different

| You see | Reason | What to do |
| --- | --- | --- |
| 21 of 24 at the start | The live change was already made | Reset the demonstration |
| More than three overdue actions | The demonstration was filled on an earlier day | Reset the demonstration |
| "Too many attempts" at sign-in | Eight wrong passwords in five minutes | Wait as long as the message says |
| No page at all | The database or the application is not running | See the README |

## Questions people ask

**Why 20 people and not 24?** Four people lack a score before, after or both. A mean over different people before and after would mix change with who turned up. The Overview counts the four and links to them.

**Is a gain of 4.55 out of 10 large?** The system describes the change and sets no benchmark. The scale stops at 10, and eight people reached it, so further learning would not show.

**Can the funder ask for one district?** No. A funder has no filters. An administrator decides which approved report to share.

**Is it better than last year?** Choose "Programmes", then "Compare programmes". The demonstration holds a smaller, finished course of the year before: 10 enrolled, 8 matched, and a mean gain of 2.00 instead of 4.55. Say at once that this does not show which course works better, because different people attended.

**What about sales?** Seven businesses have comparable monthly sales. Their median change is RM 250.00. Profit is asked separately and is never worked out from sales.

## What was left out, and why

- **Enrolment and CSV import.** Showing permissions, checks and duplicates properly takes five minutes of its own.
- **The coach's phone screens.** In this installation the application answers only on this computer, so a real phone cannot reach it. Make the browser window as narrow as it goes, signed in as `meiling@seripadi.example`, and start at "Today". To show them on real phones, use an installation as described in [SERVER.md](SERVER.md), section 11.
- **Approval and sharing.** They belong to the administrator, `rohana@seripadi.example`.
- **Bahasa Melayu.** If you have ten seconds, press "Bahasa Melayu" at the top of any page and press "English" to return.
- **Settings and the data export.** They matter to administrators and researchers, less to a general audience.
