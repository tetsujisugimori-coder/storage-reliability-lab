"use strict";
const assert = require("node:assert/strict");

async function inspectRecords({ dbName, dbVersion, id, tagName }) {
  const handle = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, dbVersion);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  let output;
  try {
    output = await new Promise((resolve, reject) => {
      const tx = handle.transaction(["notes", "tags", "attachments"], "readonly");
      const note = tx.objectStore("notes").get(id);
      const tags = tx.objectStore("tags").getAll();
      const attachments = tx.objectStore("attachments").getAll();
      tx.oncomplete = () => resolve({ revision: note.result?.revision, assigned: note.result?.tags ?? [],
        registeredTag: tags.result.find(tag => tag.name === tagName)?.id ?? null,
        attachments: attachments.result.filter(item => item.memoId === id) });
      tx.onabort = () => reject(tx.error);
    });
  } finally { handle.close(); }
  output.attachments = await Promise.all(output.attachments.map(async item => {
    const digest = await crypto.subtle.digest("SHA-256", await item.blob.arrayBuffer());
    return { id: item.id, bytes: item.blob.size, mimeType: item.blob.type,
      sha256: Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("") };
  }));
  return output;
}

function samplePdf() {
  const contents = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] >>"];
  let pdf = "%PDF-1.4\n";
  const offsets = contents.map((content, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${content}\nendobj\n`;
    return offset;
  });
  const startXref = pdf.length;
  pdf += "xref\n0 4\n0000000000 65535 f \n";
  pdf += offsets.map(offset => String(offset).padStart(10, "0") + " 00000 n \n").join("");
  pdf += `trailer\n<< /Root 1 0 R /Size 4 >>\nstartxref\n${startXref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

async function runEditorNoteUi({ editor, reader, note, test, poll, hash }) {
  const tagName = "Stage 23 synthetic tag";
  const read = () => reader.evaluate(inspectRecords, { ...note, tagName });
  await test("registered-tag-assign-and-remove-ui", async row => {
    row.before = await read();
    const tags = editor.locator("#contextTagTab");
    if (!await tags.isVisible()) await editor.locator("#collectionsBtn").click();
    await tags.click();
    await editor.locator("#createTagBtn").click();
    await editor.locator("#createTagNameInput").fill(tagName);
    await editor.locator("#createTagForm button[type=submit]").click();
    await editor.locator("#createTagDialog").waitFor({ state: "hidden" });
    const backdrop = await editor.evaluate(() => {
      const bounds = document.querySelector("#editor").getBoundingClientRect();
      const point = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
      return document.elementFromPoint(point.x, point.y)?.id === "layoutBackdrop" ? point : null;
    });
    if (backdrop) await editor.mouse.click(backdrop.x, backdrop.y);
    const tagInput = editor.locator("#noteTagInput");
    await tagInput.fill(tagName);
    await tagInput.press("Enter");
    row.added = await poll(async () => {
      const result = await read();
      return result.registeredTag && result.assigned.includes(result.registeredTag) ? result : null;
    }, "tag creation/assignment not seen in the independent stores");
    await editor.locator("#noteTagList .note-tag-remove").click();
    row.removed = await poll(async () => {
      const result = await read();
      return result.registeredTag === row.added.registeredTag && !result.assigned.includes(result.registeredTag) ? result : null;
    }, "tag detachment did not preserve tag definition and remove note assignment");
    assert.ok(row.removed.revision > row.added.revision);
  });

  await test("attachment-add-and-delete-ui", async row => {
    const name = "srl23-synthetic.pdf";
    const buffer = samplePdf();
    row.before = await read();
    const chooser = editor.waitForEvent("filechooser");
    await editor.locator("#addAttachmentBtn").click();
    await (await chooser).setFiles({ name, mimeType: "application/pdf", buffer });
    row.added = await poll(async () => {
      const result = await read();
      return result.attachments.length === row.before.attachments.length + 1 ? result : null;
    }, "selected test PDF did not reach attachment storage");
    const added = row.added.attachments.find(entry => !row.before.attachments.some(before => before.id === entry.id));
    assert.equal(added.bytes, buffer.length);
    assert.equal(added.sha256, hash(buffer));
    assert.equal(added.mimeType, "application/pdf");
    editor.once("dialog", dialog => void dialog.accept());
    await editor.getByRole("button", { name: name + "を削除", exact: true }).click();
    row.removed = await poll(async () => {
      const result = await read();
      return result.attachments.length === row.before.attachments.length ? result : null;
    }, "attachment remained in independent storage after confirmed deletion");
    assert.deepEqual(row.removed.attachments, row.before.attachments);
  });
}

module.exports = { runEditorNoteUi };
