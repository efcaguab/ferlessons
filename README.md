# Ferlessons

Lessons in small pieces, for a phone. A small web app that installs on the Home Screen, works offline, and remembers every answer. It ships with a tiny sample only: real lessons come from a private GitHub repository of your own, and your answers are saved there too.

## How it is put together

Plain JavaScript, no framework, no build step.

| File | What it does |
| --- | --- |
| `rules.js` | What counts as right, when a question comes back, and which questions are next. Start reading here. |
| `session.js` | One practice session: what comes next, when a miss comes back, how a test goes, and the score at the end. |
| `format.js` | The format of lessons and saved answers. [FORMAT.md](FORMAT.md) explains it. |
| `mistakes.js` | Finds mistakes in a lesson, such as an answer that isn't one of the choices. |
| `store.js` | Keeps the answers and a copy of the lessons in the browser's database (IndexedDB). |
| `sync.js` | Gets lessons from the private repository, and saves answers there. |
| `packs.js` | Takes the small files of a lesson out of a pack, so that a lesson needs few requests to GitHub. |
| `sound.js` | Whether the sound is on. Also makes the short sound for a right answer, and the one for the goal of the day. |
| `app.js` | Starts the app, and switches between the screens. |
| `screens/` | One file for each screen, and `dom.js` with what they share. `practice.js` shows one question at a time, and `together.js` several. Both use `kinds.js`, which has the four kinds of questions, `feedback.js`, which says whether an answer is right and why not, and `recordings.js`, which plays the sound of an exercise, with the buttons of `player.js`, and says the answer after you have answered. `text.js` shows the texts of a lesson. `goal.js` shows the goal for the day, and `taps.js` ignores the second half of a double tap. |
| `sw.js` | Keeps a copy of the app's files on the device, so it opens offline. |
| `tools/check.js` | Checks lessons for mistakes before they go to the private repository. |
| `tools/pack.js` | Puts the small files of each lesson together in packs. [FORMAT.md](FORMAT.md) explains them. |

## The rules

- There are no rounds: questions go on until you stop. Every answer is saved at once, so you can stop anywhere. Tests are a little different, see below.
- The goal for a day is 40 different questions (`GOAL` in `rules.js`), right or wrong, and speaking counts too. It is worked out from the answers, so after a sync it is the same on every device in the same time zone. The device where you meet it says so once: before the next question, after a test, or on the first screen when you had stopped or closed the app. Then you can go on for as long as you like. While you practise, a line at the top shows how far you are in it, such as 12/40, and after the goal ✓ with the number. The first screen shows the week, and a tap on a day shows its date and its number of questions. There is no streak to lose, and a day without practice isn't marked.
- “Continue” starts with questions that came back, and then follows the book, from the first question without an answer. What you missed comes first, until you have had it right on two other days. Others follow until you have seen ten questions again that day, one from each exercise in turn. So it is at most ten in one go (`MOST_BACK` in `rules.js`), and every day has something new too. The rest waits for another day, or for when nothing else is new. Then it follows after the last new question, and the button says “Review” when there are no new ones at all.
- “Continue” stays in the lesson of the last question that was new to you, until it is done. To change, open another lesson. What came back doesn't change it. An exercise that you choose yourself goes on into the next ones. In the list, a small sign shows which ones have a recording and which ones you say or write.
- A question that you miss comes back after four others, until you get it right.
- Questions come one at a time, and the line above says which one of its exercise it is, such as “3 of 10”. After the first one the instructions of the exercise get smaller, and its example is behind a button, like its grammar box and its text. When a question is too long for the screen, `screens/room.js` makes it more compact, so that you see all the choices at once if that is possible. An exercise with at least four short questions (`fitsOneScreen` in `rules.js`) has them all on one screen instead. There one button at the bottom checks what you filled in, also when you stop, but not a word that you were still typing. What you haven't checked yet is gone when the phone closes the app. The misses come back together, right after the others, and what you skip stays without an answer. A test, and what came back, are always one at a time.
- After a miss, the right answer shows, and the lines of the grammar box that explain it (`rule` in [FORMAT.md](FORMAT.md)). The rest of the box is behind “More grammar”. With several questions on the screen this comes over the page, until you tap “OK” or answer the next one, so that nothing moves. When you type there, it is behind “Why?” next to the answer, because the keyboard would be in front of it.
- A test shows nothing about right or wrong until its end. Another tap changes an answer until you tap “Next”, and only then it is saved. Then come the score and the misses, and the misses are asked again like other questions. If you stop half way, “Continue” goes on, and the misses don't come back until the test is finished. When you take a finished test again, its answers are saved together at the end, so stopping half way drops them. When a question from a test comes back on another day, it is like all others.
- Speaking and writing exercises are not checked. You can write in a box, compare with an example, and choose “Ask me again” (like a miss) or “Got it”. With several on the screen, “Ask again” is a switch, and without it a question counts as done when you go on, stop or leave the app. When it is the only question left, “Ask me again” ends the session, and the question comes back the next time. They don't count in the score at the end.
- Later a question comes back on another day. The waits are 1, 3, 7, 21 and 60 days. Right the first time starts at 7 days, a miss goes back to 1 day, and each right answer after the wait goes one step up.
- Only the first answer of a day counts for the waits.
- With typing, capitals and punctuation make no difference. An answer that is right apart from its accents shows “Check the accents”, and comes back the next day. The letters that differ from the right answer have a line below them, and so do those of an open answer that is nearly the same as its example.
- “Count as right” is for an answer that is fine but not in the key, or a tap on the wrong choice.
- The second half of a double tap doesn’t count, because something else may have come in the same place by then, such as “Count as right” or the next question. On a slow phone it can take longer until that comes, and then a tap in the same place doesn’t count for a moment either. What can’t be undone has a longer pause: “Count as right” when it has just come over the page, “Skip the rest” after “OK”, and in a test “Next” with nothing written yet.

