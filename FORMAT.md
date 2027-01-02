# The format

## The private repository

```
courses/<course>/course.json            the list of lessons
courses/<course>/<lesson>/lesson.json   one lesson
courses/<course>/<lesson>/images/…      its pictures
courses/<course>/<lesson>/audio/…       its sound
courses/<course>/<lesson>/voice/…       recordings that say the answers
courses/<course>/own/lesson.json        your own questions (optional)
packs/<course>/<lesson>/…               the small files of a lesson once more, many in one (made by a tool, see below)
progress/<device>.json                  the answers from one device, written by the app
```

`course.json` has `format` (1), `id`, `title`, `language` (such as `cs`) and `lessons`, a list of `{ "id", "file" }`. All of these are needed: without one, the app leaves the course out and says so.

## A lesson

A lesson has `format` (1), `id`, `title`, an optional `number`, an optional `about` (what the lesson is for), and `sections`. A section has a `title` and `exercises`. Exercises follow the order of the book. A section with `"test": true` is a test: the app shows its results only at the end of the section. Leave out an optional field that you don't need, because `null` is a mistake.

```json
{
  "id": "wb-15",
  "source": "Workbook p. 30, ex. 15",
  "kind": "type",
  "task": "Write the verb in the right form.",
  "example": "Já jsem doma.",
  "note": "být: jsem, jsi, je, jsme, jste, jsou",
  "items": [
    { "id": "1", "q": "My {} doma.", "a": ["jsme"] },
    { "id": "2", "q": "{} tady, nebo {} tam?", "a": ["Je", ["není", "nejsou"]] }
  ]
}
```

| Field of an exercise | |
| --- | --- |
| `id`, `source`, `kind`, `task`, `items` | Always there |
| `options` | The choices, for `pick`. A question can have its own `options` instead |
| `example`, `note`, `text` | Optional: an example, a grammar box of the book, a text or dialogue to read. The app opens the grammar box after a miss |
| `textTitle` | Optional: what to call the `text`, in the language of the lesson, such as “Jídelní lístek” (menu), when it isn't something to read through. The app says “Read the text” otherwise |
| `added` | `true` when this is not an exercise in the book, such as one made from a word list. The app says so |
| `with` | `true` when this goes with the exercise above it in the same section, such as one from a workbook. The list on the home screen shows it indented |
| `tip` | Optional: something from the teacher's guide of the book, such as what the exercise is for |
| `hint` | Optional: what to do, in the app's own words. The app shows it apart from the words of the book, and has a general one for each kind |
| `write` | Optional, for `self`: the headings of the boxes to write in, in the language of the lesson, such as `["jídlo", "pití"]`. One box without a heading when left out, and none with `[]` |
| `audio` | Optional: a file, from the folder of the lesson |
| `unkeyed` | `true` when the book has no key, so the answers were not checked against one. A note for whoever edits the lesson: the app doesn't show it |
| `from` | Optional, with `unkeyed`: where the answers come from, when that isn't only Claude. Also a note that the app doesn't show |

| Field of a question | |
| --- | --- |
| `id` | Unique in the exercise. Every id is a text of letters without accents, digits, `_` and `-` |
| `q` | The text. Each `{}` is a gap. Without one, the answer goes below the text |
| `a` | A list with one answer for each gap. An answer can be a list of texts that are all right, and the first one is shown |
| `image` | Optional: a file, from the folder of the lesson. Pictures can be jpg, png, webp, gif or svg, and sound mp3, m4a or wav |
| `voice` | Optional: a sound file, from the folder of the lesson, that says the answer. The app plays it after you answer, or with the example answer of a `self` question, which then needs an `a`. In a test it is silent until the results. The best thing to say is the whole sentence with the answer in it |

| Kind | What you do | `a` |
| --- | --- | --- |
| `pick` | Tap the right choice for each gap. Also for matching and sorting | Each one is in `options` |
| `type` | Write | |
| `order` | Put lines in order | The lines in the right order |
| `self` | Speak or write, compare, and say how it went | A list with one text to compare with, or leave it out |

A `pick` question with one gap shows all its `options` when they fit on a phone, in about seven rows. Of a longer list it shows about six: all that is right, and the wrong ones with the most similar spelling. To choose them yourself, give the question its own, shorter `options`. Every choice that also makes sense belongs in `a`, because the app calls all others wrong.

