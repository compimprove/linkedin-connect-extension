# Add Or Remove Title Guidance

This guide explains how to update the title-matching logic for the `linkedin-connect` Chrome extension.

## Purpose

Use this document when you need to:

- add a new title that should be treated as a match
- remove a title from matching
- move a title from match to exclude
- adjust how ambiguous titles are handled

## Main File To Edit

All title filtering logic lives in:

- `/Users/compi/source/personal/linkedin-connect-extension/content.js`

The main sections are:

- `TITLE_SCORING` near [content.js](/Users/compi/source/personal/linkedin-connect-extension/content.js):8
- `scoreProfileTitle()` near [content.js](/Users/compi/source/personal/linkedin-connect-extension/content.js):515
- `normalizeTitleForScoring()` near [content.js](/Users/compi/source/personal/linkedin-connect-extension/content.js):555

## How Matching Works

The extension only treats a profile as a connect target when both conditions are true:

1. The profile has at least `100` mutual connections.
2. The extracted role title passes `scoreProfileTitle()`.

`scoreProfileTitle()` uses `TITLE_SCORING` with four keyword buckets:

- `strongInclude`: direct target titles, usually worth `+3`
- `mediumInclude`: broader related terms, usually worth `+2`
- `strongExclude`: titles that should not match, usually worth `-3`
- `reviewOnly`: vague terms that should not match by themselves

Current match rule:

- final score `>= 3` means the title is a match

## Which Bucket To Use

Use `strongInclude` when:

- the title is clearly part of your target audience
- the title alone should be enough to match
- examples: `software engineer`, `solution architect`, `technical leader`

Use `mediumInclude` when:

- the term is useful but too broad on its own
- it should help other strong terms rather than act alone
- examples: `developer`, `engineer`, `hr`

Use `strongExclude` when:

- you explicitly do not want that role matched
- it previously matched too often by accident
- examples: `automation tester`, `qa engineer`, `sales`

Use `reviewOnly` when:

- the word is too vague to be useful alone
- it should not create a match unless another include keyword is present
- examples: `consultant`, `manager`, `lead`

## Add A New Title

Example: add `technical leader`.

1. Open `/Users/compi/source/personal/linkedin-connect-extension/content.js`
2. Find `const TITLE_SCORING = { ... }`
3. Add the new normalized title string to the correct bucket
4. Keep strings lowercase
5. Run a syntax check:

```bash
node -e "new Function(require('fs').readFileSync('content.js','utf8'))"
```

Guideline:

- if the full phrase should match directly, add it to `strongInclude`
- if it is broad and only supportive, add it to `mediumInclude`

## Remove A Title

If a title should no longer match:

1. Remove it from `strongInclude` or `mediumInclude`
2. If it should be actively blocked, add it to `strongExclude`
3. Re-run the syntax check

Example:

- remove `automation tester` from include lists
- add `automation tester` to `strongExclude`

## Normalize Variants

Before matching, titles pass through `normalizeTitleForScoring()`.

Use that function when a new title appears in multiple forms, for example:

- `front end` and `frontend`
- `back end` and `backend`
- `full-stack` and `full stack`

If adding a title requires variant cleanup, update `normalizeTitleForScoring()` first, then add the normalized keyword to `TITLE_SCORING`.

## Safe Editing Rules

- Keep all keywords lowercase
- Prefer full phrases over single words
- Avoid adding broad words like `manager` or `consultant` to `strongInclude`
- If a role is ambiguous, prefer `mediumInclude` or `reviewOnly`
- If a role is explicitly unwanted, place it in `strongExclude`

## Good Examples

Add to `strongInclude`:

- `technical leader`
- `data architect`
- `staff software engineer`

Add to `strongExclude`:

- `manual tester`
- `qa lead`
- `business development manager`

## After Editing

Always verify:

1. `content.js` still parses
2. intended titles now match or stop matching
3. existing wanted titles are not accidentally broken

Recommended command:

```bash
node -e "new Function(require('fs').readFileSync('content.js','utf8'))"
```

## Important Note

Do not change the connection flow when the request is only about title matching.

Title updates should usually affect only:

- `TITLE_SCORING`
- `normalizeTitleForScoring()` if variant cleanup is needed

They should not change:

- scroll timing
- connect timing
- session limits
- popup rendering