The app stores your answers, and works out everything else from them when it opens. So after changing a rule, such as `WAITS`, all questions follow it at once.

## The sound and the colours

What you tap or write turns green when it is right, and two short notes play, like a marimba. A miss turns red, without notes, and the right choice turns green. “Check the accents” has no colour and no sound, because it is neither. Speaking and writing exercises have none either. The notes stay silent while a recording of the lesson plays. When you meet the goal for the day, four notes play, but not over a recording. The app makes them itself, so there is no audio file. To change them, edit the numbers in `sound.js`.

In a grammar box, each gender has a colour: `--ma`, `--mi`, `--f` and `--n` in `style.css`.

A question can have a recording that says the answer (`voice` in [FORMAT.md](FORMAT.md)). It plays after you answer, never before, because it would give the answer away. After a right answer it waits for the two notes. It stays silent in a test until the results, and while a recording of the lesson plays, and “Hear it” plays it again.

The speaker at the top turns off what plays by itself, which is the notes and that voice. What you tap to hear always plays. An iPhone also treats the two differently: what plays by itself goes along with your own music and is silent in silent mode, and what you tap to hear plays alone, also in silent mode.

An exercise that you can't do without its recording (`listen` in [FORMAT.md](FORMAT.md)) has “Can’t listen now? Skip this”. That also skips those right after it that need sound, and they stay without an answer, so “Continue” comes back to them. With several questions on the screen, “Skip this exercise” at the bottom does the same for that exercise.

## The size of the text

On an iPhone all text follows the text size that is set there, and the large sizes for accessibility too. So in `style.css` text gets its size in `rem`, not in pixels. 1rem is 17 pixels unless someone changes it.

## The sync

Each device writes only its own file, `progress/<device>.json`, and reads those of the others. So two devices can't overwrite each other. The app syncs when it opens, when you come back to it, when you stop or leave the app, 15 seconds after an answer, and at least every 2 minutes while you go on. When a sync fails for a reason that doesn't pass by itself, such as a token that has expired, the first screen says so, with the number of answers that are only on this device. It also does after Disconnect, as soon as there are new answers.

A sync goes in this order: the texts of the lessons and the answers of other devices, then your own answers, and last the pictures and the sound, because those take longest and may not fit. What has come in stays, so after a failure the next sync goes on with the rest. A full device still sends its answers.

GitHub allows 5,000 requests an hour, together with everything else that you do there. The small files of a lesson come in packs, so a lesson needs about 30. At the limit GitHub says when it takes requests again, and the app asks nothing before that, for an hour at most. Your answers wait on the device.

Connect on the Settings screen with a GitHub token that can only reach the private repository, with “Contents” set to “Read and write”. The app refuses a public repository, and a token that can only read. When the token stops working, make a new one and give it to “Use a new token” on the same screen. The old one stays until the new one works. Disconnect asks first, because to connect again you need a new token.

## What is on the device

| Where | What |
| --- | --- |
| The database `ferlessons` (IndexedDB), from `store.js` | `answers`: every answer given on this device. `files`: a copy of the files in the private repository. `shas`: the version of each of them |
| `localStorage` | `ferlessons-device`: the name of the file for this device. `ferlessons-sync`: the repository and the token. `ferlessons-sync-head`, `ferlessons-sync-last` and `ferlessons-sync-until`: what the last sync saw, when it was, and until when GitHub takes no more requests. `ferlessons-sound-off`: the sound is turned off. `ferlessons-unsaved`: answers that the database didn't take yet. `ferlessons-goal-met`: the goal was met, and the app hasn't said so yet |
| The cache, from `sw.js` | The files of the app itself |

Phones in use have all of this already, and a new version of the app has to go on from it. `tests/saved.test.js` checks that with what a phone had in January 2027.

## Put it online

Settings → Pages → Deploy from a branch → `main`, folder `/ (root)`. On an iPhone, open the address in Safari, tap Share, then Add to Home Screen, and connect to the private repository there.

## Change it

Run the app on a computer with `python3 -m http.server`, then open http://localhost:8000.

After changing a file, run `node --test`. It checks the rules, uses the app in a browser with the size of a phone, and says which `VERSION` to put in `sw.js`. Without a new version, installed copies keep the old files, and with a wrong one too: a device only takes files that belong to the `VERSION` that came with them, so that two versions are never mixed. An open app goes over to a new version when it is on the first screen.

The tests need Node 22 and [Playwright](https://playwright.dev). To install it, run `npm install --no-save playwright && npx playwright install chromium` once. There is one file for each subject in `tests/`. `rules`, `session`, `format`, `mistakes` and `version` need no browser, so they are the quickest: `node --test tests/session.test.js`. The others use the app the way you do, through `tests/helpers/device.js`. That file knows what the screens are made of, so when a screen changes, change it there and leave the tests as they are. `tests/helpers/lessons.js` makes up lessons, and `tests/helpers/github.js` stands in for GitHub.

## Keep private things out

Never commit lessons from a book, answers or tokens here. The token is stored in the browser, where other pages on the same `github.io` address could read it, so only host pages there that you trust.

The font is [Jost](https://github.com/indestructible-type/Jost), under the SIL Open Font License (`fonts/OFL.txt`).