The app decides by itself whether the questions of an exercise come one at a time or share a screen. They share one when there are at least four, without pictures, with choices that fit in two rows, and without a `text`, unless there is `audio` too. `order` questions, and `self` questions without an `a` or with several boxes, always come one at a time.

**Don't change an `id` after you have answered questions.** Saved answers point to course/lesson/exercise/question. Everything else can change: fixing a typo keeps your progress.

Check a lesson with `node tools/check.js <folder of the private repository>`. It names every mistake, also a file that is missing, or a typing mistake in the name of a field.

## Everything on its own screen

On a phone you can't turn to another page, so an exercise must have on its own screen all that it needs. Books often point elsewhere: to a page, a menu, a table, a picture, the text or recording of an exercise before, a dictionary, or what a partner has. For each exercise of a new lesson, read the instruction, the questions, the `tip` and the `hint`, and ask what you would have to look up. Then bring that along:

- Keep the instruction of the book as it is, also when it names a page. Say in the `hint` where the thing is now, such as “The menu of page 25 is here”.
- Best is in the question itself. Cut a long menu or table into its own parts, with one question for each. Then it is in sight without a tap, also in a review, and four or more of these short questions share a screen.
- A text or dialogue that all questions are about goes in `text`, again in each exercise that needs it. Fill its gaps in only where that gives no answers away. It opens with a tap, above the questions, and a `hint` can say so. When there is a recording of it, add the `audio` too: without it, a `text` makes the questions come one at a time.
- For a partner, let the `hint` say how to play both, and put the partner's half in the questions.

A new question gets a new `id`, and the old ones keep theirs.

## Adding a lesson

A new lesson is content only, and needs no change in the app:

1. Put its files in a new folder, such as `courses/<course>/l04/`.
2. See that each exercise has everything on its own screen, as above.
3. Add it to `lessons` in `course.json`, in its place in the book. The app shows the lessons in this order.
4. Run the check, then `node tools/pack.js <folder of the private repository>`, and push.

Lessons can come in any order, also an earlier one later on. The app stays in the lesson of the last question that was new to you, and goes to another one when you open it or when the first one is done. Another book or language is another folder in `courses/`, with its own `course.json`. A lesson with a mistake that the check would find is left out, and the first screen says so, while the others go on working.

Correcting a lesson keeps its answers, as long as the ids stay. New questions in it show up as new, and answers to questions that are gone are ignored.

## Packs

GitHub allows 5,000 requests an hour for everything that you do there, and a lesson can have hundreds of pictures and recordings. So `tools/pack.js` also puts them together in packs of at most 1 MB, and a new phone gets a lesson in about 30 requests. You never edit these files:

- `1.pack`, `2.pack` and so on are the files of the lesson, right after each other, and nothing else. Files of more than 200 KB are not in it.
- `index.json` has what is in each pack, in order: `{ "1.pack": [["<sha>", <size in bytes>], …] }`. The sha is git's own name for what is in a file, the same as in the list of files that the app gets from GitHub.

The app uses a pack when it needs more than ten files from it, or at least half of them, and gets all others one by one. It compares each file with its sha. So packs that are old, damaged or not there can't bring in anything wrong: the lesson only takes more requests.

Run the tool after each change. It leaves the packs that are there as they are, so the repository doesn't grow with each change, and makes a new one when more than ten files are in none. To start again, for example after many changes, delete the folder of the lesson in `packs/` and run it.

## Your own questions

For a topic that needs more practice, put questions in `own/lesson.json` in the folder of the course. It is a lesson like the others, with the `id` `own` and one section for each topic. The app finds it by itself, so it is not in `course.json`, and adding or changing a lesson of the book never touches it. The answers and “Review” work as for all other questions.

## Saved answers

Each device has one file, `progress/<device>.json`, with one answer on a line:

```json
{
"format": 1,
"device": "3fa9c01b",
"answers": [
{"q":"czech/l03/wb-15/1","t":1798778340000,"r":"right"},
{"q":"czech/l03/wb-15/2","t":1798778400000,"r":"accents","a":"cernou kavu"}
]
}
```

`q` is the question, `t` the time in milliseconds, `r` the result (`right`, `accents` or `wrong`), and `a` what you answered when it wasn't right, or what you wrote in a `self` exercise. Nothing else is saved. Levels and dates are worked out from these, see `rules.js`.
