# The format

## The private repository

```
courses/<course>/course.json            the list of lessons
courses/<course>/<lesson>/lesson.json   one lesson
courses/<course>/<lesson>/images/…      its pictures
courses/<course>/<lesson>/audio/…       its sound
progress/<device>.json                  the answers from one device, written by the app
```

`course.json` has `format` (1), `id`, `title`, `language` (such as `cs`, for the accent keys) and `lessons`, a list of `{ "id", "file" }`.

## A lesson

A lesson has `format` (1), `id`, `title`, an optional `number`, and `sections`. A section has a `title` and `exercises`. Exercises follow the order of the book.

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
| `example`, `note`, `text` | Optional: an example, a grammar rule, a text or dialogue to read |
| `audio` | Optional: a file, from the folder of the lesson |
| `unkeyed` | `true` when the book has no key, so the answers were not checked against one. The app says so |

| Field of a question | |
| --- | --- |
| `id` | Unique in the exercise |
| `q` | The text. Each `{}` is a gap. Without one, the answer goes below the text |
| `a` | A list with one answer for each gap. An answer can be a list of texts that are all right, and the first one is shown |
| `image` | Optional: a file, from the folder of the lesson |

| Kind | What you do | `a` |
| --- | --- | --- |
| `pick` | Tap the right choice for each gap. Also for matching and sorting | Each one is in `options` |
| `type` | Write | |
| `order` | Put lines in order | The lines in the right order |
| `self` | Speak or write, compare, and say how it went | One text to compare with, or leave it out |

**Don't change an `id` after you have answered questions.** Saved answers point to course/lesson/exercise/question. Everything else can change: fixing a typo keeps your progress.

Check a lesson with `node tools/check.js <folder of the private repository>`.

## Saved answers

```json
{ "q": "czech/l03/wb-15/2", "t": 1798778400000, "r": "accents", "a": "cernou kavu" }
```

`q` is the question, `t` the time in milliseconds, `r` the result (`right`, `accents`, `wrong`, or `paper` for done in the book), and `a` what you answered when it wasn't right. Nothing else is saved. Levels and dates are worked out from these, see `rules.js`.
