import assert from "node:assert/strict"
import { test } from "node:test"
import { afterCopy, afterShare, buttonLabels, fieldLabel, shareLink, type Sharing } from "./share.ts"

const TARGET = { title: "La cour des grands", text: "Les députés dans l'hémicycle.", url: "https://cour-des-grands.fr/?color=vote" }

function recording(share: Sharing["share"], writes = true) {
  const written: string[] = []
  const clipboard = {
    writeText: (text: string) => {
      written.push(text)
      return writes ? Promise.resolve() : Promise.reject(new DOMException("Write permission denied.", "NotAllowedError"))
    },
  }
  return { sharing: { share, clipboard }, written }
}

test("a view is shared through the phone's share sheet with the site's name, the phrase and the link, and nothing is copied", async () => {
  const sent: ShareData[] = []
  const { sharing, written } = recording(data => {
    sent.push(data)
    return Promise.resolve()
  })
  assert.equal(await shareLink(TARGET, sharing), "shared")
  assert.deepEqual(sent, [TARGET])
  assert.deepEqual(written, [])
})

test("without a share sheet, or when it fails, the link is copied, and a refused copy is reported so the link can be shown", async () => {
  const none = recording(undefined)
  assert.equal(await shareLink(TARGET, none.sharing), "copied")
  assert.deepEqual(none.written, [TARGET.url])
  const refused = recording(() => Promise.reject(new DOMException("Not allowed.", "NotAllowedError")))
  assert.equal(await shareLink(TARGET, refused.sharing), "copied")
  assert.deepEqual(refused.written, [TARGET.url])
  assert.equal(await shareLink(TARGET, recording(undefined, false).sharing), "failed")
  assert.equal(await shareLink(TARGET, { share: undefined, clipboard: undefined }), "failed")
})

test("closing the share sheet copies nothing and reports no failure", async () => {
  const closed = recording(() => Promise.reject(new DOMException("Share canceled.", "AbortError")))
  assert.equal(await shareLink(TARGET, closed.sharing), "aborted")
  assert.deepEqual(closed.written, [])
})

const CODE = '<iframe src="https://cour-des-grands.fr/embed?color=vote"></iframe>'

test("a refused copy keeps the text to copy by hand, announced as the link or the embed code it is", () => {
  const link = afterShare(TARGET.url, "failed")
  const code = afterCopy("embed", CODE, "failed")
  assert.deepEqual(link, { kind: "failed", what: "link", text: TARGET.url })
  assert.deepEqual(code, { kind: "failed", what: "embed", text: CODE })
  assert.equal(fieldLabel("link"), "Lien de cette vue, à copier")
  assert.equal(fieldLabel("embed"), "Code d'intégration de cette vue, à copier")
})

test("a copy made says so on its own button only", () => {
  const link = afterShare(TARGET.url, "copied")
  const code = afterCopy("embed", CODE, "copied")
  assert.deepEqual(link, { kind: "copied", what: "link" })
  assert.deepEqual(code, { kind: "copied", what: "embed" })
  assert.deepEqual(buttonLabels({ kind: "ready" }), { share: "Partager cette vue", embed: "Intégrer cette vue" })
  assert.deepEqual(buttonLabels({ kind: "copied", what: "link" }), { share: "Lien copié", embed: "Intégrer cette vue" })
  assert.deepEqual(buttonLabels({ kind: "copied", what: "embed" }), { share: "Partager cette vue", embed: "Code copié" })
  // @ts-expect-error a refused copy shows the text to copy in place of the buttons
  buttonLabels({ kind: "failed", what: "embed", text: CODE })
})

test("a view shared through the sheet, or a sheet closed, leaves the buttons as they were", () => {
  assert.equal(afterShare(TARGET.url, "shared"), null)
  assert.equal(afterShare(TARGET.url, "aborted"), null)
})
