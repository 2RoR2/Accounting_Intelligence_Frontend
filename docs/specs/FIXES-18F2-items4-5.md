# FIXES-18F2, items 4 and 5: the bank account line and the needed note

Both change a screen, so they share one pull request and one look. Item 5 is at the end.

# Item 4: "Bank account not compared"

## Package

Round 18 fixes F, part F2 (frontend), item 4: show the "Bank account not compared" line from fixes E (backend pull request
190) on the document review and where an agent's proposal is approved. It is plain information: no reason is asked and
nothing is blocked. The server's own title and text are shown, as plain text.

## What changed

- **Document review**: the line stands above the fields, where the held-account panel stands.
- **Agents, a proposal about a document**: the same line stands above the journal and the Approve button.
- A held or changed account looks and works as before.

## Decisions

- **The source is `notice` from `GET /api/agents/payee/documents/{id}`.** `GET /api/insights/fraud` gives the same words in
  `notes`, but it answers 404 while the AI features are off, and then the line would be missing.
- **`notes` stays unread.** The Fraud Shield panel on the review page would otherwise say the same thing twice.
- **No text of our own.** A new case from the server appears without a change here. React prints it as text, so a tag in it is
  shown and never drawn. A notice without a title or a text is no notice.
- **A neutral box with an information icon**, not the warning colour of a hold.
- **On a proposal, a check that cannot be loaded says so and offers "Try again".** The buttons stay usable: the server still
  refuses a held bill. A 403 or 404 shows nothing, as on the review page.
- The line also shows to an accountant who may read a proposal but not decide it.
- **A name printed on the bill can stand in the text** (backend pull request 197). It wraps inside the box, also a name without
  spaces.

## How it was checked

- `tests/payee-hold.test.ts`: the words are kept as sent, not compared is not held, an unusable notice is no notice.
- `fe02-payee.spec.ts`, faked backend: the server's words, words the page has never seen, a tag shown as text, no button in the
  line, and approval sent without a reason. A printed name, one with a tag in it and one of 120 letters without a space, at 375.
  Also axe and page width, in both themes at 1440 and 375.
- `fe02.spec.ts`, faked backend: the line beside the decision, a failed load with "Try again", and the approval going through.
- `layout.spec.ts`, real backend (`npm run test:screens`): the walk's bill shows no line. Its supplier is changed to one with no
  history and the line appears with the server's text. Changed back, it goes.

The approval screen was checked with a faked backend only: the set-up has no proposal waiting for approval.

# Item 5: a note when signing over a difference

## Package

The backend (FIXES-18F1, pull request 193) asks for a note when a person signs a close step whose newest evidence pack shows a
difference. The sign dialog said "Note (optional)", so the person learned it only from a refusal.

## What changed

- When a step answers `noteRequired`, the dialog shows `noteReason` in the server's own words, the label reads "Note (needed)"
  and "Sign this step" waits for a note that is not only spaces.
- A 409 `CLOSE_NOTE_REQUIRED` that comes anyway shows its message in the dialog. The board is read again, the typed text stays,
  and the note is needed from then on. Only the last part is new: the dialog already handled every refusal this way.
- When no note is needed, nothing changes. An older server without the two fields asks for none.

## Decisions

- The reason uses the dialogs' existing warning box, and "Note (needed)" follows "Reason (needed)" of the reopen dialog.
- The refusal repeats the reason, so the box is left out while the refusal shows. The same sentence never stands twice.
- The placeholder is "Why do you sign this step?". The reason is not always a difference: a pack can also be unreadable.

## How it was checked

- `tests/fe06-close-board.test.ts`: the server's words as plain text, the disabled button, no repeated reason, no fields.
- `fe06-close-board.spec.ts`, faked backend: spaces are no note, the note is sent once, a step without the rule is as before, and
  a pack that changes while the dialog is open. The axe and width checks now open the dialog with a needed note.
- Real backend at `5eafbfc`: every step of both open months answers the two fields, with no note needed.

The needed note was not seen on a real backend. The server asks for it only on a step that is ready, and the set-up's bank
reconciliation never is.
